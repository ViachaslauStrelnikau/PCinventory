package com.pcinventory.agent.ui;

import com.pcinventory.agent.contract.InventoryReport.PeripheralObservation;
import com.pcinventory.agent.contract.InventoryReport.PeripheralScan;
import com.pcinventory.agent.contract.InventoryReport.ScanStatus;
import org.junit.jupiter.api.Test;

import javax.swing.JButton;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.JTable;
import javax.swing.JTextField;
import javax.swing.SwingUtilities;
import java.awt.BorderLayout;
import java.util.Arrays;
import java.util.Collections;

import static org.junit.jupiter.api.Assertions.*;

class PeripheralPanelTest {
    @Test
    void keepsMonitorOverridesAfterRereadAndRequiresBothResolutionDimensions() throws Exception {
        SwingUtilities.invokeAndWait(() -> {
            PeripheralPanel panel = new PeripheralPanel(() -> { });
            PeripheralObservation detected = new PeripheralObservation();
            detected.localId = "pnp:monitor";
            detected.name = "Monitor";
            detected.type = "Монитор";
            PeripheralScan scan = new PeripheralScan();
            scan.status = ScanStatus.COMPLETE;
            scan.devices = Collections.singletonList(detected);
            panel.showScan(scan);

            BorderLayout layout = (BorderLayout) panel.getLayout();
            JScrollPane scroll = (JScrollPane) layout.getLayoutComponent(BorderLayout.CENTER);
            JTable table = (JTable) scroll.getViewport().getView();
            JPanel header = (JPanel) layout.getLayoutComponent(BorderLayout.PAGE_START);
            JPanel editor = (JPanel) ((BorderLayout) header.getLayout()).getLayoutComponent(BorderLayout.CENTER);
            assertFalse(editor.isVisible());
            table.setRowSelectionInterval(0, 0);
            assertTrue(editor.isVisible());
            JTextField[] inputs = Arrays.stream(editor.getComponents()).filter(JTextField.class::isInstance)
                    .toArray(JTextField[]::new);
            inputs[0].setText("23,8");
            inputs[1].setText("1920");
            assertFalse(panel.rowsValid());
            inputs[2].setText("1080");
            assertTrue(panel.rowsValid());

            panel.showScan(scan);
            PeripheralObservation monitor = panel.scan().devices.get(0);
            assertEquals(23.8, monitor.monitor.diagonalInches);
            assertEquals(1920, monitor.monitor.widthPx);
            assertEquals(1080, monitor.monitor.heightPx);
            table.getModel().setValueAt("Другое", 0, 1);
            assertNull(panel.scan().devices.get(0).monitor);
        });
    }

    @Test
    void preservesManualRowsAndEditsOnRereadAndMakesExclusionsPartial() throws Exception {
        SwingUtilities.invokeAndWait(() -> {
            PeripheralPanel panel = new PeripheralPanel(() -> { });
            PeripheralObservation detected = new PeripheralObservation();
            detected.localId = "pnp:printer";
            detected.name = "Printer";
            detected.type = "Принтер";
            PeripheralScan scan = new PeripheralScan();
            scan.status = ScanStatus.COMPLETE;
            scan.devices = Collections.singletonList(detected);
            panel.showScan(scan);

            JScrollPane scroll = (JScrollPane) Arrays.stream(panel.getComponents())
                    .filter(component -> component instanceof JScrollPane).findFirst().get();
            JTable table = (JTable) scroll.getViewport().getView();
            JPanel actions = (JPanel) Arrays.stream(panel.getComponents())
                    .filter(component -> component instanceof JPanel
                            && ((JPanel) component).getLayout() instanceof java.awt.FlowLayout).findFirst().get();
            table.getModel().setValueAt("00042", 0, 4);
            ((JButton) actions.getComponent(0)).doClick(0);
            panel.stopEditing();
            assertFalse(panel.rowsValid());
            table.getModel().setValueAt("Manual device", 0, 0);
            table.getModel().setValueAt("Сканер", 0, 1);
            assertTrue(panel.rowsValid());

            panel.showScan(scan);
            assertEquals(2, panel.scan().devices.size());
            assertEquals("00042", panel.scan().devices.get(1).inventoryNumber);
            assertNull(panel.scan().devices.get(0).localId);
            table.setRowSelectionInterval(1, 1);
            ((JButton) actions.getComponent(1)).doClick(0);
            assertEquals(ScanStatus.PARTIAL, panel.scan().status);
            assertEquals(1, panel.scan().devices.size());
            panel.showScan(scan);
            assertEquals("Manual device", panel.scan().devices.get(0).name);
            assertEquals(ScanStatus.PARTIAL, panel.scan().status);
        });
    }
}
