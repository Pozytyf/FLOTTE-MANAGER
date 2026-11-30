import { describe, expect, it } from "vitest";
import { parseUserRole } from "./roleResolution";

describe("parseUserRole", () => {
  it("accepts only the roles supported by the application", () => {
    expect(parseUserRole("admin")).toBe("admin");
    expect(parseUserRole("driver")).toBe("driver");
  });

  it("fails closed for missing, malformed, or unexpected database values", () => {
    expect(parseUserRole(null)).toBeNull();
    expect(parseUserRole(undefined)).toBeNull();
    expect(parseUserRole("owner")).toBeNull();
    expect(parseUserRole("ADMIN")).toBeNull();
    expect(parseUserRole({ role: "admin" })).toBeNull();
  });
});
