package com.talan.tracker;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.osmdroid.config.Configuration;
import org.osmdroid.tileprovider.tilesource.TileSourceFactory;
import org.osmdroid.util.GeoPoint;
import org.osmdroid.views.MapView;
import org.osmdroid.views.overlay.Marker;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public final class MainActivity extends Activity {
    private static final int REQUEST_PERMISSIONS = 7;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private MapView map;
    private Marker ownMarker;
    private Marker peerMarker;
    private TextView statusText;
    private TextView ownText;
    private TextView peerText;
    private Button deviceButton;
    private String selectedMac;
    private long peerReceived;
    private double peerLat;
    private double peerLon;
    private float peerAccuracy;
    private boolean hasPeer;
    private boolean followingPeer = true;

    private final BroadcastReceiver updates = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            String kind = intent.getStringExtra(TrackingService.EXTRA_KIND);
            if ("status".equals(kind)) {
                statusText.setText(intent.getStringExtra(TrackingService.EXTRA_STATUS));
            } else if ("local".equals(kind)) {
                double lat = intent.getDoubleExtra(TrackingService.EXTRA_LAT, 0);
                double lon = intent.getDoubleExtra(TrackingService.EXTRA_LON, 0);
                float acc = intent.getFloatExtra(TrackingService.EXTRA_ACC, 0);
                setOwn(lat, lon, acc);
            } else if ("peer".equals(kind)) {
                peerLat = intent.getDoubleExtra(TrackingService.EXTRA_LAT, 0);
                peerLon = intent.getDoubleExtra(TrackingService.EXTRA_LON, 0);
                peerAccuracy = intent.getFloatExtra(TrackingService.EXTRA_ACC, 0);
                peerReceived = intent.getLongExtra(TrackingService.EXTRA_RECEIVED, 0);
                hasPeer = true;
                setPeer();
            }
        }
    };

    private final Runnable ageTick = new Runnable() {
        @Override public void run() {
            renderPeerStatus();
            handler.postDelayed(this, 1000);
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Configuration.getInstance().setUserAgentValue(getPackageName());
        SharedPreferences prefs = getSharedPreferences("tracker", MODE_PRIVATE);
        selectedMac = prefs.getString("device_mac", null);

        FrameLayout root = new FrameLayout(this);
        map = new MapView(this);
        map.setTileSource(TileSourceFactory.MAPNIK);
        map.setMultiTouchControls(true);
        map.getController().setZoom(14.0);
        map.getController().setCenter(new GeoPoint(23.6978, 120.9605));
        root.addView(map, new FrameLayout.LayoutParams(-1, -1));

        ownMarker = new Marker(map);
        ownMarker.setTitle("You");
        ownMarker.setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_BOTTOM);
        peerMarker = new Marker(map);
        peerMarker.setTitle("Other phone");
        peerMarker.setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_BOTTOM);

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.VERTICAL);
        top.setPadding(dp(16), dp(14), dp(16), dp(14));
        top.setBackground(cardBackground());
        TextView title = text("TALAN  /  LIVE LOCATION", 16, true);
        top.addView(title);
        statusText = text("Stopped", 13, false);
        top.addView(statusText);

        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.HORIZONTAL);
        controls.setGravity(Gravity.CENTER_VERTICAL);
        deviceButton = button(selectedMac == null ? "Choose relay" : selectedMac);
        deviceButton.setOnClickListener(v -> chooseDevice());
        controls.addView(deviceButton, new LinearLayout.LayoutParams(0, dp(44), 2));
        Button start = button("Start sharing");
        start.setOnClickListener(v -> startSharing());
        LinearLayout.LayoutParams startParams = new LinearLayout.LayoutParams(0, dp(44), 2);
        startParams.leftMargin = dp(6);
        controls.addView(start, startParams);
        Button stop = button("Stop");
        stop.setOnClickListener(v -> {
            startService(new Intent(this, TrackingService.class).setAction(TrackingService.ACTION_STOP));
            statusText.setText(R.string.stopped);
        });
        LinearLayout.LayoutParams stopParams = new LinearLayout.LayoutParams(0, dp(44), 1);
        stopParams.leftMargin = dp(6);
        controls.addView(stop, stopParams);
        LinearLayout.LayoutParams controlParams = new LinearLayout.LayoutParams(-1, -2);
        controlParams.topMargin = dp(12);
        top.addView(controls, controlParams);
        FrameLayout.LayoutParams topParams = new FrameLayout.LayoutParams(-1, -2, Gravity.TOP);
        topParams.setMargins(dp(12), dp(20), dp(12), 0);
        root.addView(top, topParams);

        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setPadding(dp(16), dp(14), dp(16), dp(14));
        bottom.setBackground(cardBackground());
        peerText = text("Other phone\nWaiting for first position", 15, true);
        bottom.addView(peerText);
        ownText = text("Your position: waiting for GPS", 13, false);
        LinearLayout.LayoutParams ownParams = new LinearLayout.LayoutParams(-1, -2);
        ownParams.topMargin = dp(7);
        bottom.addView(ownText, ownParams);
        Button follow = button("Center on other phone");
        follow.setOnClickListener(v -> {
            followingPeer = true;
            if (hasPeer) map.getController().animateTo(new GeoPoint(peerLat, peerLon));
        });
        LinearLayout.LayoutParams followParams = new LinearLayout.LayoutParams(-1, dp(44));
        followParams.topMargin = dp(10);
        bottom.addView(follow, followParams);
        TextView attribution = text("Map data © OpenStreetMap contributors", 11, false);
        LinearLayout.LayoutParams attributionParams = new LinearLayout.LayoutParams(-1, -2);
        attributionParams.topMargin = dp(7);
        bottom.addView(attribution, attributionParams);
        FrameLayout.LayoutParams bottomParams = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        bottomParams.setMargins(dp(12), 0, dp(12), dp(20));
        root.addView(bottom, bottomParams);
        setContentView(root);

        if (prefs.contains("peer_received")) {
            peerLat = Double.longBitsToDouble(prefs.getLong("peer_lat", 0));
            peerLon = Double.longBitsToDouble(prefs.getLong("peer_lon", 0));
            peerReceived = prefs.getLong("peer_received", 0);
            peerAccuracy = prefs.getFloat("peer_accuracy", 0);
            hasPeer = peerReceived > 0;
            if (hasPeer) setPeer();
        }
    }

    private GradientDrawable cardBackground() {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(0xF5FFFFFF);
        drawable.setCornerRadius(dp(16));
        drawable.setStroke(dp(1), 0x22000000);
        return drawable;
    }

    private TextView text(String value, int sp, boolean strong) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(sp);
        view.setTextColor(Color.rgb(28, 36, 33));
        if (strong) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private Button button(String label) {
        Button view = new Button(this);
        view.setText(label);
        view.setTextSize(11);
        view.setAllCaps(false);
        view.setPadding(0, 0, 0, 0);
        return view;
    }

    private int dp(float value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    @SuppressLint("MissingPermission") // Checked before entry; SecurityException is handled below.
    private void chooseDevice() {
        if (!hasBluetoothPermission()) {
            requestRuntimePermissions();
            return;
        }
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            Toast.makeText(this, "Turn on Bluetooth first", Toast.LENGTH_LONG).show();
            return;
        }
        List<BluetoothDevice> devices = new ArrayList<>();
        try {
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            for (BluetoothDevice device : bonded) {
                String name = device.getName();
                if (name != null && name.startsWith("TALAN-")) devices.add(device);
            }
            devices.sort(Comparator.comparing(BluetoothDevice::getName));
        } catch (SecurityException ex) {
            requestRuntimePermissions();
            return;
        }
        if (devices.isEmpty()) {
            new AlertDialog.Builder(this).setTitle("Pair the relay")
                    .setMessage("Pair this phone with its nearby TALAN-XXXX relay in Android Bluetooth settings, then return here.")
                    .setPositiveButton("OK", null).show();
            return;
        }
        String[] labels = new String[devices.size()];
        String[] names = new String[devices.size()];
        for (int i = 0; i < devices.size(); i++) {
            try {
                names[i] = devices.get(i).getName();
                labels[i] = names[i] + "  ·  " + devices.get(i).getAddress();
            } catch (SecurityException ex) {
                requestRuntimePermissions();
                return;
            }
        }
        new AlertDialog.Builder(this).setTitle("Choose nearby relay")
                .setItems(labels, (dialog, which) -> {
                    selectedMac = devices.get(which).getAddress();
                    deviceButton.setText(names[which]);
                    getSharedPreferences("tracker", MODE_PRIVATE).edit()
                            .putString("device_mac", selectedMac).apply();
                }).show();
    }

    private boolean hasBluetoothPermission() {
        return Build.VERSION.SDK_INT < 31 ||
                checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestRuntimePermissions() {
        List<String> missing = new ArrayList<>();
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.ACCESS_FINE_LOCATION);
            missing.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 31 && !hasBluetoothPermission()) {
            missing.add(Manifest.permission.BLUETOOTH_CONNECT);
        }
        if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!missing.isEmpty()) requestPermissions(missing.toArray(new String[0]), REQUEST_PERMISSIONS);
    }

    private void startSharing() {
        if (selectedMac == null) {
            Toast.makeText(this, "Choose a paired relay first", Toast.LENGTH_LONG).show();
            return;
        }
        if (!hasBluetoothPermission() ||
                checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestRuntimePermissions();
            return;
        }
        Intent start = new Intent(this, TrackingService.class).setAction(TrackingService.ACTION_START);
        start.putExtra(TrackingService.EXTRA_MAC, selectedMac);
        startForegroundService(start);
        statusText.setText(R.string.starting);
    }

    private void setOwn(double lat, double lon, float accuracy) {
        GeoPoint point = new GeoPoint(lat, lon);
        ownMarker.setPosition(point);
        if (!map.getOverlays().contains(ownMarker)) map.getOverlays().add(ownMarker);
        ownText.setText(String.format(Locale.US, "You: %.6f, %.6f  ·  ±%.0f m", lat, lon, accuracy));
        if (!hasPeer) map.getController().animateTo(point);
        map.invalidate();
    }

    private void setPeer() {
        GeoPoint point = new GeoPoint(peerLat, peerLon);
        peerMarker.setPosition(point);
        if (!map.getOverlays().contains(peerMarker)) map.getOverlays().add(peerMarker);
        if (followingPeer) map.getController().animateTo(point);
        renderPeerStatus();
        map.invalidate();
    }

    private void renderPeerStatus() {
        if (!hasPeer || peerText == null) return;
        long ageSec = Math.max(0, (System.currentTimeMillis() - peerReceived) / 1000);
        String state = ageSec > 30 ? "STALE" : "LIVE";
        peerText.setText(String.format(Locale.US,
                "Other phone  ·  %s  ·  %d s ago\n%.6f, %.6f  ·  ±%.0f m",
                state, ageSec, peerLat, peerLon, peerAccuracy));
    }

    @SuppressLint("UnspecifiedRegisterReceiverFlag") // Flag overload exists only on API 33+.
    @Override protected void onStart() {
        super.onStart();
        IntentFilter filter = new IntentFilter(TrackingService.ACTION_UPDATE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(updates, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(updates, filter);
        handler.post(ageTick);
    }

    @Override protected void onStop() {
        handler.removeCallbacks(ageTick);
        unregisterReceiver(updates);
        super.onStop();
    }

    @Override protected void onResume() { super.onResume(); if (map != null) map.onResume(); }
    @Override protected void onPause() { if (map != null) map.onPause(); super.onPause(); }
}
