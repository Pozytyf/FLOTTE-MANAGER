import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { TrendingUp, Clock, Car, DollarSign, Calendar, Route, Fuel } from "lucide-react";
import { format, startOfMonth, startOfWeek, subDays } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { useTranslation } from "react-i18next";
import { PageSEO } from "@/components/PageSEO";
import { Button } from "@/components/ui/button";
import { DashboardCustomizer } from "@/components/DashboardCustomizer";
import { MonthlyReportExportDialog } from "@/components/MonthlyReportExportDialog";
import { normalizeLanguage } from "@/lib/i18n";
import {
  loadDashboardLayout,
  resetDashboardLayout,
  saveDashboardLayout,
  type DashboardLayout,
} from "@/lib/dashboardWidgets";

interface DriverInfo {
  id: string;
  first_name: string;
  last_name: string;
  phone?: string;
  license_number?: string;
  license_expiry?: string;
  assigned_vehicle_id?: string;
}

interface Shift {
  id: string;
  start_time: string;
  end_time?: string;
  start_mileage: number;
  end_mileage?: number;
  total_revenue: number;
  fuel_cost: number;
  status: string;
  vehicle_id: string;
}

interface Vehicle {
  id: string;
  model: string;
  plate_number: string;
}

interface DriverChartPoint {
  date: string;
  revenus: number;
  carburant: number;
  net: number;
}

const DriverDashboard = () => {
  const { user } = useAuth();
  const [driverInfo, setDriverInfo] = useState<DriverInfo | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    todayRevenue: 0,
    weekRevenue: 0,
    monthRevenue: 0,
    monthFuelCost: 0,
    totalShifts: 0,
    totalKm: 0,
    avgRevenuePerShift: 0,
    totalFuelCost: 0,
  });
  const [chartData, setChartData] = useState<DriverChartPoint[]>([]);
  const { t, i18n } = useTranslation();
  const dateFnsLocale = normalizeLanguage(i18n.language) === "fr" ? fr : enUS;
  const [widgetLayout, setWidgetLayout] = useState<DashboardLayout>(() =>
    loadDashboardLayout("driver", user?.id)
  );
  const [customizerOpen, setCustomizerOpen] = useState(false);

  useEffect(() => {
    setWidgetLayout(loadDashboardLayout("driver", user?.id));
  }, [user?.id]);

  const handleLayoutChange = (next: DashboardLayout) => {
    setWidgetLayout(saveDashboardLayout("driver", user?.id, next));
  };

  const handleLayoutReset = () => {
    setWidgetLayout(resetDashboardLayout("driver", user?.id));
  };

  const fetchDriverData = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    const { data: driverData } = await supabase
      .from("drivers")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    setDriverInfo(driverData);

    const { data: vehiclesData } = await supabase
      .from("vehicles")
      .select("id, model, plate_number")
      .eq("user_id", user.id);

    setVehicles(vehiclesData || []);

    const ninetyDaysAgo = format(subDays(new Date(), 90), "yyyy-MM-dd");
    const { data: shiftsData } = await supabase
      .from("shifts")
      .select("*")
      .eq("user_id", user.id)
      .gte("start_time", ninetyDaysAgo)
      .order("start_time", { ascending: false });

    const allShifts = (shiftsData || []) as Shift[];
    setShifts(allShifts);

    const today = new Date();
    const todayStr = format(today, "yyyy-MM-dd");
    const weekStart = startOfWeek(today, { locale: dateFnsLocale });
    const monthStart = startOfMonth(today);

    const completedShifts = allShifts.filter((s) => s.status === "completed");

    const todayRevenue = completedShifts
      .filter((s) => format(new Date(s.start_time), "yyyy-MM-dd") === todayStr)
      .reduce((sum, s) => sum + Number(s.total_revenue), 0);

    const weekRevenue = completedShifts
      .filter((s) => new Date(s.start_time) >= weekStart)
      .reduce((sum, s) => sum + Number(s.total_revenue), 0);

    const monthCompletedShifts = completedShifts.filter((s) => new Date(s.start_time) >= monthStart);
    const monthRevenue = monthCompletedShifts.reduce((sum, s) => sum + Number(s.total_revenue), 0);
    const monthFuelCost = monthCompletedShifts.reduce((sum, s) => sum + Number(s.fuel_cost), 0);

    const totalKm = completedShifts.reduce((sum, s) => {
      if (s.end_mileage && s.start_mileage) {
        return sum + Math.max(0, s.end_mileage - s.start_mileage);
      }
      return sum;
    }, 0);

    const totalFuelCost = completedShifts.reduce((sum, s) => sum + Number(s.fuel_cost), 0);
    const totalRevenue = completedShifts.reduce((sum, s) => sum + Number(s.total_revenue), 0);

    setStats({
      todayRevenue,
      weekRevenue,
      monthRevenue,
      monthFuelCost,
      totalShifts: completedShifts.length,
      totalKm,
      avgRevenuePerShift: completedShifts.length > 0 ? totalRevenue / completedShifts.length : 0,
      totalFuelCost,
    });

    const chartDataArray: DriverChartPoint[] = [];
    for (let i = 13; i >= 0; i--) {
      const date = subDays(today, i);
      const dateStr = format(date, "yyyy-MM-dd");
      const dayShifts = completedShifts.filter(
        (s) => format(new Date(s.start_time), "yyyy-MM-dd") === dateStr
      );
      const dayRevenue = dayShifts.reduce((sum, s) => sum + Number(s.total_revenue), 0);
      const dayFuel = dayShifts.reduce((sum, s) => sum + Number(s.fuel_cost), 0);

      chartDataArray.push({
        date: format(date, "dd MMM", { locale: dateFnsLocale }),
        revenus: dayRevenue,
        carburant: dayFuel,
        net: dayRevenue - dayFuel,
      });
    }
    setChartData(chartDataArray);
    setLoading(false);
  }, [user, dateFnsLocale]);

  useEffect(() => {
    if (user) {
      void fetchDriverData();
    }
  }, [user, fetchDriverData]);

  const getVehicleName = (vehicleId: string) => {
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    return vehicle ? `${vehicle.model} (${vehicle.plate_number})` : t("common.unknown");
  };

  const formatDuration = (startTime: string, endTime?: string) => {
    if (!endTime) return t("driverDashboard.inProgress");
    const start = new Date(startTime);
    const end = new Date(endTime);
    const hours = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60));
    const minutes = Math.floor(((end.getTime() - start.getTime()) % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${minutes}m`;
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  const monthNetProfit = stats.monthRevenue - stats.monthFuelCost;
  const hiddenSections = new Set(widgetLayout.hiddenSections);
  const hiddenKpis = new Set(widgetLayout.hiddenKpis);
  const visibleSections = widgetLayout.order.filter((id) => !hiddenSections.has(id));

  const driverLabel = driverInfo
    ? `${driverInfo.first_name} ${driverInfo.last_name}`
    : user?.email ?? undefined;

  const visibleTopKpis = [
    !hiddenKpis.has("today") && (
      <Card key="today">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("driverDashboard.todayRevenue")}
          </CardTitle>
          <TrendingUp className="h-4 w-4 text-accent" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-accent tabular-nums">
            {stats.todayRevenue.toFixed(0)} CFA
          </div>
          <p className="text-xs text-muted-foreground">{t("driverDashboard.todaySub")}</p>
        </CardContent>
      </Card>
    ),
    !hiddenKpis.has("week") && (
      <Card key="week">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("driverDashboard.weekRevenue")}
          </CardTitle>
          <Calendar className="h-4 w-4 text-primary" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground tabular-nums">
            {stats.weekRevenue.toFixed(0)} CFA
          </div>
          <p className="text-xs text-muted-foreground">{t("driverDashboard.weekSub")}</p>
        </CardContent>
      </Card>
    ),
    !hiddenKpis.has("month") && (
      <Card key="month">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("driverDashboard.monthRevenue")}
          </CardTitle>
          <DollarSign className="h-4 w-4 text-accent" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-accent tabular-nums">
            {stats.monthRevenue.toFixed(0)} CFA
          </div>
          <p className="text-xs text-muted-foreground">{t("driverDashboard.monthSub")}</p>
        </CardContent>
      </Card>
    ),
    !hiddenKpis.has("shifts") && (
      <Card key="shifts">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("driverDashboard.totalShifts")}
          </CardTitle>
          <Clock className="h-4 w-4 text-secondary" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground tabular-nums">
            {stats.totalShifts}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {t("driverDashboard.avgPerShift", { amount: stats.avgRevenuePerShift.toFixed(0) })}
          </p>
        </CardContent>
      </Card>
    ),
  ].filter(Boolean);

  const visibleMetricCards = [
    !hiddenKpis.has("km") && (
      <Card key="km">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("driverDashboard.kmDriven")}
          </CardTitle>
          <Route className="h-4 w-4 text-primary" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-foreground tabular-nums">
            {stats.totalKm.toLocaleString()} km
          </div>
          <Progress value={Math.min((stats.totalKm / 5000) * 100, 100)} className="mt-2" />
          <p className="text-xs text-muted-foreground mt-1">{t("driverDashboard.last90Days")}</p>
        </CardContent>
      </Card>
    ),
    !hiddenKpis.has("fuel") && (
      <Card key="fuel">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("driverDashboard.fuelCost90d")}
          </CardTitle>
          <Fuel className="h-4 w-4 text-destructive" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-destructive tabular-nums">
            {stats.totalFuelCost.toFixed(0)} CFA
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {stats.totalKm > 0
              ? `${(stats.totalFuelCost / stats.totalKm).toFixed(1)} CFA/km`
              : "0 CFA/km"}
          </p>
        </CardContent>
      </Card>
    ),
    !hiddenKpis.has("net_month") && (
      <Card key="net_month">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("driverDashboard.netMonth")}
          </CardTitle>
          <TrendingUp className="h-4 w-4 text-accent" />
        </CardHeader>
        <CardContent>
          <div
            className={`text-2xl font-bold tabular-nums ${
              monthNetProfit >= 0 ? "text-accent" : "text-destructive"
            }`}
          >
            {monthNetProfit.toFixed(0)} CFA
          </div>
          <p className="text-xs text-muted-foreground">{t("driverDashboard.netMonthSub")}</p>
        </CardContent>
      </Card>
    ),
  ].filter(Boolean);

  const renderDriverSection = (sectionId: string) => {
    switch (sectionId) {
      case "kpis":
        if (visibleTopKpis.length === 0) return null;
        return (
          <div
            key="kpis"
            className={`grid gap-4 ${
              visibleTopKpis.length === 1
                ? "grid-cols-1"
                : visibleTopKpis.length === 2
                  ? "md:grid-cols-2"
                  : visibleTopKpis.length === 3
                    ? "md:grid-cols-3"
                    : "md:grid-cols-2 lg:grid-cols-4"
            }`}
          >
            {visibleTopKpis}
          </div>
        );

      case "metrics":
        if (visibleMetricCards.length === 0) return null;
        return (
          <div
            key="metrics"
            className={`grid gap-4 ${
              visibleMetricCards.length === 1
                ? "grid-cols-1"
                : visibleMetricCards.length === 2
                  ? "md:grid-cols-2"
                  : "md:grid-cols-3"
            }`}
          >
            {visibleMetricCards}
          </div>
        );

      case "revenue_chart":
        return (
          <Card key="revenue_chart">
            <CardHeader>
              <CardTitle>{t("driverDashboard.revenueChartTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip formatter={(value: number) => `${value.toFixed(0)} CFA`} />
                  <Legend />
                  <Bar
                    dataKey="revenus"
                    fill="hsl(var(--accent))"
                    name={t("driverDashboard.revenuesLegend")}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="carburant"
                    fill="hsl(var(--destructive))"
                    name={t("driverDashboard.fuelLegend")}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        );

      case "profit_chart":
        return (
          <Card key="profit_chart">
            <CardHeader>
              <CardTitle>{t("driverDashboard.profitChartTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip formatter={(value: number) => `${value.toFixed(0)} CFA`} />
                  <Line
                    type="monotone"
                    dataKey="net"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    name={t("driverDashboard.netLegend")}
                    dot={{ fill: "hsl(var(--primary))" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        );

      case "recent_shifts":
        return (
          <Card key="recent_shifts">
            <CardHeader>
              <CardTitle>{t("driverDashboard.recentShifts")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3 max-h-[400px] overflow-y-auto">
                {shifts.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">
                    {t("driverDashboard.noShifts")}
                  </p>
                ) : (
                  shifts.slice(0, 10).map((shift) => (
                    <div
                      key={shift.id}
                      className="flex items-center justify-between p-4 rounded-lg border bg-card"
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <Car className="h-4 w-4 text-muted-foreground" />
                          <span className="font-medium">{getVehicleName(shift.vehicle_id)}</span>
                          <Badge variant={shift.status === "completed" ? "default" : "secondary"}>
                            {shift.status === "completed"
                              ? t("driverDashboard.completed")
                              : t("driverDashboard.inProgress")}
                          </Badge>
                        </div>
                        <div className="flex gap-4 mt-1 text-sm text-muted-foreground">
                          <span>
                            {format(new Date(shift.start_time), "dd/MM/yyyy HH:mm", { locale: dateFnsLocale })}
                          </span>
                          <span>
                            {t("driverDashboard.duration")}: {formatDuration(shift.start_time, shift.end_time)}
                          </span>
                          {shift.end_mileage && shift.start_mileage && (
                            <span className="tabular-nums">
                              {shift.end_mileage - shift.start_mileage} km
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        <p className="text-lg font-bold text-accent">
                          {Number(shift.total_revenue).toFixed(0)} CFA
                        </p>
                        <p className="text-xs text-destructive">
                          -{Number(shift.fuel_cost).toFixed(0)} CFA {t("driverDashboard.fuelSuffix")}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        );

      default:
        return null;
    }
  };

  const renderedSections = visibleSections.map((id) => renderDriverSection(id)).filter(Boolean);

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("driverDashboard.title")}
        description={t("seo.driverDashboard")}
        path="/driver-dashboard"
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">{t("driverDashboard.title")}</h1>
          {driverInfo && (
            <p className="text-muted-foreground">
              {t("driverDashboard.welcome", {
                name: `${driverInfo.first_name} ${driverInfo.last_name}`,
              })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthlyReportExportDialog defaultDriverLabel={driverLabel} />
          <DashboardCustomizer
            variant="driver"
            layout={widgetLayout}
            onChange={handleLayoutChange}
            onReset={handleLayoutReset}
            open={customizerOpen}
            onOpenChange={setCustomizerOpen}
          />
        </div>
      </div>

      {renderedSections.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center space-y-3">
            <p className="font-medium text-foreground">{t("dashboard.allHiddenTitle")}</p>
            <p className="text-sm text-muted-foreground">{t("dashboard.allHiddenDesc")}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setCustomizerOpen(true)}>
                {t("dashboard.customize")}
              </Button>
              <Button size="sm" onClick={handleLayoutReset}>
                {t("dashboard.resetLayout")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        renderedSections
      )}
    </div>
  );
};

export default DriverDashboard;
