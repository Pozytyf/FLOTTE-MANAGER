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
