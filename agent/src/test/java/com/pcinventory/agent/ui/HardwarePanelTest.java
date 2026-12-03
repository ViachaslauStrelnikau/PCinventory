package com.pcinventory.agent.ui;

import com.pcinventory.agent.collector.HardwareSnapshot;
import org.junit.jupiter.api.Test;

import javax.swing.JLabel;
import javax.swing.SwingUtilities;
import java.awt.Component;
import java.awt.Container;

import static org.junit.jupiter.api.Assertions.assertEquals;

class HardwarePanelTest {
    @Test
    void showsAllReportedPositionsWithoutCallingUnverifiedPositionsFree() throws Exception {
        SwingUtilities.invokeAndWait(() -> {
            HardwareSnapshot probe = new HardwareSnapshot();
            probe.slotsTotal = 4;
            HardwarePanel panel = new HardwarePanel();
            panel.showProbe(probe);

            assertEquals(4, countLabels(panel, "Не проверено"));
            assertEquals(0, countLabels(panel, "Свободен"));

            probe.slotsTotal = 70;
            panel.showProbe(probe);
            assertEquals(64, countLabels(panel, "Не проверено"));
            assertEquals(1, countLabels(panel, "Ещё мест по данным прошивки: 6"));
        });
    }

    private static int countLabels(Component component, String text) {
        if (component instanceof JLabel) {
            return text.equals(((JLabel) component).getText()) ? 1 : 0;
        }
        int count = 0;
        if (component instanceof Container) {
            for (Component child : ((Container) component).getComponents()) {
                count += countLabels(child, text);
            }
        }
        return count;
    }
}
