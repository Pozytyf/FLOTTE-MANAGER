import { beforeEach, describe, expect, it } from "vitest";
import {
  getDefaultLayout,
  loadDashboardLayout,
  moveWidgetInOrder,
  normalizeLayout,
  reorderWidgetsInOrder,
  resetDashboardLayout,
  saveDashboardLayout,
  toggleKpiInLayout,
  toggleSectionInLayout,
} from "./dashboardWidgets";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("dashboardWidgets", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: createMemoryStorage() },
      writable: true,
      configurable: true,
    });
  });

  it("normalizes order, discards unknown IDs, and appends missing default widgets", () => {
    const normalized = normalizeLayout("admin", {
      order: ["daily_report", "unknown_widget", "kpis", "kpis"],
      hiddenSections: ["alerts", "fake_section"],
      hiddenKpis: ["week", "invalid_kpi"],
    });

    expect(normalized.order[0]).toBe("daily_report");
    expect(normalized.order[1]).toBe("kpis");
    expect(normalized.order).toHaveLength(getDefaultLayout("admin").order.length);
    expect(normalized.order).not.toContain("unknown_widget");
    expect(normalized.hiddenSections).toEqual(["alerts"]);
    expect(normalized.hiddenKpis).toEqual(["week"]);
  });

  it("moves and reorders widgets cleanly", () => {
    const base = ["a", "b", "c", "d"];
    expect(moveWidgetInOrder(base, "c", "up")).toEqual(["a", "c", "b", "d"]);
    expect(moveWidgetInOrder(base, "a", "up")).toEqual(base);
    expect(moveWidgetInOrder(base, "d", "down")).toEqual(base);
    expect(reorderWidgetsInOrder(base, 0, 2)).toEqual(["b", "c", "a", "d"]);
  });

  it("toggles sections and KPIs and persists per user & variant", () => {
    let layout = getDefaultLayout("driver");
    layout = toggleSectionInLayout(layout, "profit_chart");
    layout = toggleKpiInLayout(layout, "fuel");
    layout = { ...layout, order: moveWidgetInOrder(layout.order, "recent_shifts", "up") };

    saveDashboardLayout("driver", "user-42", layout);

    const loaded = loadDashboardLayout("driver", "user-42");
    expect(loaded.hiddenSections).toEqual(["profit_chart"]);
    expect(loaded.hiddenKpis).toEqual(["fuel"]);
    expect(loaded.order[loaded.order.length - 2]).toBe("recent_shifts");

    // Another user retains default layout
    const otherUser = loadDashboardLayout("driver", "user-99");
    expect(otherUser).toEqual(getDefaultLayout("driver"));

    const reset = resetDashboardLayout("driver", "user-42");
    expect(reset).toEqual(getDefaultLayout("driver"));
    expect(loadDashboardLayout("driver", "user-42")).toEqual(getDefaultLayout("driver"));
  });
});
