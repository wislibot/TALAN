package com.talan.tracker;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Text frame shared by Bluetooth SPP and transparent E220 UART. */
public final class FrameCodec {
    private FrameCodec() {}

    public static final class Position {
        public final long senderId;
        public final long sequence;
        public final long timestampMs;
        public final double latitude;
        public final double longitude;
        public final float accuracyM;

        Position(long senderId, long sequence, long timestampMs,
                 double latitude, double longitude, float accuracyM) {
            this.senderId = senderId;
            this.sequence = sequence;
            this.timestampMs = timestampMs;
            this.latitude = latitude;
            this.longitude = longitude;
            this.accuracyM = accuracyM;
        }
    }

    public static String encode(long senderId, long sequence, long timestampMs,
                                double latitude, double longitude, float accuracyM) {
        if (!Double.isFinite(latitude) || !Double.isFinite(longitude) ||
                Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
                !Float.isFinite(accuracyM) || accuracyM < 0 || accuracyM > 100000) {
            throw new IllegalArgumentException("Invalid position");
        }
        long latE7 = Math.round(latitude * 1e7);
        long lonE7 = Math.round(longitude * 1e7);
        long accuracyCm = Math.round(accuracyM * 100);
        String payload = String.format(Locale.US, "P,1,%08X,%d,%d,%d,%d,%d",
                senderId & 0xFFFFFFFFL, sequence, timestampMs,
                latE7, lonE7, accuracyCm);
        return String.format(Locale.US, "%s*%04X\n", payload, crc16(payload));
    }

    public static Position decode(String frame) {
        if (frame == null || frame.length() > 120) return null;
        String line = frame.trim();
        int star = line.lastIndexOf('*');
        if (star < 0 || star != line.length() - 5) return null;
        String payload = line.substring(0, star);
        try {
            if (Integer.parseInt(line.substring(star + 1), 16) != crc16(payload)) return null;
            String[] fields = payload.split(",", -1);
            if (fields.length != 8 || !fields[0].equals("P") || !fields[1].equals("1") ||
                    !fields[2].matches("[0-9A-F]{8}")) return null;
            long id = Long.parseUnsignedLong(fields[2], 16);
            long seq = Long.parseLong(fields[3]);
            long time = Long.parseLong(fields[4]);
            long lat = Long.parseLong(fields[5]);
            long lon = Long.parseLong(fields[6]);
            long acc = Long.parseLong(fields[7]);
            if (seq < 0 || time <= 0 || lat < -900000000L || lat > 900000000L ||
                    lon < -1800000000L || lon > 1800000000L ||
                    acc < 0 || acc > 10000000L) return null;
            return new Position(id, seq, time, lat / 1e7, lon / 1e7, acc / 100f);
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    static int crc16(String payload) {
        int crc = 0xFFFF;
        for (byte value : payload.getBytes(StandardCharsets.UTF_8)) {
            crc ^= (value & 0xFF) << 8;
            for (int bit = 0; bit < 8; bit++) {
                crc = (crc & 0x8000) != 0 ? ((crc << 1) ^ 0x1021) & 0xFFFF
                        : (crc << 1) & 0xFFFF;
            }
        }
        return crc;
    }
}
