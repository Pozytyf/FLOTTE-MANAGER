import { describe, expect, it } from "vitest";
import { visibleScopedCacheState } from "./scopedCache";

describe("visibleScopedCacheState", () => {
  it("hides the previous user's data immediately when the cache key changes", () => {
    const previous = { key: "user-a_vehicles", data: [{ id: "private-a" }], loading: false };
    expect(visibleScopedCacheState(previous, "user-b_vehicles")).toEqual({
      key: "user-b_vehicles",
      data: null,
      loading: true,
    });
  });

  it("keeps data when it belongs to the active cache key", () => {
    const current = { key: "user-a_vehicles", data: [{ id: "vehicle-a" }], loading: false };
    expect(visibleScopedCacheState(current, "user-a_vehicles")).toBe(current);
  });
});
