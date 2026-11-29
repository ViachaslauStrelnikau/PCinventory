package com.pcinventory.agent.collector;

import com.pcinventory.agent.contract.InventoryReport.MonitorSpecs;

import java.nio.charset.StandardCharsets;

final class MonitorEdid {
    private static final byte[] HEADER = {0, -1, -1, -1, -1, -1, -1, 0};
    private static final int FIRST_DESCRIPTOR = 54;
    private static final int DESCRIPTOR_SIZE = 18;

    final String model;
    final String manufacturer;
    final MonitorSpecs specs;

    private MonitorEdid(String model, String manufacturer, MonitorSpecs specs) {
        this.model = model;
        this.manufacturer = manufacturer;
        this.specs = specs;
    }

    static MonitorEdid read(byte[] bytes) {
        if (bytes == null || bytes.length < 128 || byteAt(bytes, 18) != 1) return null;
        for (int i = 0; i < HEADER.length; i++) if (bytes[i] != HEADER[i]) return null;
        int sum = 0;
        for (int i = 0; i < 128; i++) sum += byteAt(bytes, i);
        if ((sum & 255) != 0) return null;

        MonitorSpecs specs = new MonitorSpecs();
        int timing = FIRST_DESCRIPTOR;
        boolean preferred = (bytes[24] & 2) != 0 && (bytes[timing] != 0 || bytes[timing + 1] != 0);
        int horizontalMm = 0;
        int verticalMm = 0;
        if (preferred) {
            horizontalMm = byteAt(bytes, timing + 12) | (bytes[timing + 14] & 0xf0) << 4;
            verticalMm = byteAt(bytes, timing + 13) | (bytes[timing + 14] & 0x0f) << 8;
            int width = byteAt(bytes, timing + 2) | (bytes[timing + 4] & 0xf0) << 4;
            int height = byteAt(bytes, timing + 5) | (bytes[timing + 7] & 0xf0) << 4;
            if (width > 0 && height > 0 && (bytes[timing + 17] & 0x80) == 0) {
                specs.widthPx = width;
                specs.heightPx = height;
            }
        }
        if (horizontalMm == 0 || verticalMm == 0) {
            horizontalMm = byteAt(bytes, 21) * 10;
            verticalMm = byteAt(bytes, 22) * 10;
        }
        if (horizontalMm > 0 && verticalMm > 0) {
            specs.diagonalInches = Math.round(Math.hypot(horizontalMm, verticalMm) / 2.54) / 10.0;
        }

        String model = null;
        for (int start = FIRST_DESCRIPTOR; start < 126; start += DESCRIPTOR_SIZE) {
            if (bytes[start] == 0 && bytes[start + 1] == 0 && bytes[start + 2] == 0 && byteAt(bytes, start + 3) == 0xfc) {
                model = HardwareNormalization.text(new String(bytes, start + 5, 13, StandardCharsets.US_ASCII));
                break;
            }
        }
        int vendor = (byteAt(bytes, 8) << 8) | byteAt(bytes, 9);
        char[] letters = new char[3];
        for (int i = 0; i < letters.length; i++) {
            int code = (vendor >> (10 - i * 5)) & 31;
            if (code == 0 || code > 26) return new MonitorEdid(model, null, known(specs));
            letters[i] = (char) ('A' + code - 1);
        }
        return new MonitorEdid(model, new String(letters), known(specs));
    }

    private static MonitorSpecs known(MonitorSpecs specs) {
        return specs.diagonalInches != null || specs.widthPx != null ? specs : null;
    }

    private static int byteAt(byte[] bytes, int index) {
        return Byte.toUnsignedInt(bytes[index]);
    }
}
