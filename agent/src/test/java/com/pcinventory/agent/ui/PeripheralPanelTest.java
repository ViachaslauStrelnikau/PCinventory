package com.pcinventory.agent.ui;

import com.pcinventory.agent.contract.InventoryReport.PeripheralObservation;
import com.pcinventory.agent.contract.InventoryReport.PeripheralScan;
import com.pcinventory.agent.contract.InventoryReport.ScanStatus;
import org.junit.jupiter.api.Test;

import javax.swing.JButton;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.JTable;
import javax.swing.SwingUtilities;
import java.util.Arrays;
import java.util.Collections;

import static org.junit.jupiter.api.Assertions.*;

class PeripheralPanelTest {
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
                    .filter(component -> component instanceof JPanel).findFirst().get();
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
