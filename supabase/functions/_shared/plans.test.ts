import { describe, expect, it } from "vitest";
import {
  addMonthsClampedUtc,
  computeSubscriptionPeriodEnd,
  verifyCinetPayAcceptance,
} from "./plans";

describe("cinetpay billing & period helpers", () => {
  it("adds months without end-of-month overflow (Jan 31 + 1 month -> Feb 28/29)", () => {
    const jan31NonLeap = new Date("2025-01-31T10:15:00.000Z");
    expect(addMonthsClampedUtc(jan31NonLeap, 1).toISOString()).toBe("2025-02-28T10:15:00.000Z");

    const jan31Leap = new Date("2024-01-31T10:15:00.000Z");
    expect(addMonthsClampedUtc(jan31Leap, 1).toISOString()).toBe("2024-02-29T10:15:00.000Z");

    const mar31 = new Date("2025-03-31T08:00:00.000Z");
    expect(addMonthsClampedUtc(mar31, 1).toISOString()).toBe("2025-04-30T08:00:00.000Z");
  });

  it("preserves remaining active days when switching to a different plan", () => {
    const now = new Date("2026-01-10T00:00:00.000Z");
    const existingSub = {
      plan: "essentiel",
      status: "active",
      current_period_end: "2026-01-31T00:00:00.000Z", // 21 remaining days
    };

    const nextEnd = computeSubscriptionPeriodEnd(existingSub, 1, now);
    expect(nextEnd.toISOString()).toBe("2026-02-28T00:00:00.000Z");
  });

  it("starts from now when prior plan is free or expired", () => {
    const now = new Date("2026-04-15T12:00:00.000Z");
    expect(
      computeSubscriptionPeriodEnd(
        { plan: "pro", status: "active", current_period_end: "2026-04-01T00:00:00.000Z" },
        1,
        now
      ).toISOString()
    ).toBe("2026-05-15T12:00:00.000Z");

    expect(
      computeSubscriptionPeriodEnd(
        { plan: "free", status: "active", current_period_end: "2099-01-01T00:00:00.000Z" },
        1,
        now
      ).toISOString()
    ).toBe("2026-05-15T12:00:00.000Z");
  });

  it("requires ACCEPTED status, full amount, and XOF currency", () => {
    expect(verifyCinetPayAcceptance({ status: "ACCEPTED", amount: 20000, currency: "XOF" }, 20000)).toBe(true);
    expect(verifyCinetPayAcceptance({ status: "ACCEPTED", amount: 20000, currency: "xof" }, 20000)).toBe(true);
    expect(verifyCinetPayAcceptance({ status: "ACCEPTED", amount: 20000, currency: "EUR" }, 20000)).toBe(false);
    expect(verifyCinetPayAcceptance({ status: "ACCEPTED", amount: 20000 }, 20000)).toBe(false);
    expect(verifyCinetPayAcceptance({ status: "ACCEPTED", amount: 19999, currency: "XOF" }, 20000)).toBe(false);
    expect(verifyCinetPayAcceptance({ status: "REFUSED", amount: 20000, currency: "XOF" }, 20000)).toBe(false);
  });
});
