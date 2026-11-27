package com.talan.tracker;

public final class FrameCodecSelfTest {
    public static void main(String[] args) {
        String frame = FrameCodec.encode(0x1234ABCDL, 17, 1_700_000_000_000L,
                25.033964, 121.564468, 4.25f);
        FrameCodec.Position decoded = FrameCodec.decode(frame);
        require(decoded != null, "valid frame rejected");
        require(decoded.senderId == 0x1234ABCDL && decoded.sequence == 17,
                "identity or sequence changed");
        require(Math.abs(decoded.latitude - 25.033964) < 0.0000001,
                "latitude changed");
        require(Math.abs(decoded.longitude - 121.564468) < 0.0000001,
                "longitude changed");
        require(FrameCodec.decode(frame.replace("25", "26")) == null,
                "altered coordinates accepted without matching CRC");
        String invalidPayload = "P,1,1234ABCD,1,1,900000001,0,0";
        String invalidFrame = invalidPayload + "*" +
                String.format(java.util.Locale.US, "%04X", FrameCodec.crc16(invalidPayload));
        require(FrameCodec.decode(invalidFrame) == null,
                "invalid position accepted");
        require(frame.length() < 120, "frame exceeds firmware limit");
        System.out.println("Frame codec checks passed: " + frame.trim());
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
