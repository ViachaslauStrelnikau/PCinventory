package com.pcinventory.agent.collector;

import com.pcinventory.agent.collector.WindowsPeripheralSource.Candidate;
import com.pcinventory.agent.collector.WindowsPeripheralSource.Kind;
import com.pcinventory.agent.contract.InventoryReport.PeripheralScan;
import com.pcinventory.agent.contract.InventoryReport.ScanStatus;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class WindowsPeripheralSourceTest {
    @Test
    void recognizesDirectHardwareAndSkipsSoftwareQueuesAndCameras() {
        String[] none = new String[0];
        assertEquals(Kind.PRINTER, WindowsPeripheralSource.classify("USBPRINT\\MODEL\\ABC", null, null, "", none));
        assertEquals(Kind.PRINTER, WindowsPeripheralSource.classify("USB\\VID_1234\\ABC", null, null, "",
                new String[]{"USB\\Class_07&SubClass_01&Prot_04"}));
        assertEquals(Kind.SCANNER, WindowsPeripheralSource.classify("USB\\VID_1234\\XYZ", "usbscan", "Image", "", none));
        assertEquals(Kind.SCANNER, WindowsPeripheralSource.classify("USB\\VID_1234\\XYZ", "vendor", "Image", "Сканер", none));
        assertEquals(Kind.UPS, WindowsPeripheralSource.classify("HID\\VID_1234\\XYZ", null, null, "",
                new String[]{"HID_DEVICE_UP:0084_U:0004"}));
        assertNull(WindowsPeripheralSource.classify("SWD\\PRINTENUM\\ABC", null, "Printer", "", none));
        assertNull(WindowsPeripheralSource.classify("WSDPRINT\\MODEL\\ABC", null, "Printer", "", none));
        assertNull(WindowsPeripheralSource.classify("USB\\VID_1234\\CAM", "usbvideo", "Image", "Camera", none));
        assertEquals(Kind.MONITOR, WindowsPeripheralSource.classify("DISPLAY\\DELA123\\001", null, "Monitor", "", none));
        assertNull(WindowsPeripheralSource.classify("DISPLAY\\DEFAULT_MONITOR\\001", null, "Monitor", "", none));
    }

    @Test
    void identifiesEmbeddedDisplaysByTheirFullWindowsInstance() {
        String instance = "Display\\SDC1234\\4&AB12&0&UID256_0";
        String deviceId = "DISPLAY\\SDC1234\\4&AB12&0&UID256";
        assertEquals(deviceId, WindowsPeripheralSource.builtInDisplayId(instance, 6));
        assertEquals(deviceId, WindowsPeripheralSource.builtInDisplayId(instance, 11));
        assertEquals(deviceId, WindowsPeripheralSource.builtInDisplayId(instance, 13));
        assertEquals(deviceId, WindowsPeripheralSource.builtInDisplayId(instance, 0x80000000L));
        assertEquals(deviceId, WindowsPeripheralSource.builtInDisplayId(instance, Integer.MIN_VALUE));
        assertNull(WindowsPeripheralSource.builtInDisplayId(instance, 5));
        assertNull(WindowsPeripheralSource.builtInDisplayId(instance, 10));
        assertNull(WindowsPeripheralSource.builtInDisplayId(instance, -1));
        assertNull(WindowsPeripheralSource.builtInDisplayId(instance, null));
        assertNull(WindowsPeripheralSource.builtInDisplayId(null, 6));
        assertNull(WindowsPeripheralSource.builtInDisplayId("USB\\SDC1234\\001_0", 6));
    }

    @Test
    void readsPhysicalSizeAndAdvertisedPreferredModeFromEdid() {
        byte[] edid = new byte[128];
        Arrays.fill(edid, 1, 7, (byte) 0xff);
        edid[8] = 0x10;
        edid[9] = (byte) 0xac;
        edid[18] = 1;
        edid[19] = 4;
        edid[24] = 2;
        edid[54] = 1;
        edid[58] = (byte) 0xf0;
        edid[59] = 0x70;
        edid[61] = (byte) 0x80;
        edid[66] = 0x55;
        edid[67] = 0x50;
        edid[68] = 0x21;
        edid[75] = (byte) 0xfc;
        System.arraycopy(new byte[]{'T', 'e', 's', 't', 10}, 0, edid, 77, 5);
        sealEdid(edid);

        MonitorEdid monitor = MonitorEdid.read(edid);
        assertNotNull(monitor);
        assertEquals("DEL", monitor.manufacturer);
        assertEquals("Test", monitor.model);
        assertEquals(27.0, monitor.specs.diagonalInches);
        assertEquals(3840, monitor.specs.widthPx);
        assertEquals(2160, monitor.specs.heightPx);

        edid[24] = 0;
        assertNull(MonitorEdid.read(edid));
        sealEdid(edid);
        assertNull(MonitorEdid.read(edid).specs);
    }

    private static void sealEdid(byte[] edid) {
        int sum = 0;
        for (int i = 0; i < 127; i++) {
            sum += Byte.toUnsignedInt(edid[i]);
        }
        edid[127] = (byte) -sum;
    }

    @Test
    void combinesFunctionsOfOnePhysicalDeviceAndKeepsSeparateIdenticalDevices() {
        Candidate interfacePrinter = new Candidate("usb\\vid_1234\\serial1", Kind.PRINTER, "Printer Transport", null, null, false);
        Candidate printer = new Candidate("USB\\VID_1234\\SERIAL1", Kind.PRINTER, "Office MFP", "Model", "Vendor", true);
        Candidate scanner = new Candidate("USB\\VID_1234\\SERIAL1", Kind.SCANNER, "Scanner", null, "Vendor", true);
        Candidate second = new Candidate("USB\\VID_1234\\SERIAL2", Kind.PRINTER, "Office MFP", "Model", "Vendor", true);
        PeripheralScan scan = WindowsPeripheralSource.summarize(Arrays.asList(scanner, second, interfacePrinter, printer), true);
        assertEquals(ScanStatus.COMPLETE, scan.status);
        assertEquals(2, scan.devices.size());
        assertEquals("МФУ", scan.devices.get(0).type);
        assertEquals("Office MFP", scan.devices.get(0).name);
        assertEquals("Vendor", scan.devices.get(0).manufacturer);
        assertTrue(scan.devices.get(0).localId.matches("pnp:[a-f0-9]{64}"));
        assertNotEquals(scan.devices.get(0).localId, scan.devices.get(1).localId);
        assertEquals(scan.devices.get(0).localId, WindowsPeripheralSource.summarize(Arrays.asList(printer, scanner), true)
                .devices.get(0).localId);
    }

    @Test
    void marksFailuresAndTruncatedScansAsPartial() {
        List<Candidate> devices = new ArrayList<>();
        for (int index = 0; index <= PeripheralScan.MAX_DEVICES; index++) {
            devices.add(new Candidate("USB\\VID_1234\\" + index, Kind.PRINTER, "Printer", null, null, true));
        }
        PeripheralScan limited = WindowsPeripheralSource.summarize(devices, true);
        assertEquals(ScanStatus.PARTIAL, limited.status);
        assertEquals(PeripheralScan.MAX_DEVICES, limited.devices.size());
        assertEquals(ScanStatus.PARTIAL, WindowsPeripheralSource.summarize(devices.subList(0, 1), false).status);
        assertEquals(ScanStatus.COMPLETE, WindowsPeripheralSource.summarize(devices.subList(0, 0), true).status);
    }
}
