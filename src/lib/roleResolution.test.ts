import { describe, expect, it } from "vitest";
import { parseUserRole } from "./roleResolution";

describe("parseUserRole", () => {
  it.each([
    ["admin", "admin"],
    ["manager", "manager"],
    ["fleet_manager", "fleet_manager"],
    ["driver", "driver"],
  ] as const)("accepts the %s role", (input, expected) => {
    expect(parseUserRole(input)).toBe(expected);
  });

  it.each([null, undefined, "", "superadmin", "Manager", "owner", 1, {}])(
    "rejects unknown role values (%s)",
    (input) => {
      expect(parseUserRole(input)).toBeNull();
    },
  );
});
