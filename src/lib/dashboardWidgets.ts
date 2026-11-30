export type DashboardVariant = "admin" | "driver";

export type AdminWidgetId =
  | "alerts"
  | "kpis"
  | "period_summary"
  | "charts_comparison"
  | "monthly_revenue"
  | "daily_report";

export type DriverWidgetId =
  | "kpis"
  | "metrics"
  | "revenue_chart"
  | "profit_chart"
  | "recent_shifts";

export type AdminKpiId = "today" | "week" | "month" | "profit";
export type DriverKpiId = "today" | "week" | "month" | "shifts" | "km" | "fuel" | "net_month";

export interface DashboardWidgetConfig {
  id: string;
  labelKey: string;
}

export interface DashboardLayout {
  order: string[];
  hiddenSections: string[];
  hiddenKpis: string[];
}

export const ADMIN_WIDGETS: DashboardWidgetConfig[] = [
  { id: "alerts", labelKey: "dashboard.widgets.alerts" },
  { id: "kpis", labelKey: "dashboard.widgets.kpis" },
  { id: "period_summary", labelKey: "dashboard.widgets.period_summary" },
  { id: "charts_comparison", labelKey: "dashboard.widgets.charts_comparison" },
  { id: "monthly_revenue", labelKey: "dashboard.widgets.monthly_revenue" },
  { id: "daily_report", labelKey: "dashboard.widgets.daily_report" },
];

export const DRIVER_WIDGETS: DashboardWidgetConfig[] = [
  { id: "kpis", labelKey: "dashboard.widgets.kpis" },
  { id: "metrics", labelKey: "dashboard.widgets.metrics" },
  { id: "revenue_chart", labelKey: "dashboard.widgets.revenue_chart" },
  { id: "profit_chart", labelKey: "dashboard.widgets.profit_chart" },
  { id: "recent_shifts", labelKey: "dashboard.widgets.recent_shifts" },
];

export const ADMIN_KPI_ITEMS: DashboardWidgetConfig[] = [
  { id: "today", labelKey: "dashboard.widgets.kpi_today" },
  { id: "week", labelKey: "dashboard.widgets.kpi_week" },
  { id: "month", labelKey: "dashboard.widgets.kpi_month" },
  { id: "profit", labelKey: "dashboard.widgets.kpi_profit" },
];

export const DRIVER_KPI_ITEMS: DashboardWidgetConfig[] = [
  { id: "today", labelKey: "dashboard.widgets.kpi_today" },
  { id: "week", labelKey: "dashboard.widgets.kpi_week" },
  { id: "month", labelKey: "dashboard.widgets.kpi_month" },
  { id: "shifts", labelKey: "dashboard.widgets.kpi_shifts" },
  { id: "km", labelKey: "dashboard.widgets.kpi_km" },
  { id: "fuel", labelKey: "dashboard.widgets.kpi_fuel" },
  { id: "net_month", labelKey: "dashboard.widgets.kpi_net_month" },
];

export function getWidgetCatalog(variant: DashboardVariant): DashboardWidgetConfig[] {
  return variant === "driver" ? DRIVER_WIDGETS : ADMIN_WIDGETS;
}

export function getKpiCatalog(variant: DashboardVariant): DashboardWidgetConfig[] {
  return variant === "driver" ? DRIVER_KPI_ITEMS : ADMIN_KPI_ITEMS;
}

export function getDefaultLayout(variant: DashboardVariant): DashboardLayout {
  return {
    order: getWidgetCatalog(variant).map((w) => w.id),
    hiddenSections: [],
    hiddenKpis: [],
  };
}

export function normalizeLayout(
  variant: DashboardVariant,
  raw: Partial<DashboardLayout> | null | undefined,
): DashboardLayout {
  const defaults = getDefaultLayout(variant);
  const validIds = new Set(defaults.order);
  const validKpis = new Set(getKpiCatalog(variant).map((k) => k.id));

  const seen = new Set<string>();
  const normalizedOrder: string[] = [];

  if (Array.isArray(raw?.order)) {
    for (const id of raw.order) {
      if (typeof id === "string" && validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        normalizedOrder.push(id);
      }
    }
  }
  for (const id of defaults.order) {
    if (!seen.has(id)) {
      seen.add(id);
      normalizedOrder.push(id);
    }
  }

  const hiddenSections = Array.isArray(raw?.hiddenSections)
    ? Array.from(new Set(raw.hiddenSections.filter((id): id is string => typeof id === "string" && validIds.has(id))))
    : [];

  const hiddenKpis = Array.isArray(raw?.hiddenKpis)
    ? Array.from(new Set(raw.hiddenKpis.filter((id): id is string => typeof id === "string" && validKpis.has(id))))
    : [];

  return {
    order: normalizedOrder,
    hiddenSections,
    hiddenKpis,
  };
}

export function moveWidgetInOrder(
  order: string[],
  id: string,
  direction: "up" | "down",
): string[] {
  const index = order.indexOf(id);
  if (index === -1) return order;
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= order.length) return order;
  return reorderWidgetsInOrder(order, index, target);
}

export function reorderWidgetsInOrder(
  order: string[],
  fromIndex: number,
  toIndex: number,
): string[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= order.length ||
    toIndex >= order.length ||
    fromIndex === toIndex
  ) {
    return order;
  }
  const next = [...order];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function toggleSectionInLayout(
  layout: DashboardLayout,
  sectionId: string,
): DashboardLayout {
  const hidden = new Set(layout.hiddenSections);
  if (hidden.has(sectionId)) {
    hidden.delete(sectionId);
  } else {
    hidden.add(sectionId);
  }
  return { ...layout, hiddenSections: Array.from(hidden) };
}

export function toggleKpiInLayout(
  layout: DashboardLayout,
  kpiId: string,
): DashboardLayout {
  const hidden = new Set(layout.hiddenKpis);
  if (hidden.has(kpiId)) {
    hidden.delete(kpiId);
  } else {
    hidden.add(kpiId);
  }
  return { ...layout, hiddenKpis: Array.from(hidden) };
}

function getStorageKey(variant: DashboardVariant, userId: string | undefined): string {
  return `vtc_dashboard_widgets_v1_${variant}_${userId || "anon"}`;
}

export function loadDashboardLayout(
  variant: DashboardVariant,
  userId: string | undefined,
): DashboardLayout {
  if (typeof window === "undefined") {
    return getDefaultLayout(variant);
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(variant, userId));
    if (!raw) return getDefaultLayout(variant);
    return normalizeLayout(variant, JSON.parse(raw) as Partial<DashboardLayout>);
  } catch {
    return getDefaultLayout(variant);
  }
}

export function saveDashboardLayout(
  variant: DashboardVariant,
  userId: string | undefined,
  layout: DashboardLayout,
): DashboardLayout {
  const normalized = normalizeLayout(variant, layout);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(getStorageKey(variant, userId), JSON.stringify(normalized));
    } catch {
      // Ignore storage quota / private mode failures
    }
  }
  return normalized;
}

export function resetDashboardLayout(
  variant: DashboardVariant,
  userId: string | undefined,
): DashboardLayout {
  const defaults = getDefaultLayout(variant);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(getStorageKey(variant, userId));
    } catch {
      // Ignore
    }
  }
  return defaults;
}
