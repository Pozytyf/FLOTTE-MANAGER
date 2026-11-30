export type UserRole = "admin" | "driver";

/** Access is granted only for a known role that is explicitly allowed (fails closed). */
export function isRoleAllowed(role: UserRole | null | undefined, allowed: readonly UserRole[]): boolean {
  return !!role && allowed.includes(role);
}
