package com.pcinventory.agent.ui;

import com.pcinventory.agent.contract.InventoryReport.PeripheralObservation;
import com.pcinventory.agent.contract.InventoryReport.MonitorSpecs;
import com.pcinventory.agent.contract.InventoryReport.PeripheralScan;
import com.pcinventory.agent.contract.InventoryReport.ScanStatus;

import javax.swing.BorderFactory;
import javax.swing.DefaultCellEditor;
import javax.swing.JButton;
import javax.swing.JComboBox;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.JTable;
import javax.swing.JTextField;
import javax.swing.ListSelectionModel;
import javax.swing.event.DocumentEvent;
import javax.swing.event.DocumentListener;
import javax.swing.table.AbstractTableModel;
import java.awt.BorderLayout;
import java.awt.FlowLayout;
import java.awt.GridLayout;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class PeripheralPanel extends JPanel {
    private static final Field[] MONITOR_FIELDS = {Field.DIAGONAL, Field.WIDTH, Field.HEIGHT};
    private final Runnable onChange;
    private final List<Row> manual = new ArrayList<>();
    private final Map<String, EnumMap<Field, String>> edits = new HashMap<>();
    private final Set<String> excluded = new HashSet<>();
    private final List<Row> rows = new ArrayList<>();
    private final DeviceTableModel model = new DeviceTableModel();
    private final JTable table = new JTable(model);
    private final JButton add = new JButton("Добавить");
    private final JButton remove = new JButton("Убрать из отчёта");
    private final JLabel status = new JLabel();
    private final JPanel monitorEditor = new JPanel(new GridLayout(2, 3, 6, 2));
    private final EnumMap<Field, JTextField> monitorInputs = new EnumMap<>(Field.class);
    private boolean updatingMonitor;
    private PeripheralScan found;
    private boolean partial = true;
    private boolean editable = true;
    private int revision;

    PeripheralPanel(Runnable onChange) {
        super(new BorderLayout(0, 6));
        this.onChange = onChange;
        setBorder(BorderFactory.createEmptyBorder(7, 7, 7, 7));
        table.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
        table.putClientProperty("terminateEditOnFocusLost", Boolean.TRUE);
        JComboBox<String> types = new JComboBox<>(new String[]{
            "Монитор", "Принтер", "Сканер", "МФУ", "Роутер", "Коммутатор", "Точка доступа", "ИБП", "Другое"
        });
        types.setEditable(true);
        table.getColumnModel().getColumn(1).setCellEditor(new DefaultCellEditor(types));
        table.getColumnModel().getColumn(0).setPreferredWidth(180);
        table.getSelectionModel().addListSelectionListener(event -> {
            updateActions();
            showSelectedMonitor();
        });
        add.addActionListener(event -> addDevice());
        remove.addActionListener(event -> removeDevice());
        JPanel buttons = new JPanel(new FlowLayout(FlowLayout.LEADING, 6, 0));
        buttons.add(add);
        buttons.add(remove);
        JPanel header = new JPanel(new BorderLayout(0, 5));
        header.add(status, BorderLayout.PAGE_START);
        header.add(monitorEditor, BorderLayout.CENTER);
        for (Field field : MONITOR_FIELDS) {
            JTextField input = new JTextField(8);
            JLabel label = new JLabel(field.label);
            label.setLabelFor(input);
            monitorEditor.add(label);
            monitorInputs.put(field, input);
            input.getDocument().addDocumentListener(new DocumentListener() {
                @Override public void insertUpdate(DocumentEvent event) { recordMonitorValue(field, input); }
                @Override public void removeUpdate(DocumentEvent event) { recordMonitorValue(field, input); }
                @Override public void changedUpdate(DocumentEvent event) { recordMonitorValue(field, input); }
            });
        }
        for (Field field : MONITOR_FIELDS) monitorEditor.add(monitorInputs.get(field));
        monitorEditor.setVisible(false);
        add(header, BorderLayout.PAGE_START);
        add(new JScrollPane(table), BorderLayout.CENTER);
        add(buttons, BorderLayout.PAGE_END);
        updateActions();
    }

    void showScan(PeripheralScan result) {
        found = result;
        refreshRows();
    }

    void stopEditing() {
        if (table.isEditing()) table.getCellEditor().stopCellEditing();
    }

    void setEditable(boolean value) {
        editable = value;
        table.setEnabled(editable);
        monitorInputs.values().forEach(input -> input.setEnabled(editable));
        updateActions();
    }

    int revision() {
        return revision;
    }

    int deviceCount() {
        return rows.size();
    }

    boolean rowsValid() {
        return rows.stream().allMatch(row -> !row.get(Field.NAME).isEmpty() && !row.get(Field.TYPE).isEmpty() && row.validMonitor());
    }

    PeripheralScan scan() {
        PeripheralScan scan = new PeripheralScan();
        scan.status = partial ? ScanStatus.PARTIAL : ScanStatus.COMPLETE;
        scan.monitorDetection = found == null ? null : found.monitorDetection;
        scan.devices = new ArrayList<>();
        for (Row row : rows) {
            PeripheralObservation device = new PeripheralObservation();
            device.localId = row.base.localId;
            device.name = row.get(Field.NAME);
            device.type = row.get(Field.TYPE);
            device.manufacturer = row.get(Field.MANUFACTURER);
            device.model = row.get(Field.MODEL);
            device.inventoryNumber = row.get(Field.INVENTORY_NUMBER);
            if (row.isMonitor()) device.monitor = row.monitorSpecs();
            scan.devices.add(device);
        }
        return scan;
    }

    private void addDevice() {
        stopEditing();
        if (rows.size() >= PeripheralScan.MAX_DEVICES) return;
        Row row = new Row(new PeripheralObservation(), new EnumMap<>(Field.class));
        manual.add(row);
        refreshRows();
        int index = rows.indexOf(row);
        table.changeSelection(index, 0, false, false);
        table.editCellAt(index, 0);
        if (table.getEditorComponent() != null) table.getEditorComponent().requestFocusInWindow();
    }

    private void removeDevice() {
        stopEditing();
        int index = table.getSelectedRow();
        if (index < 0) return;
        Row row = rows.get(index);
        if (row.base.localId == null) manual.remove(row);
        else excluded.add(row.base.localId);
        refreshRows();
    }

    private void refreshRows() {
        rows.clear();
        rows.addAll(manual);
        partial = found == null || found.status == ScanStatus.PARTIAL;
        if (found != null) {
            for (PeripheralObservation device : found.devices) {
                if (excluded.contains(device.localId) || rows.size() >= PeripheralScan.MAX_DEVICES) {
                    partial = true;
                    continue;
                }
                EnumMap<Field, String> overrides = edits.computeIfAbsent(device.localId, key -> new EnumMap<>(Field.class));
                rows.add(new Row(device, overrides));
            }
        }
        model.fireTableDataChanged();
        updateActions();
        showSelectedMonitor();
        changed();
    }

    private void updateActions() {
        add.setEnabled(editable && rows.size() < PeripheralScan.MAX_DEVICES);
        remove.setEnabled(editable && table.getSelectedRow() >= 0);
        String scanStatus = found == null ? "Ожидание чтения устройств"
                : partial ? "Сканирование неполное" : "Сканирование завершено";
        status.setText(scanStatus + " · Устройств в отчёте " + rows.size() + " из " + PeripheralScan.MAX_DEVICES);
        if (rows.stream().anyMatch(row -> !row.validMonitor())) {
            status.setText("Проверьте диагональ и обе стороны родного разрешения монитора.");
        }
        status.setToolTipText("Укажите имя и тип каждого подключённого устройства. Двойной щелчок открывает ячейку.");
    }

    private void changed() {
        revision++;
        onChange.run();
    }

    private Row selectedMonitor() {
        int selected = table.getSelectedRow();
        if (selected < 0 || selected >= rows.size()) return null;
        Row row = rows.get(selected);
        return row.isMonitor() ? row : null;
    }

    private void showSelectedMonitor() {
        Row row = selectedMonitor();
        monitorEditor.setVisible(row != null);
        if (row == null) return;
        updatingMonitor = true;
        try {
            for (Field field : MONITOR_FIELDS) monitorInputs.get(field).setText(row.get(field));
        } finally {
            updatingMonitor = false;
        }
    }

    private void recordMonitorValue(Field field, JTextField input) {
        if (updatingMonitor) return;
        Row row = selectedMonitor();
        if (row == null) return;
        row.overrides.put(field, input.getText().trim());
        updateActions();
        changed();
    }

    private final class DeviceTableModel extends AbstractTableModel {
        @Override public int getRowCount() { return rows.size(); }
        @Override public int getColumnCount() { return Field.DIAGONAL.ordinal(); }
        @Override public String getColumnName(int column) { return Field.values()[column].label; }
        @Override public Object getValueAt(int row, int column) { return rows.get(row).get(Field.values()[column]); }
        @Override public boolean isCellEditable(int row, int column) { return editable; }

        @Override public void setValueAt(Object value, int row, int column) {
            Field field = Field.values()[column];
            Row entry = rows.get(row);
            String normalized = value == null ? "" : value.toString().trim();
            if (normalized.codePointCount(0, normalized.length()) > field.limit) {
                normalized = normalized.substring(0, normalized.offsetByCodePoints(0, field.limit)).trim();
            }
            if (normalized.matches("[\\s\\p{Z}\\u0085\\ufeff]*")) normalized = "";
            if (normalized.equals(entry.get(field))) return;
            entry.overrides.put(field, normalized);
            fireTableCellUpdated(row, column);
            if (field == Field.TYPE) {
                showSelectedMonitor();
                updateActions();
            }
            changed();
        }
    }

    private enum Field {
        NAME("Имя", 255), TYPE("Тип", 120), MANUFACTURER("Производитель", 256),
        MODEL("Модель", 256), INVENTORY_NUMBER("Инвентарный №", 256),
        DIAGONAL("Диагональ, дюймы", 16), WIDTH("Ширина родного разрешения, px", 5),
        HEIGHT("Высота родного разрешения, px", 5);

        final String label;
        final int limit;

        Field(String label, int limit) {
            this.label = label;
            this.limit = limit;
        }
    }

    private static final class Row {
        final PeripheralObservation base;
        final EnumMap<Field, String> overrides;

        Row(PeripheralObservation base, EnumMap<Field, String> overrides) {
            this.base = base;
            this.overrides = overrides;
        }

        String get(Field field) {
            String value = overrides.get(field);
            if (value == null) {
                switch (field) {
                    case NAME: value = base.name; break;
                    case TYPE: value = base.type; break;
                    case MANUFACTURER: value = base.manufacturer; break;
                    case MODEL: value = base.model; break;
                    case INVENTORY_NUMBER: value = base.inventoryNumber; break;
                    case DIAGONAL: value = base.monitor == null || base.monitor.diagonalInches == null ? null
                            : base.monitor.diagonalInches.toString().replace('.', ','); break;
                    case WIDTH: value = base.monitor == null || base.monitor.widthPx == null ? null : base.monitor.widthPx.toString(); break;
                    case HEIGHT: value = base.monitor == null || base.monitor.heightPx == null ? null : base.monitor.heightPx.toString(); break;
                    default: throw new IllegalArgumentException("Unknown peripheral field");
                }
            }
            return value == null ? "" : value;
        }

        boolean isMonitor() {
            return "Монитор".equalsIgnoreCase(get(Field.TYPE));
        }

        boolean validMonitor() {
            if (!isMonitor()) return true;
            try {
                monitorSpecs();
                return true;
            } catch (IllegalArgumentException exception) {
                return false;
            }
        }

        MonitorSpecs monitorSpecs() {
            String diagonal = get(Field.DIAGONAL);
            String width = get(Field.WIDTH);
            String height = get(Field.HEIGHT);
            if (diagonal.isEmpty() && width.isEmpty() && height.isEmpty()) return null;
            MonitorSpecs specs = new MonitorSpecs();
            if (!diagonal.isEmpty()) {
                specs.diagonalInches = Double.parseDouble(diagonal.replace(',', '.'));
                if (!(specs.diagonalInches >= 0.1 && specs.diagonalInches <= 1000)) throw new IllegalArgumentException("Diagonal");
            }
            if (!width.isEmpty() || !height.isEmpty()) {
                specs.widthPx = pixels(width);
                specs.heightPx = pixels(height);
            }
            return specs;
        }

        private static int pixels(String value) {
            int size = Integer.parseInt(value);
            if (size < 1 || size > 32768) throw new IllegalArgumentException("Resolution");
            return size;
        }
    }
}
