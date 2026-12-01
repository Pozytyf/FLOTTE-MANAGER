export type UserRole = "admin" | "manager" | "fleet_manager" | "driver";

/**
 * Converts an untrusted database value into a known application role.
 * Unknown values and missing role records deliberately resolve to null.
 */
export function parseUserRole(value: unknown): UserRole | null {
  return value === "admin" ||
    value === "manager" ||
    value === "fleet_manager" ||
    value === "driver"
    ? value
    : null;
}

/**
 * Resolves the effective UI role when a user has several capabilities.
 * Higher-scope roles win; the database retains every assigned role.
 */
export function resolveUserRole(values: readonly unknown[] | null | undefined): UserRole | null {
  const roles = new Set((values ?? []).map(parseUserRole).filter((role): role is UserRole => role !== null));
  return (["admin", "manager", "fleet_manager", "driver"] as const).find((role) => roles.has(role)) ?? null;
}
