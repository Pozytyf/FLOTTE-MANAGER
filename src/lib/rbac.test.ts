import { describe, expect, it } from "vitest";
import {
  canAccessPath,
  canManageRole,
  hasPermission,
  isRoleAtLeast,
  normalizeAppRole,
} from "./rbac";

describe("rbac", () => {
  it("normalizes known and unknown roles safely", () => {
    expect(normalizeAppRole("COMPANY")).toBe("company");
    expect(normalizeAppRole("owner")).toBe("owner");
    expect(normalizeAppRole("unknown", "driver")).toBe("driver");
  });

  it("enforces role permissions accurately across levels", () => {
    expect(hasPermission("admin", "admin.global")).toBe(true);
    expect(hasPermission("company", "admin.global")).toBe(false);
    expect(hasPermission("company", "company.billing")).toBe(true);
    expect(hasPermission("owner", "fleet.manage")).toBe(true);
    expect(hasPermission("manager", "company.billing")).toBe(false);
    expect(hasPermission("manager", "drivers.manage")).toBe(true);
    expect(hasPermission("accountant", "profitability.view")).toBe(true);
    expect(hasPermission("accountant", "gps.manage")).toBe(false);
    expect(hasPermission("supervisor", "gps.manage")).toBe(true);
    expect(hasPermission("driver", "finance.manage")).toBe(false);
    expect(hasPermission("driver", "shifts.manage")).toBe(true);
  });

  it("enforces delegation rules in canManageRole", () => {
    expect(canManageRole("admin", "admin")).toBe(true);
    expect(canManageRole("company", "admin")).toBe(false);
    expect(canManageRole("company", "owner")).toBe(true);
    expect(canManageRole("manager", "driver")).toBe(true);
    expect(canManageRole("manager", "owner")).toBe(false);
    expect(canManageRole("driver", "driver")).toBe(false);
  });

  it("gates /admin strictly to admin and preserves solo fallback", () => {
    expect(canAccessPath("admin", "/admin")).toBe(true);
    expect(canAccessPath("company", "/admin")).toBe(false);
    expect(canAccessPath("driver", "/profitability", false)).toBe(false);
    expect(canAccessPath("driver", "/profitability", true)).toBe(true);
    expect(isRoleAtLeast("owner", "manager")).toBe(true);
  });
});
