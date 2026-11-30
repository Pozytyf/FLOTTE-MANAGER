import { describe, expect, it } from "vitest";
import { isExactCinetPayAmount, isValidCinetPayTransactionId } from "./payments";

describe("CinetPay settlement input validation", () => {
  it("requires the provider amount to exactly match the recorded integer amount", () => {
    expect(isExactCinetPayAmount(10000, 10000)).toBe(true);
    expect(isExactCinetPayAmount("10000", 10000)).toBe(true);
    expect(isExactCinetPayAmount(10000, 10001)).toBe(false);
    expect(isExactCinetPayAmount(10000, 9999)).toBe(false);
    expect(isExactCinetPayAmount(0, 0)).toBe(false);
    expect(isExactCinetPayAmount(10000, "NaN")).toBe(false);
    expect(isExactCinetPayAmount(1.5, 1.5)).toBe(false);
  });

  it("accepts only transaction identifiers issued by the application", () => {
    expect(isValidCinetPayTransactionId("VTC1732972800123")).toBe(true);
    expect(isValidCinetPayTransactionId("VTC123")).toBe(false);
    expect(isValidCinetPayTransactionId("OTHER1732972800123")).toBe(false);
    expect(isValidCinetPayTransactionId("VTC1234567890\n")).toBe(false);
    expect(isValidCinetPayTransactionId(null)).toBe(false);
  });
});
