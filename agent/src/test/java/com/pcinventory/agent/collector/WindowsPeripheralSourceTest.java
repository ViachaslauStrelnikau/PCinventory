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
