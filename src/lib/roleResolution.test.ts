import { describe, expect, it } from "vitest";
import { parseUserRole, resolveUserRole } from "./roleResolution";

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

describe("resolveUserRole", () => {
  it("prefers the platform admin capability without discarding other roles", () => {
    expect(resolveUserRole(["driver", "admin"])).toBe("admin");
  });

  it("uses the highest available tenant scope", () => {
    expect(resolveUserRole(["driver", "fleet_manager", "manager"])).toBe("manager");
    expect(resolveUserRole(["driver", "fleet_manager"])).toBe("fleet_manager");
  });

  it("returns null when no recognized role exists", () => {
    expect(resolveUserRole(["unknown", null])).toBeNull();
  });
});
