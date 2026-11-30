import { describe, expect, it } from "vitest";
import {
  buildMonthlyActivityReport,
  formatPdfCurrency,
  formatPdfInteger,
} from "./exportUtils";

describe("exportUtils monthly accounting & formatting", () => {
  it("formats French currency and integers using plain ASCII spaces for jsPDF compatibility", () => {
    const currency = formatPdfCurrency(125500, "CFA");
    expect(currency).toBe("125 500 CFA");
    expect(currency).not.toMatch(/[\u00a0\u202f]/);

    const integer = formatPdfInteger(42000);
    expect(integer).toBe("42 000");
    expect(integer).not.toMatch(/[\u00a0\u202f]/);
  });

  it("aggregates monthly activity without double-counting shift-linked incomes or expenses", () => {
    const report = buildMonthlyActivityReport({
      month: "2026-11",
      monthLabel: "novembre 2026",
      vehicles: [{ id: "v1", model: "Toyota Corolla", plate_number: "AB-123-CD" }],
      shifts: [
        {
          id: "s1",
          start_time: "2026-11-05T08:00:00Z",
          end_time: "2026-11-05T18:00:00Z",
          start_mileage: 10000,
          end_mileage: 10180,
          total_revenue: 45000,
          fuel_cost: 8000,
          status: "completed",
          vehicle_id: "v1",
        },
        {
          id: "s2",
          start_time: "2026-11-12T08:00:00Z",
          end_time: "2026-11-12T17:00:00Z",
          start_mileage: 10180,
          end_mileage: 10300,
          total_revenue: 35000,
          fuel_cost: 5000,
          status: "completed",
          vehicle_id: "v1",
        },
      ],
      incomes: [
        // Linked to shift s1 -> must NOT double-count
        { id: "i1", date: "2026-11-05", amount: 45000, shift_id: "s1", vehicle_id: "v1" },
        // Standalone non-shift income -> must be included
        { id: "i2", date: "2026-11-15", amount: 20000, shift_id: null, vehicle_id: "v1" },
      ],
      expenses: [
        // Linked to shift s1 -> must NOT double-count
        { id: "e1", date: "2026-11-05", amount: 8000, category: "fuel", shift_id: "s1", vehicle_id: "v1" },
        // Standalone expenses -> must be included
        { id: "e2", date: "2026-11-10", amount: 15000, category: "maintenance", shift_id: null, vehicle_id: "v1" },
        { id: "e3", date: "2026-11-15", amount: 2000, category: "tolls", shift_id: null, vehicle_id: "v1" },
      ],
    });

    expect(report.shiftRevenue).toBe(80000);
    expect(report.standaloneIncomeRevenue).toBe(20000);
    expect(report.totalRevenue).toBe(100000);

    expect(report.shiftFuelCost).toBe(13000);
    expect(report.standaloneExpensesTotal).toBe(17000);
    expect(report.totalExpenses).toBe(30000);
    expect(report.netProfit).toBe(70000);

    expect(report.totalKm).toBe(300);
    expect(report.shiftCount).toBe(2);
    expect(report.avgRevenuePerShift).toBe(40000);

    expect(report.categoryBreakdown.map((c) => c.category)).toEqual([
      "maintenance",
      "fuel",
      "tolls",
    ]);
    expect(report.dailyRows.map((d) => d.date)).toEqual([
      "2026-11-05",
      "2026-11-10",
      "2026-11-12",
      "2026-11-15",
    ]);
    expect(report.dailyRows[3]).toMatchObject({
      date: "2026-11-15",
      revenue: 20000,
      expenses: 2000,
      net: 18000,
    });
  });
});
