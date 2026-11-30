import { describe, it, expect, beforeEach } from "vitest";
import {
  DEFAULT_CHECKLIST,
  computeOverallStatus,
  createInspectionRecord,
  deleteInspectionRecord,
  formatInspectionSummary,
  readInspections,
} from "./inspections";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("inspections helpers", () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    Object.defineProperty(globalThis, "window", {
      value: { localStorage },
      configurable: true,
      writable: true,
    });
  });

  it("computes overall status with priority issue > attention > ok", () => {
    expect(computeOverallStatus({ ...DEFAULT_CHECKLIST })).toBe("ok");
    expect(computeOverallStatus({ ...DEFAULT_CHECKLIST, tires: "attention" })).toBe("attention");
    expect(
      computeOverallStatus({ ...DEFAULT_CHECKLIST, tires: "attention", brakesFluids: "issue" })
    ).toBe("issue");
  });

  it("creates, persists per user, formats, and deletes inspection records", () => {
    const record = createInspectionRecord("user-1", {
      vehicleId: "veh-1",
      driverId: "drv-1",
      type: "check_in",
      mileage: 124500,
      fuelLevel: 85,
      checklist: { ...DEFAULT_CHECKLIST, exterior: "attention" },
      notes: "Petite rayure pare-chocs",
    });

    expect(record.overallStatus).toBe("attention");
    expect(readInspections("user-1")).toHaveLength(1);
    expect(readInspections("user-2")).toHaveLength(0);

    const summary = formatInspectionSummary(record);
    expect(summary).toContain("Check-in");
    expect(summary).toContain("À surveiller");
    expect(summary).toContain("124500 km");
    expect(summary).toContain("85%");
    expect(summary).toContain("Petite rayure pare-chocs");

    const remaining = deleteInspectionRecord("user-1", record.id);
    expect(remaining).toHaveLength(0);
    expect(readInspections("user-1")).toHaveLength(0);
  });
});
