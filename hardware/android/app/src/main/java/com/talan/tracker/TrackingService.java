package com.talan.tracker;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Keeps phone location and Bluetooth SPP active while the screen is off. */
public final class TrackingService extends Service {
    public static final String ACTION_START = "com.talan.tracker.START";
    public static final String ACTION_STOP = "com.talan.tracker.STOP";
    public static final String ACTION_UPDATE = "com.talan.tracker.UPDATE";
    public static final String EXTRA_MAC = "mac";
    public static final String EXTRA_KIND = "kind";
    public static final String EXTRA_LAT = "lat";
    public static final String EXTRA_LON = "lon";
    public static final String EXTRA_ACC = "accuracy";
    public static final String EXTRA_STATUS = "status";
    public static final String EXTRA_RECEIVED = "received";

    private static final String CHANNEL_ID = "talan_tracking";
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final long SEND_INTERVAL_MS = 5000;
    private static final long WAKE_LOCK_TIMEOUT_MS = 10 * 60 * 1000L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ArrayBlockingQueue<String> outgoing = new ArrayBlockingQueue<>(4);
    private volatile boolean running;
    private volatile BluetoothSocket socket;
    private Thread connectionThread;
    private LocationManager locationManager;
    private Location latestLocation;
    private long senderId;
    private long sequence;
    private String selectedMac;
    private PowerManager.WakeLock wakeLock;

    private final LocationListener listener = location -> {
        if (latestLocation == null || location.getTime() >= latestLocation.getTime() ||
                location.getAccuracy() < latestLocation.getAccuracy()) {
            latestLocation = new Location(location);
            sendPositionUpdate("local", location, System.currentTimeMillis());
        }
    };

    private final Runnable sendTick = new Runnable() {
        @Override public void run() {
            if (!running) return;
            Location fix = latestLocation;
            if (fix != null && System.currentTimeMillis() - fix.getTime() < 30000 &&
                    fix.getTime() <= System.currentTimeMillis() + 5000) {
                String frame = FrameCodec.encode(senderId, sequence++, fix.getTime(),
                        fix.getLatitude(), fix.getLongitude(), Math.max(0, fix.getAccuracy()));
                outgoing.clear(); // Fresh position matters more than an old backlog.
                outgoing.offer(frame);
            }
            handler.postDelayed(this, SEND_INTERVAL_MS);
        }
    };

    private final Runnable renewWakeLock = new Runnable() {
        @Override public void run() {
            if (!running || wakeLock == null) return;
            if (wakeLock.isHeld()) wakeLock.release();
            wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
            handler.postDelayed(this, WAKE_LOCK_TIMEOUT_MS / 2);
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        SharedPreferences prefs = getSharedPreferences("tracker", MODE_PRIVATE);
        if (!prefs.contains("sender_id")) {
            prefs.edit().putLong("sender_id", new SecureRandom().nextInt() & 0xFFFFFFFFL).apply();
        }
        senderId = prefs.getLong("sender_id", 0);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!ACTION_START.equals(intent.getAction())) return START_NOT_STICKY;
        selectedMac = intent.getStringExtra(EXTRA_MAC);
        if (selectedMac == null || !BluetoothAdapter.checkBluetoothAddress(selectedMac) ||
                checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED ||
                (Build.VERSION.SDK_INT >= 31 &&
                        checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        createNotificationChannel();
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(1, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION |
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        } else {
            startForeground(1, notification);
        }
        if (running) return START_NOT_STICKY;
        running = true;
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TALAN:LoRaSharing");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
        handler.postDelayed(renewWakeLock, WAKE_LOCK_TIMEOUT_MS / 2);
        startLocation();
        // Different phone IDs create different five-second radio slots.
        handler.postDelayed(sendTick, 1000 + senderId % 3000);
        connectionThread = new Thread(this::connectionLoop, "talan-bluetooth");
        connectionThread.start();
        sendStatus("Connecting to " + selectedMac);
        return START_NOT_STICKY;
    }

    private void startLocation() {
        locationManager = (LocationManager) getSystemService(LOCATION_SERVICE);
        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER,
                        1000L, 0f, listener, Looper.getMainLooper());
            }
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER,
                        1000L, 0f, listener, Looper.getMainLooper());
            }
        } catch (SecurityException | IllegalArgumentException ex) {
            sendStatus("Location unavailable: " + ex.getMessage());
        }
    }

    @SuppressLint("MissingPermission") // Permission checked at service start; revoked permission is caught.
    private void connectionLoop() {
        while (running) {
            BluetoothSocket active = null;
            Thread writer = null;
            try {
                BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                if (adapter == null || !adapter.isEnabled()) {
                    sendStatus("Turn on Bluetooth");
                    pauseBeforeRetry();
                    continue;
                }
                BluetoothDevice device = adapter.getRemoteDevice(selectedMac);
                active = device.createRfcommSocketToServiceRecord(SPP_UUID);
                socket = active;
                active.connect();
                sendStatus("Connected to " + device.getName());
                OutputStream output = active.getOutputStream();
                BluetoothSocket connectedSocket = active;
                writer = new Thread(() -> writeLoop(output, connectedSocket), "talan-writer");
                writer.start();
                readLoop(active.getInputStream());
            } catch (Exception ex) {
                if (running) sendStatus("Bluetooth reconnecting: " + ex.getClass().getSimpleName());
            } finally {
                if (writer != null) writer.interrupt();
                if (active != null) try { active.close(); } catch (Exception ignored) {}
                socket = null;
                outgoing.clear();
                if (writer != null) try { writer.join(500); } catch (InterruptedException ignored) {}
            }
            if (running) pauseBeforeRetry();
        }
    }

    private void writeLoop(OutputStream output, BluetoothSocket active) {
        try {
            while (running && !Thread.currentThread().isInterrupted()) {
                String frame = outgoing.poll(1, TimeUnit.SECONDS);
                if (frame != null) {
                    output.write(frame.getBytes(StandardCharsets.US_ASCII));
                    output.flush();
                }
            }
        } catch (Exception ex) {
            try { active.close(); } catch (Exception ignored) {}
        }
    }

    private void readLoop(InputStream input) throws Exception {
        byte[] chunk = new byte[128];
        StringBuilder line = new StringBuilder(120);
        int count;
        while (running && (count = input.read(chunk)) >= 0) {
            for (int i = 0; i < count; i++) {
                char c = (char) (chunk[i] & 0xFF);
                if (c == '\n') {
                    String message = line.toString();
                    line.setLength(0);
                    if ("S,RADIO,READY".equals(message)) {
                        sendStatus("Bluetooth and LoRa ready");
                    } else if ("S,RADIO,CONFIG_ERROR".equals(message)) {
                        sendStatus("LoRa setup failed — check relay USB serial output");
                    } else {
                        FrameCodec.Position peer = FrameCodec.decode(message);
                        if (peer != null && peer.senderId != senderId) onPeer(peer);
                    }
                } else if (c != '\r' && line.length() < 120) {
                    line.append(c);
                } else if (line.length() >= 120) {
                    line.setLength(0);
                }
            }
        }
    }

    private void onPeer(FrameCodec.Position peer) {
        long received = System.currentTimeMillis();
        getSharedPreferences("tracker", MODE_PRIVATE).edit()
                .putLong("peer_lat", Double.doubleToLongBits(peer.latitude))
                .putLong("peer_lon", Double.doubleToLongBits(peer.longitude))
                .putLong("peer_received", received)
                .putFloat("peer_accuracy", peer.accuracyM)
                .apply();
        Intent update = new Intent(ACTION_UPDATE).setPackage(getPackageName());
        update.putExtra(EXTRA_KIND, "peer");
        update.putExtra(EXTRA_LAT, peer.latitude);
        update.putExtra(EXTRA_LON, peer.longitude);
        update.putExtra(EXTRA_ACC, peer.accuracyM);
        update.putExtra(EXTRA_RECEIVED, received);
        sendBroadcast(update);
    }

    private void sendPositionUpdate(String kind, Location location, long received) {
        Intent update = new Intent(ACTION_UPDATE).setPackage(getPackageName());
        update.putExtra(EXTRA_KIND, kind);
        update.putExtra(EXTRA_LAT, location.getLatitude());
        update.putExtra(EXTRA_LON, location.getLongitude());
        update.putExtra(EXTRA_ACC, location.getAccuracy());
        update.putExtra(EXTRA_RECEIVED, received);
        sendBroadcast(update);
    }

    private void sendStatus(String status) {
        Intent update = new Intent(ACTION_UPDATE).setPackage(getPackageName());
        update.putExtra(EXTRA_KIND, "status");
        update.putExtra(EXTRA_STATUS, status);
        sendBroadcast(update);
    }

    private void pauseBeforeRetry() {
        long until = SystemClock.elapsedRealtime() + 2500;
        while (running && SystemClock.elapsedRealtime() < until) {
            try { Thread.sleep(100); } catch (InterruptedException ignored) { return; }
        }
    }

    private void createNotificationChannel() {
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID,
                "TALAN location sharing", NotificationManager.IMPORTANCE_LOW);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1,
                new Intent(this, TrackingService.class).setAction(ACTION_STOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle("TALAN location sharing")
                .setContentText("Sharing your location with your LoRa partner")
                .setContentIntent(open)
                .addAction(android.R.drawable.ic_media_pause, "Stop", stop)
                .setOngoing(true)
                .build();
    }

    @Override public void onDestroy() {
        running = false;
        handler.removeCallbacks(sendTick);
        handler.removeCallbacks(renewWakeLock);
        if (locationManager != null) locationManager.removeUpdates(listener);
        BluetoothSocket active = socket;
        if (active != null) try { active.close(); } catch (Exception ignored) {}
        if (connectionThread != null) connectionThread.interrupt();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        sendStatus("Stopped");
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
