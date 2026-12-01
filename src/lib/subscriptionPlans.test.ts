import { describe, expect, it } from "vitest";
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  calculatePlanPrice,
  computeUsagePercent,
  isQuotaExceeded,
  normalizePlanRecord,
  sanitizePlanCode,
} from "./subscriptionPlans";

describe("subscriptionPlans", () => {
  it("sanitizes plan codes safely", () => {
    expect(sanitizePlanCode(" Flotte Premium! ")).toBe("flotte_premium");
    expect(sanitizePlanCode("Pro-2026")).toBe("pro-2026");
  });

  it("calculates monthly and discounted annual prices accurately", () => {
    const pro = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.code === "pro")!;
    expect(calculatePlanPrice(pro, 1)).toBe(20000);
    expect(calculatePlanPrice(pro, 3)).toBe(60000);
    // 20000 * 12 = 240000, 20% discount -> 192000
    expect(calculatePlanPrice(pro, 12)).toBe(192000);
  });

  it("checks vehicle/company quotas including unlimited nulls", () => {
    expect(isQuotaExceeded(2, 1)).toBe(false);
    expect(isQuotaExceeded(2, 2)).toBe(true);
    expect(isQuotaExceeded(null, 500)).toBe(false);
    expect(computeUsagePercent(5, 3)).toBe(60);
    expect(computeUsagePercent(null, 25)).toBe(0);
  });

  it("normalizes custom plan records cleanly", () => {
    const plan = normalizePlanRecord({
      code: "VIP Fleet",
      name: "  VIP  ",
      monthly_price: 75000,
      annual_discount_percent: 120,
      max_vehicles: null,
      max_drivers: 30,
    });
    expect(plan.code).toBe("vip_fleet");
    expect(plan.name).toBe("VIP");
    expect(plan.annual_discount_percent).toBe(90);
    expect(plan.max_vehicles).toBeNull();
    expect(plan.max_drivers).toBe(30);
  });
});
