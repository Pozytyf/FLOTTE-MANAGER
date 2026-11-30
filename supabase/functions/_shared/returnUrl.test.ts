import { describe, expect, it } from "vitest";
import { isAllowedReturnUrl } from "./returnUrl";

describe("CinetPay return URL allowlist", () => {
  const allowed = ["https://app.example.com", "http://localhost:3000"];

  it("accepts an exact configured HTTPS origin", () => {
    expect(isAllowedReturnUrl("https://app.example.com/billing/success", allowed)).toBe(true);
  });

  it("does not trust arbitrary caller-controlled origins or subdomains", () => {
    expect(isAllowedReturnUrl("https://attacker.example.com/steal", allowed)).toBe(false);
    expect(isAllowedReturnUrl("https://app.example.com.attacker.test/", allowed)).toBe(false);
  });

  it("rejects credentials and insecure non-local origins", () => {
    expect(isAllowedReturnUrl("https://user:pass@app.example.com/", allowed)).toBe(false);
    expect(isAllowedReturnUrl("http://app.example.com/", allowed)).toBe(false);
  });

  it("allows an explicitly configured local development origin", () => {
    expect(isAllowedReturnUrl("http://localhost:3000/return", allowed)).toBe(true);
  });

  it("rejects malformed and oversized URLs", () => {
    expect(isAllowedReturnUrl("not a URL", allowed)).toBe(false);
    expect(isAllowedReturnUrl("https://app.example.com/" + "x".repeat(2050), allowed)).toBe(false);
  });
});
