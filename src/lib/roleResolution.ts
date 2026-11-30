export type UserRole = "admin" | "driver";

/**
 * Converts an untrusted database value into a known application role.
 * Unknown values and missing role records deliberately resolve to null.
 */
export function parseUserRole(value: unknown): UserRole | null {
  return value === "admin" || value === "driver" ? value : null;
}
