package com.pcinventory.agent.contract;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

public final class InventoryReport {
    public String reportId;
    public String deviceId;
    public Hardware hardware;
    public Assignment assignment;
    public ContractTimestamp submittedAt;
    public String submittedBy;
    public Status status;
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public PeripheralScan peripheralScan;
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public List<PeripheralReview> peripheralReview;
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public ContractTimestamp reviewedAt;
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public String reviewedBy;
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public Correction correction;

    public static final class Correction {
        public Hardware hardware;
        public Assignment assignment;
        public ContractTimestamp updatedAt;
        public String updatedBy;
    }

    public enum Status { PENDING, ACCEPTED, REJECTED }

    public static final class PeripheralScan {
        public static final int MAX_DEVICES = 12;
        public ScanStatus status;
        @JsonInclude(JsonInclude.Include.NON_NULL)
        public Boolean monitorDetection;
        public List<PeripheralObservation> devices;
    }

    public static final class PeripheralObservation {
        public String localId;
        public String name;
        public String type;
        public String manufacturer;
        public String model;
        public String inventoryNumber;
        @JsonInclude(JsonInclude.Include.NON_NULL)
        public MonitorSpecs monitor;
    }

    public static final class PeripheralReview {
        public ReviewAction action;
        public String inventoryNumber;
    }

    public enum ReviewAction { ADDED, MATCHED, EXCLUDED }

    public static final class MonitorSpecs {
        public Double diagonalInches;
        public Integer widthPx;
        public Integer heightPx;
    }

    public enum ScanStatus { COMPLETE, PARTIAL }
}
