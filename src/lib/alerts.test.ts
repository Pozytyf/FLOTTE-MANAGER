import { describe, it, expect } from "vitest";
import {
  DEFAULT_ALERT_THRESHOLDS,
  computeAlerts,
  computeVehicleOilChangeMetrics,
} from "./alerts";

describe("oil change alerts by distance since last oil change", () => {
  it("computes distance traveled from the latest completed oil change maintenance", () => {
    const metrics = computeVehicleOilChangeMetrics(
      { id: "v1", mileage: 84250, next_oil_change: 85000 },
      [
        {
          id: "m1",
          vehicle_id: "v1",
          type: "Vidange",
          status: "completed",
          date: "2026-10-01",
          last_oil_change_km: 80000,
          oil_change_interval: 5000,
          next_oil_change_km: 85000,
        },
      ]
    );

    expect(metrics.lastOilChangeKm).toBe(80000);
    expect(metrics.intervalKm).toBe(5000);
    expect(metrics.kmSinceLastOilChange).toBe(4250);
    expect(metrics.kmRemaining).toBe(750);
  });

  it("triggers oil change alert using maintenance history even when vehicle.next_oil_change is null", () => {
    const alerts = computeAlerts(
      {
        vehicles: [
          {
            id: "v1",
            model: "Toyota Corolla",
            plate_number: "1234 AB 01",
            mileage: 84600,
            next_oil_change: null,
          },
        ],
        drivers: [],
        documents: [],
        oilMaintenances: [
          {
            id: "m1",
            vehicle_id: "v1",
            type: "Vidange moteur",
            status: "completed",
            date: "2026-10-01",
            last_oil_change_km: 80000,
            oil_change_interval: 5000,
            next_oil_change_km: 85000,
          },
        ],
      },
      DEFAULT_ALERT_THRESHOLDS,
      new Date("2026-11-30T10:00:00Z")
    );

    expect(alerts).toHaveLength(1);
    expect(alerts[0].type).toBe("oil_change");
    expect(alerts[0].severity).toBe("warning");
    expect(alerts[0].message).toContain("km parcourus depuis la dernière vidange");
  });

  it("marks alert as error when mileage traveled exceeds oil change interval", () => {
    const alerts = computeAlerts(
      {
        vehicles: [
          {
            id: "v1",
            model: "Suzuki Dzire",
            plate_number: "9012 EF 01",
            mileage: 45300,
            next_oil_change: 45000,
          },
        ],
        drivers: [],
        documents: [],
        oilMaintenances: [
          {
            id: "m1",
            vehicle_id: "v1",
            type: "Vidange",
            status: "completed",
            date: "2026-09-15",
            last_oil_change_km: 40000,
            oil_change_interval: 5000,
            next_oil_change_km: 45000,
          },
        ],
      },
      DEFAULT_ALERT_THRESHOLDS,
      new Date("2026-11-30T10:00:00Z")
    );

    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe("error");
    expect(alerts[0].daysRemaining).toBe(-300);
  });
});


describe("document alert thresholds", () => {
  const base = {
    vehicles: [],
    drivers: [],
    oilMaintenances: [],
  };

  it("honors an explicit zero-day alert threshold", () => {
    const alerts = computeAlerts(
      { ...base, documents: [{ id: "doc-1", name: "Assurance", doc_type: "insurance", expiry_date: "2026-12-10", alert_days: 0 }] },
      DEFAULT_ALERT_THRESHOLDS,
      new Date("2026-11-30T00:00:00Z"),
    );
    expect(alerts).toHaveLength(0);
  });

  it("still alerts on the expiry date when the threshold is zero", () => {
    const alerts = computeAlerts(
      { ...base, documents: [{ id: "doc-1", name: "Assurance", doc_type: "insurance", expiry_date: "2026-11-30", alert_days: 0 }] },
      DEFAULT_ALERT_THRESHOLDS,
      new Date("2026-11-30T00:00:00Z"),
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].type).toBe("document");
  });
});
