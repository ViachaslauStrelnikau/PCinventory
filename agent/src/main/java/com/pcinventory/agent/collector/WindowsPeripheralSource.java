package com.pcinventory.agent.collector;

import com.pcinventory.agent.contract.InventoryReport.PeripheralObservation;
import com.pcinventory.agent.contract.InventoryReport.PeripheralScan;
import com.pcinventory.agent.contract.InventoryReport.ScanStatus;
import com.sun.jna.Native;
import com.sun.jna.platform.win32.Advapi32Util;
import com.sun.jna.platform.win32.Win32Exception;
import com.sun.jna.platform.win32.Cfgmgr32;
import com.sun.jna.platform.win32.Cfgmgr32Util;
import com.sun.jna.platform.win32.SetupApi;
import com.sun.jna.platform.win32.WinNT.HANDLE;
import com.sun.jna.ptr.IntByReference;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import static com.pcinventory.agent.collector.HardwareNormalization.text;
import static com.sun.jna.platform.win32.Cfgmgr32.*;
import static com.sun.jna.platform.win32.Cfgmgr32Util.CM_Get_Device_ID;
import static com.sun.jna.platform.win32.Cfgmgr32Util.CM_Get_DevNode_Registry_Property;
import static com.sun.jna.platform.win32.WinBase.INVALID_HANDLE_VALUE;
import static com.sun.jna.platform.win32.WinError.ERROR_NO_MORE_ITEMS;
import static com.sun.jna.platform.win32.WinReg.HKEY_LOCAL_MACHINE;

final class WindowsPeripheralSource {
    private WindowsPeripheralSource() {
    }

    static PeripheralScan read(Set<String> builtInDisplays) {
        List<Candidate> found = new ArrayList<>();
        boolean complete = false;
        try {
            SetupApi setup = SetupApi.INSTANCE;
            HANDLE devices = setup.SetupDiGetClassDevs(null, null, null, SetupApi.DIGCF_PRESENT | SetupApi.DIGCF_ALLCLASSES);
            if (devices == null || INVALID_HANDLE_VALUE.equals(devices)) return summarize(found, false);
            try {
                boolean readable = true;
                for (int index = 0; ; index++) {
                    SetupApi.SP_DEVINFO_DATA node = new SetupApi.SP_DEVINFO_DATA();
                    if (!setup.SetupDiEnumDeviceInfo(devices, index, node)) {
                        complete = readable && Native.getLastError() == ERROR_NO_MORE_ITEMS;
                        break;
                    }
                    try {
                        Candidate candidate = candidate(node.DevInst, builtInDisplays);
                        if (candidate != null) found.add(candidate);
                    } catch (RuntimeException exception) {
                        // A device may disappear while Windows is enumerating it.
                        readable = false;
                    }
                }
            } finally {
                setup.SetupDiDestroyDeviceInfoList(devices);
            }
        } catch (RuntimeException | LinkageError exception) {
            complete = false;
        }
        return summarize(found, complete);
    }

    private static Candidate candidate(int node, Set<String> builtInDisplays) {
        String id = CM_Get_Device_ID(node).toUpperCase(Locale.ROOT);
        if (isMonitorInstance(id)) {
            return builtInDisplays.contains(id) ? null : monitor(id, node);
        }
        if (!id.startsWith("USB\\") && !id.startsWith("HID\\") && !isPrinterInstance(id)) return null;
        String service = property(node, CM_DRP_SERVICE);
        String deviceClass = property(node, CM_DRP_CLASS);
        String name = property(node, CM_DRP_FRIENDLYNAME);
        String description = property(node, CM_DRP_DEVICEDESC);
        String[] compatible = isPrinterInstance(id) ? new String[0] : compatibleIds(node);
        Kind kind = classify(id, service, deviceClass, name + " " + description, compatible);
        if (kind == null) return null;
        String identity = physicalUsbInstance(id, node);
        if (identity == null && id.startsWith("HID\\")) return null;
        return new Candidate(identity == null ? id : identity, kind, name, description, property(node, CM_DRP_MFG),
                isPrinterInstance(id) || kind != Kind.PRINTER);
    }

    private static Candidate monitor(String id, int node) {
        MonitorEdid edid = null;
        try {
            edid = MonitorEdid.read(Advapi32Util.registryGetBinaryValue(HKEY_LOCAL_MACHINE,
                    "SYSTEM\\CurrentControlSet\\Enum\\" + id + "\\Device Parameters", "EDID"));
        } catch (Win32Exception ignored) {
            // The monitor is present even if its EDID is unavailable.
        }
        String name = edid == null ? null : edid.model;
        if (name == null) name = property(node, CM_DRP_FRIENDLYNAME);
        String manufacturer = edid == null ? null : edid.manufacturer;
        if (manufacturer == null) manufacturer = property(node, CM_DRP_MFG);
        return new Candidate(id, Kind.MONITOR, name, edid == null ? null : edid.model, manufacturer, true, edid);
    }

    static Kind classify(String id, String service, String deviceClass, String name, String[] compatible) {
        if (isMonitorInstance(id)) return Kind.MONITOR;
        if (isPrinterInstance(id) || id.startsWith("USB\\") && ("usbprint".equalsIgnoreCase(service)
                || "Printer".equalsIgnoreCase(deviceClass) || Arrays.stream(compatible).anyMatch(value ->
                value.toUpperCase(Locale.ROOT).startsWith("USB\\CLASS_07")))) return Kind.PRINTER;
        if (id.startsWith("USB\\") && ("usbscan".equalsIgnoreCase(service)
                || "Image".equalsIgnoreCase(deviceClass) && name.toLowerCase(Locale.ROOT).matches("(?s).*(scan|скан).*"))) {
            return Kind.SCANNER;
        }
        if (id.startsWith("HID\\") && Arrays.stream(compatible).anyMatch("HID_DEVICE_UP:0084_U:0004"::equalsIgnoreCase)) {
            return Kind.UPS;
        }
        return null;
    }

    private static boolean isMonitorInstance(String id) {
        return id.startsWith("DISPLAY\\") && !id.startsWith("DISPLAY\\DEFAULT_MONITOR\\");
    }

    static String builtInDisplayId(String instanceName, Object technology) {
        if (instanceName == null || technology == null) return null;
        long output;
        try {
            output = Long.parseLong(technology.toString());
        } catch (NumberFormatException exception) {
            return null;
        }
        // D3DKMDT_VOT_INTERNAL may arrive as a signed Java int from WMI.
        if (output != 6 && output != 11 && output != 13 && output != 0x80000000L && output != Integer.MIN_VALUE) {
            return null;
        }
        String id = instanceName.toUpperCase(Locale.ROOT).replaceFirst("_[0-9]+$", "");
        return isMonitorInstance(id) ? id : null;
    }

    private static boolean isPrinterInstance(String id) {
        return id.startsWith("USBPRINT\\") || id.startsWith("DOT4PRT\\") || id.startsWith("LPTENUM\\");
    }

    private static String physicalUsbInstance(String id, int node) {
        IntByReference parent = new IntByReference();
        String usbInterface = null;
        for (int depth = 0; depth < 6; depth++) {
            if (id.startsWith("USB\\VID_")) {
                String hardware = id.substring(0, id.lastIndexOf('\\'));
                if (!hardware.contains("&MI_")) return id;
                if (usbInterface == null) usbInterface = id;
            }
            if (Cfgmgr32.INSTANCE.CM_Get_Parent(parent, node, 0) != CR_SUCCESS) break;
            node = parent.getValue();
            id = CM_Get_Device_ID(node).toUpperCase(Locale.ROOT);
            if (id.startsWith("USB\\ROOT_HUB")) break;
        }
        return usbInterface;
    }

    private static String property(int node, int property) {
        return text(registryProperty(node, property));
    }

    private static String[] compatibleIds(int node) {
        Object value = registryProperty(node, CM_DRP_COMPATIBLEIDS);
        return value instanceof String[] ? (String[]) value : new String[0];
    }

    private static Object registryProperty(int node, int property) {
        try {
            return CM_Get_DevNode_Registry_Property(node, property);
        } catch (Cfgmgr32Util.Cfgmgr32Exception exception) {
            if (exception.getErrorCode() == CR_NO_SUCH_VALUE || exception.getErrorCode() == CR_INVALID_PROPERTY) return null;
            throw exception;
        }
    }

    static PeripheralScan summarize(List<Candidate> candidates, boolean complete) {
        Map<String, Device> byInstance = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        for (Candidate candidate : candidates) {
            byInstance.computeIfAbsent(candidate.instanceId, key -> new Device()).add(candidate);
        }
        PeripheralScan result = new PeripheralScan();
        result.monitorDetection = true;
        result.status = complete && byInstance.size() <= PeripheralScan.MAX_DEVICES ? ScanStatus.COMPLETE : ScanStatus.PARTIAL;
        result.devices = new ArrayList<>();
        for (Map.Entry<String, Device> entry : byInstance.entrySet()) {
            if (result.devices.size() == PeripheralScan.MAX_DEVICES) break;
            result.devices.add(entry.getValue().observation(entry.getKey()));
        }
        return result;
    }

    private static String anonymousId(String instanceId) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256")
                    .digest(instanceId.toUpperCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
            StringBuilder value = new StringBuilder("pnp:");
            for (byte part : hash) {
                value.append(Character.forDigit((part & 0xff) >>> 4, 16)).append(Character.forDigit(part & 15, 16));
            }
            return value.toString();
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private static String field(String value, int max) {
        if (value == null || value.matches("[\\s\\p{Z}\\u0085\\ufeff]*")) return "";
        if (value.codePointCount(0, value.length()) <= max) return value;
        return value.substring(0, value.offsetByCodePoints(0, max)).trim();
    }

    enum Kind { PRINTER, SCANNER, UPS, MONITOR }

    static final class Candidate {
        final String instanceId;
        final Kind kind;
        final String name;
        final String description;
        final String manufacturer;
        final boolean specific;
        final MonitorEdid edid;

        Candidate(String instanceId, Kind kind, String name, String description, String manufacturer, boolean specific) {
            this(instanceId, kind, name, description, manufacturer, specific, null);
        }

        Candidate(String instanceId, Kind kind, String name, String description, String manufacturer,
                boolean specific, MonitorEdid edid) {
            this.instanceId = instanceId;
            this.kind = kind;
            this.name = name;
            this.description = description;
            this.manufacturer = manufacturer;
            this.specific = specific;
            this.edid = edid;
        }
    }

    private static final class Device {
        private Candidate preferred;
        private boolean printer;
        private boolean scanner;

        void add(Candidate value) {
            printer |= value.kind == Kind.PRINTER;
            scanner |= value.kind == Kind.SCANNER;
            if (preferred == null || value.specific && !preferred.specific
                    || value.specific == preferred.specific && value.kind == Kind.PRINTER && preferred.kind != Kind.PRINTER) {
                preferred = value;
            }
        }

        PeripheralObservation observation(String instanceId) {
            PeripheralObservation device = new PeripheralObservation();
            device.localId = anonymousId(instanceId);
            device.type = preferred.kind == Kind.MONITOR ? "Монитор"
                    : printer && scanner ? "МФУ" : printer ? "Принтер" : scanner ? "Сканер" : "ИБП";
            if (preferred.edid != null) device.monitor = preferred.edid.specs;
            device.model = preferred.specific ? field(preferred.description, 256) : "";
            device.manufacturer = preferred.specific ? field(preferred.manufacturer, 256) : "";
            String label = preferred.specific && preferred.name != null ? preferred.name : device.model;
            device.name = field(label, 255);
            if (device.name.isEmpty()) device.name = device.type;
            device.inventoryNumber = "";
            return device;
        }
    }
}
