package com.pcinventory.agent.ui;

import com.pcinventory.agent.collector.HardwareSnapshot;
import org.junit.jupiter.api.Test;

import javax.swing.JTabbedPane;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.SwingUtilities;
import java.awt.BorderLayout;
import java.awt.Dimension;
import java.awt.GraphicsEnvironment;
import java.awt.Rectangle;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeFalse;

class InventoryWindowTest {
    @Test
    void keepsFormAndFooterInViewWhenSwitchingTabsAtMinimumSize() throws Exception {
        assumeFalse(GraphicsEnvironment.isHeadless());
        SwingUtilities.invokeAndWait(() -> {
            InventoryWindow window = new InventoryWindow(HardwareSnapshot::new, true, null, null);
            try {
                Dimension configuredSize = window.getSize();
                JPanel content = assertInstanceOf(JPanel.class, window.getContentPane());
                BorderLayout layout = assertInstanceOf(BorderLayout.class, content.getLayout());
                JTabbedPane tabs = assertInstanceOf(JTabbedPane.class, layout.getLayoutComponent(BorderLayout.CENTER));
                JPanel bottom = assertInstanceOf(JPanel.class, layout.getLayoutComponent(BorderLayout.PAGE_END));
                assertInstanceOf(JScrollPane.class, tabs.getComponentAt(0));
                for (Dimension size : new Dimension[] {configuredSize, window.getMinimumSize()}) {
                    window.setSize(size);
                    tabs.setSelectedIndex(0);
                    window.validate();
                    Rectangle hardwareFooter = bottom.getBounds();

                    tabs.setSelectedIndex(1);
                    window.validate();
                    assertEquals(hardwareFooter, bottom.getBounds());
                    assertEquals(bottom.getPreferredSize().height, bottom.getHeight());
                    assertTrue(new Rectangle(content.getSize()).contains(bottom.getBounds()));
                    assertTrue(tabs.getHeight() > 0);
                }
            } finally {
                window.dispose();
            }
        });
    }
}
