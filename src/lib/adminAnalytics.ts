import {
  computeVehicleOilChangeMetrics,
  daysUntil,
  OIL_CHANGE_KM_THRESHOLD,
  type AlertMaintenance,
} from "@/lib/alerts";
import type { CompanyMemberRecord, CompanyRecord } from "@/contexts/WorkspaceContext";

export type AnalyticsPeriod = "30d" | "90d" | "6m" | "all";

export interface AnalyticsProfile {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  created_at: string;
}

export interface AnalyticsUserRole {
  user_id: string;
  role: "admin" | "driver";
}

export interface AnalyticsSubscription {
  id: string;
  user_id: string;
  plan: string;
  status: string;
  current_period_end: string | null;
}

export interface AnalyticsIncome {
  amount: number;
  date: string;
  user_id: string;
  vehicle_id?: string | null;
  company_id?: string | null;
}

export interface AnalyticsExpense {
  amount: number;
  date: string;
  user_id: string;
  vehicle_id?: string | null;
  company_id?: string | null;
}

export interface AnalyticsVehicle {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
  next_oil_change: number | null;
  insurance_expiry?: string | null;
  technical_inspection_expiry?: string | null;
  user_id: string;
  company_id?: string | null;
}

export interface AnalyticsTracker {
  vehicle_id: string;
  imei: string;
  is_active: boolean;
  last_seen_at: string | null;
}

export interface UserGrowthPoint {
  monthKey: string;
  label: string;
  newUsers: number;
  cumulativeUsers: number;
}

export interface UserMetricsSummary {
  totalUsers: number;
  adminUsers: number;
  companyLeaders: number;
  operationsStaff: number;
  driversCount: number;
  activeSubscriptions: number;
  growthSeries: UserGrowthPoint[];
}

export interface CompanyRevenueBreakdown {
  companyId: string;
  companyName: string;
  planCode: string;
  status: "active" | "suspended" | "solo";
  revenue: number;
  expenses: number;
  net: number;
  marginPercent: number;
  sharePercent: number;
  vehicleCount: number;
  isVirtualSolo: boolean;
}

export interface MonthlyFinancialPoint {
  monthKey: string;
  label: string;
  revenue: number;
  expenses: number;
  net: number;
}

export interface CompanyRevenueSummary {
  totalCumulativeRevenue: number;
  totalCumulativeExpenses: number;
  totalNetProfit: number;
  overallMarginPercent: number;
  activeCompaniesCount: number;
  companyBreakdown: CompanyRevenueBreakdown[];
  monthlyTrend: MonthlyFinancialPoint[];
}

export type FleetHealthStatus = "healthy" | "warning" | "critical";

export type FleetDiagnosticCode =
  | "oil_overdue"
  | "oil_soon"
  | "insurance_expired"
  | "insurance_soon"
  | "inspection_expired"
  | "inspection_soon"
  | "pending_maintenance";

export interface FleetAttentionVehicle {
  vehicleId: string;
  model: string;
  plateNumber: string;
  mileage: number;
  companyName: string;
  status: Exclude<FleetHealthStatus, "healthy">;
  diagnostics: FleetDiagnosticCode[];
  gpsOnline24h: boolean;
  hasTracker: boolean;
}

export interface FleetHealthSummary {
  totalVehicles: number;
  healthyCount: number;
  warningCount: number;
  criticalCount: number;
  healthRatePercent: number;
  oilOverdueCount: number;
  oilSoonCount: number;
  insuranceExpiredCount: number;
  insuranceSoonCount: number;
  inspectionExpiredCount: number;
  inspectionSoonCount: number;
  pendingMaintenanceCount: number;
  gpsConnectedCount: number;
  gpsOnline24hCount: number;
  attentionVehicles: FleetAttentionVehicle[];
}

const MONTH_SHORT_FR = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

const MONTH_SHORT_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatMonthLabel(year: number, monthIndex: number, lang: "fr" | "en"): string {
  const names = lang === "en" ? MONTH_SHORT_EN : MONTH_SHORT_FR;
  const shortYear = String(year).slice(-2);
  return `${names[monthIndex] ?? ""} ${shortYear}`;
}

function getPeriodCutoffDate(period: AnalyticsPeriod, now: Date): Date | null {
  if (period === "all") return null;
  const cutoff = new Date(now);
  if (period === "30d") {
    cutoff.setDate(cutoff.getDate() - 30);
  } else if (period === "90d") {
    cutoff.setDate(cutoff.getDate() - 90);
  } else {
    cutoff.setMonth(cutoff.getMonth() - 6);
  }
  return cutoff;
}

function buildRecentMonthBuckets(count: number, now: Date, lang: "fr" | "en") {
  const buckets: { monthKey: string; label: string }[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth();
    const monthKey = `${y}-${String(m + 1).padStart(2, "0")}`;
    buckets.push({
      monthKey,
      label: formatMonthLabel(y, m, lang),
    });
  }
  return buckets;
}

function buildUserPrimaryCompanyMap(
  companies: CompanyRecord[],
  members: CompanyMemberRecord[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const company of companies) {
    if (company.owner_user_id && !map.has(company.owner_user_id)) {
      map.set(company.owner_user_id, company.id);
    }
  }
  for (const member of members) {
    if (member.status === "active" && !map.has(member.user_id)) {
      map.set(member.user_id, member.company_id);
    }
  }
  return map;
}

export function computeUserMetrics(
  profiles: AnalyticsProfile[],
  userRoles: AnalyticsUserRole[],
  members: CompanyMemberRecord[],
  companies: CompanyRecord[],
  subscriptions: AnalyticsSubscription[],
  driversCount: number,
  now: Date = new Date(),
  lang: "fr" | "en" = "fr"
): UserMetricsSummary {
  const adminUsers = userRoles.filter((r) => r.role === "admin").length;

  const leaderSet = new Set<string>();
  for (const c of companies) {
    if (c.owner_user_id) leaderSet.add(c.owner_user_id);
  }
  const staffSet = new Set<string>();
  for (const m of members) {
    if (m.status !== "active") continue;
    if (m.role === "company" || m.role === "owner") {
      leaderSet.add(m.user_id);
    } else if (m.role === "manager" || m.role === "supervisor" || m.role === "accountant") {
      staffSet.add(m.user_id);
    }
  }

  const activeSubscriptions = subscriptions.filter((s) => s.status === "active").length;

  const buckets = buildRecentMonthBuckets(6, now, lang);
  const firstBucketKey = buckets[0]?.monthKey ?? "";
  let runningCumulative = 0;

  const countsByMonth = new Map<string, number>();
  for (const p of profiles) {
    const key = (p.created_at || "").slice(0, 7);
    if (!key) continue;
    if (key < firstBucketKey) {
      runningCumulative += 1;
    } else {
      countsByMonth.set(key, (countsByMonth.get(key) ?? 0) + 1);
    }
  }

  const growthSeries: UserGrowthPoint[] = buckets.map((b) => {
    const added = countsByMonth.get(b.monthKey) ?? 0;
    runningCumulative += added;
    return {
      monthKey: b.monthKey,
      label: b.label,
      newUsers: added,
      cumulativeUsers: runningCumulative,
    };
  });

  return {
    totalUsers: profiles.length,
    adminUsers,
    companyLeaders: leaderSet.size,
    operationsStaff: staffSet.size,
    driversCount,
    activeSubscriptions,
    growthSeries,
  };
}

export function computeCompanyRevenueMetrics(
  companies: CompanyRecord[],
  members: CompanyMemberRecord[],
  vehicles: AnalyticsVehicle[],
  incomes: AnalyticsIncome[],
  expenses: AnalyticsExpense[],
  period: AnalyticsPeriod = "all",
  now: Date = new Date(),
  lang: "fr" | "en" = "fr",
  soloLabel = "Espaces individuels (Solo)"
): CompanyRevenueSummary {
  const cutoff = getPeriodCutoffDate(period, now);
  const cutoffIso = cutoff ? cutoff.toISOString().slice(0, 10) : null;

  const userToCompany = buildUserPrimaryCompanyMap(companies, members);
  const companyMap = new Map<string, CompanyRecord>(companies.map((c) => [c.id, c]));

  const vehicleToCompany = new Map<string, string>();
  const vehicleCountByCompany = new Map<string, number>();
  for (const v of vehicles) {
    const resolvedCompanyId =
      (v.company_id && companyMap.has(v.company_id) ? v.company_id : null) ??
      userToCompany.get(v.user_id) ??
      "__solo__";
    vehicleToCompany.set(v.id, resolvedCompanyId);
    vehicleCountByCompany.set(
      resolvedCompanyId,
      (vehicleCountByCompany.get(resolvedCompanyId) ?? 0) + 1
    );
  }

  const resolveBucketId = (row: {
    company_id?: string | null;
    vehicle_id?: string | null;
    user_id: string;
  }): string => {
    if (row.company_id && companyMap.has(row.company_id)) return row.company_id;
    if (row.vehicle_id && vehicleToCompany.has(row.vehicle_id)) {
      return vehicleToCompany.get(row.vehicle_id) as string;
    }
    return userToCompany.get(row.user_id) ?? "__solo__";
  };

  const revenueByBucket = new Map<string, number>();
  const expenseByBucket = new Map<string, number>();

  for (const c of companies) {
    revenueByBucket.set(c.id, 0);
    expenseByBucket.set(c.id, 0);
  }

  let totalCumulativeRevenue = 0;
  let totalCumulativeExpenses = 0;

  const monthBuckets = buildRecentMonthBuckets(6, now, lang);
  const monthlyMap = new Map<string, { revenue: number; expenses: number }>(
    monthBuckets.map((b) => [b.monthKey, { revenue: 0, expenses: 0 }])
  );

  for (const inc of incomes) {
    const amt = Number(inc.amount || 0);
    if (!Number.isFinite(amt)) continue;
    const dateKey = (inc.date || "").slice(0, 10);
    const monthKey = (inc.date || "").slice(0, 7);
    const monthEntry = monthlyMap.get(monthKey);
    if (monthEntry) {
      monthEntry.revenue += amt;
    }

    if (cutoffIso && dateKey && dateKey < cutoffIso) continue;
    totalCumulativeRevenue += amt;
    const bucket = resolveBucketId(inc);
    revenueByBucket.set(bucket, (revenueByBucket.get(bucket) ?? 0) + amt);
  }

  for (const exp of expenses) {
    const amt = Number(exp.amount || 0);
    if (!Number.isFinite(amt)) continue;
    const dateKey = (exp.date || "").slice(0, 10);
    const monthKey = (exp.date || "").slice(0, 7);
    const monthEntry = monthlyMap.get(monthKey);
    if (monthEntry) {
      monthEntry.expenses += amt;
    }

    if (cutoffIso && dateKey && dateKey < cutoffIso) continue;
    totalCumulativeExpenses += amt;
    const bucket = resolveBucketId(exp);
    expenseByBucket.set(bucket, (expenseByBucket.get(bucket) ?? 0) + amt);
  }

  const totalNetProfit = totalCumulativeRevenue - totalCumulativeExpenses;
  const overallMarginPercent =
    totalCumulativeRevenue > 0
      ? Math.round((totalNetProfit / totalCumulativeRevenue) * 100)
      : 0;

  const breakdown: CompanyRevenueBreakdown[] = companies.map((c) => {
    const rev = revenueByBucket.get(c.id) ?? 0;
    const exp = expenseByBucket.get(c.id) ?? 0;
    const net = rev - exp;
    return {
      companyId: c.id,
      companyName: c.name,
      planCode: c.plan_code,
      status: c.status,
      revenue: rev,
      expenses: exp,
      net,
      marginPercent: rev > 0 ? Math.round((net / rev) * 100) : 0,
      sharePercent:
        totalCumulativeRevenue > 0 ? Math.round((rev / totalCumulativeRevenue) * 100) : 0,
      vehicleCount: vehicleCountByCompany.get(c.id) ?? 0,
      isVirtualSolo: false,
    };
  });

  const soloRev = revenueByBucket.get("__solo__") ?? 0;
  const soloExp = expenseByBucket.get("__solo__") ?? 0;
  const soloVehicles = vehicleCountByCompany.get("__solo__") ?? 0;
  if (soloRev > 0 || soloExp > 0 || soloVehicles > 0) {
    const soloNet = soloRev - soloExp;
    breakdown.push({
      companyId: "__solo__",
      companyName: soloLabel,
      planCode: "solo",
      status: "solo",
      revenue: soloRev,
      expenses: soloExp,
      net: soloNet,
      marginPercent: soloRev > 0 ? Math.round((soloNet / soloRev) * 100) : 0,
      sharePercent:
        totalCumulativeRevenue > 0
          ? Math.round((soloRev / totalCumulativeRevenue) * 100)
          : 0,
      vehicleCount: soloVehicles,
      isVirtualSolo: true,
    });
  }

  breakdown.sort((a, b) => b.revenue - a.revenue || b.net - a.net);

  const monthlyTrend: MonthlyFinancialPoint[] = monthBuckets.map((b) => {
    const stats = monthlyMap.get(b.monthKey) ?? { revenue: 0, expenses: 0 };
    return {
      monthKey: b.monthKey,
      label: b.label,
      revenue: stats.revenue,
      expenses: stats.expenses,
      net: stats.revenue - stats.expenses,
    };
  });

  return {
    totalCumulativeRevenue,
    totalCumulativeExpenses,
    totalNetProfit,
    overallMarginPercent,
    activeCompaniesCount: companies.filter((c) => c.status === "active").length,
    companyBreakdown: breakdown,
    monthlyTrend,
  };
}

export function computeFleetHealthMetrics(
  vehicles: AnalyticsVehicle[],
  maintenances: AlertMaintenance[],
  trackers: AnalyticsTracker[],
  companies: CompanyRecord[],
  members: CompanyMemberRecord[],
  now: Date = new Date(),
  soloLabel = "Solo"
): FleetHealthSummary {
  const userToCompany = buildUserPrimaryCompanyMap(companies, members);
  const companyMap = new Map<string, CompanyRecord>(companies.map((c) => [c.id, c]));
  const trackerByVehicle = new Map<string, AnalyticsTracker>(
    trackers.map((t) => [t.vehicle_id, t])
  );

  const pendingVehicleIds = new Set<string>();
  let pendingMaintenanceCount = 0;
  for (const m of maintenances) {
    if (m.status === "pending" || m.status === "scheduled") {
      pendingMaintenanceCount += 1;
      if (m.vehicle_id) pendingVehicleIds.add(m.vehicle_id);
    }
  }

  const dayAlertThreshold = 30;
  const nowMs = now.getTime();
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;

  let healthyCount = 0;
  let warningCount = 0;
  let criticalCount = 0;
  let oilOverdueCount = 0;
  let oilSoonCount = 0;
  let insuranceExpiredCount = 0;
  let insuranceSoonCount = 0;
  let inspectionExpiredCount = 0;
  let inspectionSoonCount = 0;
  let gpsConnectedCount = 0;
  let gpsOnline24hCount = 0;

  const attentionVehicles: FleetAttentionVehicle[] = [];

  for (const v of vehicles) {
    const diagnostics: FleetDiagnosticCode[] = [];
    let hasCritical = false;
    let hasWarning = false;

    const oil = computeVehicleOilChangeMetrics(v, maintenances);
    if (oil.kmRemaining !== null) {
      if (oil.kmRemaining <= 0) {
        oilOverdueCount += 1;
        hasCritical = true;
        diagnostics.push("oil_overdue");
      } else if (oil.kmRemaining <= OIL_CHANGE_KM_THRESHOLD) {
        oilSoonCount += 1;
        hasWarning = true;
        diagnostics.push("oil_soon");
      }
    }

    if (v.insurance_expiry) {
      const days = daysUntil(v.insurance_expiry, now);
      if (days <= 0) {
        insuranceExpiredCount += 1;
        hasCritical = true;
        diagnostics.push("insurance_expired");
      } else if (days <= dayAlertThreshold) {
        insuranceSoonCount += 1;
        hasWarning = true;
        diagnostics.push("insurance_soon");
      }
    }

    if (v.technical_inspection_expiry) {
      const days = daysUntil(v.technical_inspection_expiry, now);
      if (days <= 0) {
        inspectionExpiredCount += 1;
        hasCritical = true;
        diagnostics.push("inspection_expired");
      } else if (days <= dayAlertThreshold) {
        inspectionSoonCount += 1;
        hasWarning = true;
        diagnostics.push("inspection_soon");
      }
    }

    if (pendingVehicleIds.has(v.id)) {
      hasWarning = true;
      diagnostics.push("pending_maintenance");
    }

    const tracker = trackerByVehicle.get(v.id);
    const hasTracker = Boolean(tracker && tracker.is_active);
    if (hasTracker) gpsConnectedCount += 1;

    const gpsOnline24h = Boolean(
      hasTracker &&
        tracker?.last_seen_at &&
        nowMs - new Date(tracker.last_seen_at).getTime() <= twentyFourHoursMs
    );
    if (gpsOnline24h) gpsOnline24hCount += 1;

    if (hasCritical) {
      criticalCount += 1;
    } else if (hasWarning) {
      warningCount += 1;
    } else {
      healthyCount += 1;
    }

    if (hasCritical || hasWarning) {
      const compId =
        (v.company_id && companyMap.has(v.company_id) ? v.company_id : null) ??
        userToCompany.get(v.user_id);
      const companyName = compId ? companyMap.get(compId)?.name ?? soloLabel : soloLabel;

      attentionVehicles.push({
        vehicleId: v.id,
        model: v.model,
        plateNumber: v.plate_number,
        mileage: v.mileage,
        companyName,
        status: hasCritical ? "critical" : "warning",
        diagnostics,
        gpsOnline24h,
        hasTracker,
      });
    }
  }

  attentionVehicles.sort((a, b) => {
    if (a.status !== b.status) return a.status === "critical" ? -1 : 1;
    return b.diagnostics.length - a.diagnostics.length;
  });

  const totalVehicles = vehicles.length;
  const healthRatePercent =
    totalVehicles > 0 ? Math.round((healthyCount / totalVehicles) * 100) : 100;

  return {
    totalVehicles,
    healthyCount,
    warningCount,
    criticalCount,
    healthRatePercent,
    oilOverdueCount,
    oilSoonCount,
    insuranceExpiredCount,
    insuranceSoonCount,
    inspectionExpiredCount,
    inspectionSoonCount,
    pendingMaintenanceCount,
    gpsConnectedCount,
    gpsOnline24hCount,
    attentionVehicles,
  };
}
