import { describe, expect, it } from "vitest";
import {
  computeCompanyRevenueMetrics,
  computeFleetHealthMetrics,
  computeUserMetrics,
} from "./adminAnalytics";
import type { CompanyMemberRecord, CompanyRecord } from "@/contexts/WorkspaceContext";

const now = new Date("2026-12-01T10:00:00Z");

const sampleCompanies: CompanyRecord[] = [
  {
    id: "co-1",
    name: "Alpha VTC",
    legal_name: "Alpha SARL",
    rccm: null,
    ncc: null,
    email: null,
    phone: null,
    address: null,
    owner_user_id: "u-owner-1",
    status: "active",
    plan_code: "pro",
    plan_expires_at: null,
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
  },
  {
    id: "co-2",
    name: "Beta Mobility",
    legal_name: "Beta SA",
    rccm: null,
    ncc: null,
    email: null,
    phone: null,
    address: null,
    owner_user_id: "u-owner-2",
    status: "active",
    plan_code: "flotte",
    plan_expires_at: null,
    created_at: "2026-08-01T00:00:00Z",
    updated_at: "2026-08-01T00:00:00Z",
  },
];

const sampleMembers: CompanyMemberRecord[] = [
  {
    id: "m-1",
    company_id: "co-1",
    user_id: "u-mgr-1",
    role: "manager",
    status: "active",
    invited_email: "mgr@alpha.ci",
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
  },
];

describe("adminAnalytics", () => {
  it("computes global user totals, roles, and cumulative growth", () => {
    const metrics = computeUserMetrics(
      [
        { user_id: "u-admin", first_name: "Super", last_name: "Admin", created_at: "2026-04-10T00:00:00Z" },
        { user_id: "u-owner-1", first_name: "Ali", last_name: "K", created_at: "2026-10-05T00:00:00Z" },
        { user_id: "u-owner-2", first_name: "Bamba", last_name: "S", created_at: "2026-11-12T00:00:00Z" },
        { user_id: "u-mgr-1", first_name: "Moussa", last_name: "D", created_at: "2026-12-01T00:00:00Z" },
      ],
      [
        { user_id: "u-admin", role: "admin" },
        { user_id: "u-owner-1", role: "driver" },
      ],
      sampleMembers,
      sampleCompanies,
      [
        { id: "s1", user_id: "u-owner-1", plan: "pro", status: "active", current_period_end: null },
        { id: "s2", user_id: "u-owner-2", plan: "flotte", status: "expired", current_period_end: null },
      ],
      7,
      now,
      "fr"
    );

    expect(metrics.totalUsers).toBe(4);
    expect(metrics.adminUsers).toBe(1);
    expect(metrics.companyLeaders).toBe(2);
    expect(metrics.operationsStaff).toBe(1);
    expect(metrics.driversCount).toBe(7);
    expect(metrics.activeSubscriptions).toBe(1);
    expect(metrics.growthSeries).toHaveLength(6);
    expect(metrics.growthSeries[5]?.cumulativeUsers).toBe(4);
  });

  it("aggregates cumulative revenue across all companies and respects period filter", () => {
    const vehicles = [
      { id: "v1", model: "Corolla", plate_number: "AA-11", mileage: 45000, next_oil_change: 50000, user_id: "u-owner-1" },
      { id: "v2", model: "Camry", plate_number: "BB-22", mileage: 20000, next_oil_change: 25000, user_id: "u-owner-2" },
    ];
    const incomes = [
      { amount: 500000, date: "2026-11-20", user_id: "u-owner-1", vehicle_id: "v1" },
      { amount: 300000, date: "2026-08-10", user_id: "u-owner-2", vehicle_id: "v2" },
      { amount: 100000, date: "2026-11-28", user_id: "u-solo", vehicle_id: null },
    ];
    const expenses = [
      { amount: 150000, date: "2026-11-22", user_id: "u-owner-1", vehicle_id: "v1" },
    ];

    const allTime = computeCompanyRevenueMetrics(
      sampleCompanies,
      sampleMembers,
      vehicles,
      incomes,
      expenses,
      "all",
      now,
      "fr"
    );
    expect(allTime.totalCumulativeRevenue).toBe(900000);
    expect(allTime.totalCumulativeExpenses).toBe(150000);
    expect(allTime.totalNetProfit).toBe(750000);
    expect(allTime.companyBreakdown[0]?.companyName).toBe("Alpha VTC");
    expect(allTime.companyBreakdown[0]?.revenue).toBe(500000);

    const last30 = computeCompanyRevenueMetrics(
      sampleCompanies,
      sampleMembers,
      vehicles,
      incomes,
      expenses,
      "30d",
      now,
      "fr"
    );
    expect(last30.totalCumulativeRevenue).toBe(600000);
  });

  it("classifies global fleet health into healthy, warning, and critical states", () => {
    const vehicles = [
      {
        id: "v-healthy",
        model: "Toyota Corolla",
        plate_number: "OK-001",
        mileage: 12000,
        next_oil_change: 17000,
        insurance_expiry: "2027-05-01",
        technical_inspection_expiry: "2027-06-01",
        user_id: "u-owner-1",
      },
      {
        id: "v-warning",
        model: "Hyundai Elantra",
        plate_number: "WR-002",
        mileage: 19400,
        next_oil_change: 20000,
        insurance_expiry: "2027-05-01",
        technical_inspection_expiry: "2027-06-01",
        user_id: "u-owner-1",
      },
      {
        id: "v-critical",
        model: "Kia Rio",
        plate_number: "CR-003",
        mileage: 31000,
        next_oil_change: 30000,
        insurance_expiry: "2026-11-15",
        technical_inspection_expiry: "2027-06-01",
        user_id: "u-owner-2",
      },
    ];

    const health = computeFleetHealthMetrics(
      vehicles,
      [
        {
          id: "maint-1",
          vehicle_id: "v-warning",
          type: "Freins",
          status: "pending",
          date: "2026-12-02",
        },
      ],
      [
        {
          vehicle_id: "v-healthy",
          imei: "123456789012345",
          is_active: true,
          last_seen_at: "2026-12-01T08:00:00Z",
        },
      ],
      sampleCompanies,
      sampleMembers,
      now
    );

    expect(health.totalVehicles).toBe(3);
    expect(health.healthyCount).toBe(1);
    expect(health.warningCount).toBe(1);
    expect(health.criticalCount).toBe(1);
    expect(health.oilOverdueCount).toBe(1);
    expect(health.oilSoonCount).toBe(1);
    expect(health.insuranceExpiredCount).toBe(1);
    expect(health.pendingMaintenanceCount).toBe(1);
    expect(health.gpsOnline24hCount).toBe(1);
    expect(health.attentionVehicles[0]?.status).toBe("critical");
    expect(health.attentionVehicles[0]?.companyName).toBe("Beta Mobility");
  });
});
