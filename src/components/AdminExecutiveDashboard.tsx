import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Car,
  CheckCircle2,
  Radio,
  ShieldAlert,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { CompanyMemberRecord, CompanyRecord } from "@/contexts/WorkspaceContext";
import type { AlertMaintenance } from "@/lib/alerts";
import {
  computeCompanyRevenueMetrics,
  computeFleetHealthMetrics,
  computeUserMetrics,
  type AnalyticsExpense,
  type AnalyticsIncome,
  type AnalyticsPeriod,
  type AnalyticsProfile,
  type AnalyticsSubscription,
  type AnalyticsTracker,
  type AnalyticsUserRole,
  type AnalyticsVehicle,
} from "@/lib/adminAnalytics";
import { normalizeLanguage } from "@/lib/i18n";

interface AdminExecutiveDashboardProps {
  profiles: AnalyticsProfile[];
  userRoles: AnalyticsUserRole[];
  companies: CompanyRecord[];
  members: CompanyMemberRecord[];
  subscriptions: AnalyticsSubscription[];
  vehicles: AnalyticsVehicle[];
  maintenances: AlertMaintenance[];
  trackers: AnalyticsTracker[];
  incomes: AnalyticsIncome[];
  expenses: AnalyticsExpense[];
  driversCount: number;
  paidBillingTotal: number;
  transactionsCount: number;
  currency: string;
  realtimeStatus: "connected" | "connecting" | "offline";
  lastUpdatedAt: Date | null;
  onSwitchCompany: (companyId: string) => void;
  onNavigate: (path: string) => void;
}

const PERIOD_OPTIONS: readonly AnalyticsPeriod[] = ["30d", "90d", "6m", "all"];

export const AdminExecutiveDashboard = ({
  profiles,
  userRoles,
  companies,
  members,
  subscriptions,
  vehicles,
  maintenances,
  trackers,
  incomes,
  expenses,
  driversCount,
  paidBillingTotal,
  transactionsCount,
  currency,
  realtimeStatus,
  lastUpdatedAt,
  onSwitchCompany,
  onNavigate,
}: AdminExecutiveDashboardProps) => {
  const { t, i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.language);
  const [period, setPeriod] = useState<AnalyticsPeriod>("all");

  const userMetrics = useMemo(
    () =>
      computeUserMetrics(
        profiles,
        userRoles,
        members,
        companies,
        subscriptions,
        driversCount,
        new Date(),
        lang
      ),
    [profiles, userRoles, members, companies, subscriptions, driversCount, lang]
  );

  const revenueMetrics = useMemo(
    () =>
      computeCompanyRevenueMetrics(
        companies,
        members,
        vehicles,
        incomes,
        expenses,
        period,
        new Date(),
        lang,
        t("admin.exec.soloBucket")
      ),
    [companies, members, vehicles, incomes, expenses, period, lang, t]
  );

  const fleetHealth = useMemo(
    () =>
      computeFleetHealthMetrics(
        vehicles,
        maintenances,
        trackers,
        companies,
        members,
        new Date(),
        t("companies.soloMode")
      ),
    [vehicles, maintenances, trackers, companies, members, t]
  );

  const formatMoney = (amount: number) =>
    `${new Intl.NumberFormat(lang === "en" ? "en-US" : "fr-FR").format(Math.round(amount))} ${currency}`;

  const topCompaniesChart = useMemo(
    () =>
      revenueMetrics.companyBreakdown.slice(0, 6).map((c) => ({
        name: c.companyName.length > 18 ? `${c.companyName.slice(0, 16)}…` : c.companyName,
        revenue: Math.round(c.revenue),
        net: Math.round(c.net),
      })),
    [revenueMetrics.companyBreakdown]
  );

  const fleetBreakdownBars = useMemo(
    () => [
      {
        label: t("admin.exec.healthHealthy"),
        count: fleetHealth.healthyCount,
        color: "#16A34A",
      },
      {
        label: t("admin.exec.healthWarning"),
        count: fleetHealth.warningCount,
        color: "#D97706",
      },
      {
        label: t("admin.exec.healthCritical"),
        count: fleetHealth.criticalCount,
        color: "#DC2626",
      },
    ],
    [fleetHealth.healthyCount, fleetHealth.warningCount, fleetHealth.criticalCount, t]
  );

  const healthyPct =
    fleetHealth.totalVehicles > 0
      ? Math.round((fleetHealth.healthyCount / fleetHealth.totalVehicles) * 100)
      : 0;
  const warningPct =
    fleetHealth.totalVehicles > 0
      ? Math.round((fleetHealth.warningCount / fleetHealth.totalVehicles) * 100)
      : 0;
  const criticalPct =
    fleetHealth.totalVehicles > 0
      ? Math.max(0, 100 - healthyPct - warningPct)
      : 0;

  return (
    <div className="space-y-6">
      {/* Live Control Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t("admin.exec.heading")}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Radio
                className={`h-3.5 w-3.5 ${
                  realtimeStatus === "connected"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : realtimeStatus === "connecting"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-muted-foreground"
                }`}
              />
              {t(`admin.exec.realtime_${realtimeStatus}`)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {lastUpdatedAt
                ? t("admin.exec.lastSyncTime", {
                    time: lastUpdatedAt.toLocaleTimeString(lang === "en" ? "en-US" : "fr-FR", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    }),
                  })
                : t("common.loading")}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {t("admin.exec.companiesScope", { count: companies.length })}
            </span>
          </div>
        </div>

        {/* Segmented Period Filter */}
        <div
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1 self-start"
          role="group"
          aria-label={t("common.period")}
        >
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setPeriod(opt)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                period === opt
                  ? "bg-background text-foreground shadow-sm border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(`admin.exec.period_${opt}`)}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Primary Executive Pillars */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Pillar 1: Global Users */}
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardDescription className="text-xs font-medium text-muted-foreground">
                {t("admin.exec.usersCardTitle")}
              </CardDescription>
              <Users className="h-4 w-4 text-muted-foreground" />
            </div>
            <CardTitle className="text-3xl font-bold tracking-tight tabular-nums">
              {new Intl.NumberFormat(lang === "en" ? "en-US" : "fr-FR").format(
                userMetrics.totalUsers
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>{t("admin.exec.adminsCount", { count: userMetrics.adminUsers })}</span>
              <span aria-hidden="true">·</span>
              <span>{t("admin.exec.leadersCount", { count: userMetrics.companyLeaders })}</span>
              <span aria-hidden="true">·</span>
              <span>{t("admin.exec.staffCount", { count: userMetrics.operationsStaff })}</span>
              <span aria-hidden="true">·</span>
              <span>{t("admin.kpiDriversCount", { count: userMetrics.driversCount })}</span>
            </div>
            <div className="border-t border-border pt-3 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {t("admin.kpiActiveSubscriptions", { count: userMetrics.activeSubscriptions })}
              </span>
              <span className="font-medium text-foreground tabular-nums">
                {t("admin.exec.growth6m", {
                  count: userMetrics.growthSeries.reduce((s, p) => s + p.newUsers, 0),
                })}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Pillar 2: Cumulative Revenue Across All Companies */}
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardDescription className="text-xs font-medium text-muted-foreground">
                {t("admin.exec.revenueCardTitle")}
              </CardDescription>
              <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <CardTitle className="text-3xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatMoney(revenueMetrics.totalCumulativeRevenue)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>
                {t("admin.exec.netProfitLabel", {
                  amount: formatMoney(revenueMetrics.totalNetProfit),
                })}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t("admin.exec.marginLabel", {
                  pct: revenueMetrics.overallMarginPercent,
                })}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t("admin.kpiExpensesTotal", {
                  amount: formatMoney(revenueMetrics.totalCumulativeExpenses),
                })}
              </span>
            </div>
            <div className="border-t border-border pt-3 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {t("admin.kpiBillingCollected")}:{" "}
                <strong className="font-semibold text-foreground tabular-nums">
                  {formatMoney(paidBillingTotal)}
                </strong>
              </span>
              <span className="text-muted-foreground tabular-nums">
                {t("admin.kpiTransactionsCount", { count: transactionsCount })}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Pillar 3: Global Fleet Health */}
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardDescription className="text-xs font-medium text-muted-foreground">
                {t("admin.exec.fleetCardTitle")}
              </CardDescription>
              <Car className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="flex items-baseline gap-3">
              <CardTitle className="text-3xl font-bold tracking-tight tabular-nums">
                {fleetHealth.healthRatePercent}%
              </CardTitle>
              <span className="text-xs text-muted-foreground tabular-nums">
                {t("admin.exec.healthyRatio", {
                  healthy: fleetHealth.healthyCount,
                  total: fleetHealth.totalVehicles,
                })}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Segmented health bar */}
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden flex">
              {fleetHealth.totalVehicles > 0 && (
                <>
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${healthyPct}%` }}
                  />
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${warningPct}%` }}
                  />
                  <div
                    className="h-full bg-red-600"
                    style={{ width: `${criticalPct}%` }}
                  />
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {fleetHealth.healthyCount} {t("admin.exec.healthHealthy")}
              </span>
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                <AlertTriangle className="h-3.5 w-3.5" />
                {fleetHealth.warningCount} {t("admin.exec.healthWarning")}
              </span>
              <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
                <ShieldAlert className="h-3.5 w-3.5" />
                {fleetHealth.criticalCount} {t("admin.exec.healthCritical")}
              </span>
            </div>

            <div className="border-t border-border pt-3 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
              <span>
                {t("admin.exec.gpsOnlineSummary", {
                  online: fleetHealth.gpsOnline24hCount,
                  equipped: fleetHealth.gpsConnectedCount,
                })}
              </span>
              <span>
                {t("admin.exec.pendingMaintCount", {
                  count: fleetHealth.pendingMaintenanceCount,
                })}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 border border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle className="text-base">{t("admin.exec.revenueTrendTitle")}</CardTitle>
            <CardDescription>{t("admin.exec.revenueTrendDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueMetrics.monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: number) =>
                    v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                  }
                />
                <Tooltip
                  formatter={(value: number) => formatMoney(value)}
                  contentStyle={{
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar
                  dataKey="revenue"
                  name={t("dashboard.revenue")}
                  fill="hsl(var(--primary))"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="expenses"
                  name={t("dashboard.expensesLabel")}
                  fill="#D97706"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5 border border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle className="text-base">{t("admin.exec.fleetHealthChartTitle")}</CardTitle>
            <CardDescription>{t("admin.exec.fleetHealthChartDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-44">
              {fleetHealth.totalVehicles === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  {t("profitability.noVehicles")}
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={fleetBreakdownBars} layout="vertical" margin={{ left: 8, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="label" width={92} tick={{ fontSize: 12 }} />
                    <Tooltip contentStyle={{ borderRadius: "8px", fontSize: "12px" }} />
                    <Bar dataKey="count" name={t("nav.vehicles")} radius={[0, 4, 4, 0]}>
                      {fleetBreakdownBars.map((entry) => (
                        <Cell key={entry.label} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-3 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("admin.exec.diag_oil_overdue")}</span>
                <span className="font-semibold text-red-700 dark:text-red-400">
                  {fleetHealth.oilOverdueCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("admin.exec.diag_oil_soon")}</span>
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  {fleetHealth.oilSoonCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("admin.exec.diag_insurance_expired")}</span>
                <span className="font-semibold text-red-700 dark:text-red-400">
                  {fleetHealth.insuranceExpiredCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t("admin.exec.diag_inspection_expired")}</span>
                <span className="font-semibold text-red-700 dark:text-red-400">
                  {fleetHealth.inspectionExpiredCount}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top Companies Revenue Chart + User Growth */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 border border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle className="text-base">{t("admin.exec.companyLeaderboardTitle")}</CardTitle>
            <CardDescription>{t("admin.exec.companyLeaderboardDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            {revenueMetrics.companyBreakdown.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                {t("common.noDataAvailable")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3">{t("companies.companyName")}</th>
                      <th className="py-2 pr-3 text-right">{t("nav.vehicles")}</th>
                      <th className="py-2 pr-3 text-right">{t("dashboard.revenue")}</th>
                      <th className="py-2 pr-3 text-right">{t("dashboard.profit")}</th>
                      <th className="py-2 pr-3 text-right">{t("admin.exec.shareColumn")}</th>
                      <th className="py-2 text-right">{t("common.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revenueMetrics.companyBreakdown.map((row) => (
                      <tr key={row.companyId} className="border-b border-border/60 hover:bg-muted/30">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-foreground flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <span>{row.companyName}</span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {row.planCode} · {row.status === "solo" ? t("companies.soloMode") : t(`companies.status_${row.status}`)}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{row.vehicleCount}</td>
                        <td className="py-2.5 pr-3 text-right font-medium tabular-nums">
                          {formatMoney(row.revenue)}
                        </td>
                        <td
                          className={`py-2.5 pr-3 text-right font-medium tabular-nums ${
                            row.net >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-red-700 dark:text-red-400"
                          }`}
                        >
                          {formatMoney(row.net)}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-muted-foreground">
                          {row.sharePercent}%
                        </td>
                        <td className="py-2.5 text-right">
                          {!row.isVirtualSolo && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs gap-1"
                              onClick={() => onSwitchCompany(row.companyId)}
                            >
                              {t("admin.switchWorkspace")}
                              <ArrowUpRight className="h-3 w-3" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Fleet Health Attention Watchlist */}
        <Card className="lg:col-span-5 border border-border bg-card shadow-none">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">{t("admin.exec.fleetWatchlistTitle")}</CardTitle>
              <CardDescription>{t("admin.exec.fleetWatchlistDesc")}</CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate("/maintenance")}
              className="whitespace-nowrap shrink-0"
            >
              {t("nav.maintenance")}
            </Button>
          </CardHeader>
          <CardContent>
            {fleetHealth.attentionVehicles.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center space-y-2">
                <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
                <p className="text-sm font-medium text-foreground">
                  {t("admin.exec.allFleetHealthyTitle")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("admin.exec.allFleetHealthyDesc")}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {fleetHealth.attentionVehicles.slice(0, 10).map((item) => (
                  <div
                    key={item.vehicleId}
                    className="flex items-start justify-between gap-3 border-b border-border/60 pb-2.5 last:border-b-0"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                        <span className="truncate">
                          {item.model} ({item.plateNumber})
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {item.companyName} · {new Intl.NumberFormat(lang === "en" ? "en-US" : "fr-FR").format(item.mileage)} km
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {item.diagnostics.map((d) => t(`admin.exec.diag_${d}`)).join(" · ")}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`text-xs font-semibold inline-flex items-center gap-1 ${
                          item.status === "critical"
                            ? "text-red-700 dark:text-red-400"
                            : "text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {item.status === "critical" ? (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        {item.status === "critical"
                          ? t("admin.exec.healthCritical")
                          : t("admin.exec.healthWarning")}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/vehicle/${item.vehicleId}/gps`)}
                        className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <Activity className="h-3 w-3" />
                        {t("admin.exec.inspectVehicle")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* User Growth + Top Companies Bar Comparison */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle className="text-base">{t("admin.exec.userGrowthTitle")}</CardTitle>
            <CardDescription>{t("admin.exec.userGrowthDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={userMetrics.growthSeries}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: "8px", fontSize: "12px" }} />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar
                  dataKey="cumulativeUsers"
                  name={t("admin.exec.cumulativeUsersLabel")}
                  fill="hsl(var(--primary))"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="newUsers"
                  name={t("admin.exec.newUsersLabel")}
                  fill="#16A34A"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle className="text-base">{t("admin.exec.companyRevenueChartTitle")}</CardTitle>
            <CardDescription>{t("admin.exec.companyRevenueChartDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="h-60">
            {topCompaniesChart.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                {t("common.noDataAvailable")}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topCompaniesChart}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: number) =>
                      v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                    }
                  />
                  <Tooltip
                    formatter={(value: number) => formatMoney(value)}
                    contentStyle={{ borderRadius: "8px", fontSize: "12px" }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="revenue"
                    name={t("dashboard.revenue")}
                    fill="hsl(var(--primary))"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="net"
                    name={t("dashboard.profit")}
                    fill="#16A34A"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
