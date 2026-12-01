import { describe, expect, it } from "vitest";
import {
  ALL_APP_ROLES,
  canAccessPath,
  canManageRole,
  hasPermission,
  isRoleAtLeast,
  normalizeAppRole,
  type AppRole,
} from "./rbac";

const ALL_PROTECTED_ROUTES = [
  "/",
  "/incomes",
  "/expenses",
  "/vehicle",
  "/vehicle-stats",
  "/vehicle/veh-123/stats",
  "/gps",
  "/vehicle/veh-123/gps",
  "/drivers",
  "/maintenance",
  "/shifts",
  "/inspections",
  "/documents",
  "/invoices",
  "/profitability",
  "/driver-dashboard",
  "/my-stats",
  "/companies",
  "/plans",
  "/settings",
  "/admin",
] as const;

const EXPECTED_MATRIX: Record<AppRole, readonly string[]> = {
  admin: ALL_PROTECTED_ROUTES,
  company: ALL_PROTECTED_ROUTES.filter((r) => r !== "/admin"),
  owner: ALL_PROTECTED_ROUTES.filter((r) => r !== "/admin"),
  manager: ALL_PROTECTED_ROUTES.filter((r) => r !== "/admin"),
  supervisor: [
    "/",
    "/vehicle",
    "/gps",
    "/vehicle/veh-123/gps",
    "/drivers",
    "/maintenance",
    "/shifts",
    "/inspections",
    "/documents",
    "/driver-dashboard",
    "/my-stats",
    "/companies",
    "/plans",
    "/settings",
  ],
  accountant: [
    "/",
    "/incomes",
    "/expenses",
    "/vehicle",
    "/vehicle-stats",
    "/vehicle/veh-123/stats",
    "/drivers",
    "/documents",
    "/invoices",
    "/profitability",
    "/companies",
    "/plans",
    "/settings",
  ],
  driver: [
    "/",
    "/vehicle",
    "/gps",
    "/vehicle/veh-123/gps",
    "/shifts",
    "/inspections",
    "/documents",
    "/driver-dashboard",
    "/my-stats",
    "/companies",
    "/plans",
    "/settings",
  ],
};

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
    expect(isRoleAtLeast("owner", "manager")).toBe(true);
  });

  it("validates the complete role x route matrix for all 7 roles", () => {
    for (const role of ALL_APP_ROLES) {
      const allowedSet = new Set(EXPECTED_MATRIX[role]);
      for (const route of ALL_PROTECTED_ROUTES) {
        expect(canAccessPath(role, route, false), `${role} -> ${route}`).toBe(
          allowedSet.has(route)
        );
      }
    }
  });

  it("grants solo users all operational routes except /admin and unlisted paths", () => {
    for (const route of ALL_PROTECTED_ROUTES) {
      expect(canAccessPath("driver", route, true), `solo -> ${route}`).toBe(route !== "/admin");
    }
  });

  it("denies unlisted paths and null roles by default", () => {
    for (const role of ALL_APP_ROLES) {
      expect(canAccessPath(role, "/unknown-page", false)).toBe(false);
      expect(canAccessPath(role, "/unknown-page", true)).toBe(false);
    }
    expect(canAccessPath(null, "/", false)).toBe(false);
    expect(canAccessPath(undefined, "/companies", true)).toBe(false);
    expect(canAccessPath("driver", "/GPS/?tab=live#top", false)).toBe(true);
    expect(canAccessPath("accountant", "/gps/", false)).toBe(false);
  });
});
