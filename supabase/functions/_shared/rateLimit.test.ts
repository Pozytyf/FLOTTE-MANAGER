import { describe, expect, it } from "vitest";
import { getClientAddress, hashClientAddress } from "./rateLimit";

describe("demo endpoint rate-limit key", () => {
  it("prefers the address supplied by the edge proxy", () => {
    const headers = new Headers({
      "cf-connecting-ip": "203.0.113.10",
      "x-forwarded-for": "198.51.100.7, 203.0.113.10",
    });
    expect(getClientAddress(headers)).toBe("203.0.113.10");
  });

  it("ignores an untrusted x-real-ip header when no edge IP is supplied", () => {
    const headers = new Headers({ "x-real-ip": "198.51.100.7" });
    expect(getClientAddress(headers)).toBe("unknown");
  });

  it("uses the last forwarded hop", () => {
    const headers = new Headers({ "x-forwarded-for": "198.51.100.7, 203.0.113.10" });
    expect(getClientAddress(headers)).toBe("203.0.113.10");
  });

  it("uses keyed HMAC instead of storing an enumerable address hash", async () => {
    const first = await hashClientAddress("203.0.113.10", "server-secret-a");
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).toBe(await hashClientAddress("203.0.113.10", "server-secret-a"));
    expect(first).not.toBe(await hashClientAddress("203.0.113.10", "server-secret-b"));
    expect(first).not.toContain("203.0.113.10");
  });
});
