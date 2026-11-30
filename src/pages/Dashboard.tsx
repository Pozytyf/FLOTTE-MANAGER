import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useAlerts } from "@/hooks/useAlerts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, DollarSign, AlertTriangle, Filter } from "lucide-react";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { format, parseISO, startOfMonth, startOfWeek, subDays, subMonths } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslation } from "react-i18next";
import { PageSEO } from "@/components/PageSEO";
import { Button } from "@/components/ui/button";
import { DashboardCustomizer } from "@/components/DashboardCustomizer";
import { MonthlyReportExportDialog } from "@/components/MonthlyReportExportDialog";
import {
  loadDashboardLayout,
  resetDashboardLayout,
  saveDashboardLayout,
  type DashboardLayout,
} from "@/lib/dashboardWidgets";
import { normalizeLanguage } from "@/lib/i18n";

interface DashboardIncome {
  id: string;
  date: string;
  amount: number;
}

interface DashboardExpense {
  id: string;
  date: string;
  amount: number;
  category: string;
}

interface ChartPoint {
  date: string;
  recettes: number;
  dépenses: number;
}

interface DailyReportRow {
  date: string;
  recettes: number;
  dépenses: number;
  net: number;
}

interface MonthlyRevenuePoint {
  month: string;
  revenus: number;
  dépenses: number;
  bénéfice: number;
}

interface CategorySlice {
  name: string;
  label: string;
  value: number;
}

interface ExpenseDetail {
  category: string;
  label: string;
  amount: number;
}

interface DetailData {
  title: string;
  period: string;
  revenue: number;
  expenses: ExpenseDetail[];
  totalExpenses: number;
  profit: number;
  expensePercentage: number;
}

const CATEGORY_COLORS: Record<string, string> = {
  carburant: "hsl(var(--chart-1))",
  fuel: "hsl(var(--chart-1))",
  maintenance: "hsl(var(--chart-2))",
  entretien: "hsl(var(--chart-2))",
  assurance: "hsl(var(--chart-3))",
  insurance: "hsl(var(--chart-3))",
  leasing: "hsl(var(--chart-4))",
  parking: "hsl(var(--chart-4))",
  stationnement: "hsl(var(--chart-4))",
  péage: "hsl(var(--chart-5))",
  péages: "hsl(var(--chart-5))",
  tolls: "hsl(var(--chart-5))",
  yango: "hsl(200, 70%, 50%)",
  "recharge yango": "hsl(200, 70%, 50%)",
  nettoyage: "hsl(200, 70%, 50%)",
  téléphone: "hsl(280, 70%, 50%)",
  other: "hsl(0, 0%, 50%)",
  autre: "hsl(0, 0%, 50%)",
};

const getStartDateForPeriod = (period: string): Date => {
  const today = new Date();
  switch (period) {
    case "7":
      return subDays(today, 7);
    case "14":
      return subDays(today, 14);
    case "30":
      return subDays(today, 30);
    case "90":
      return subMonths(today, 3);
    case "180":
      return subMonths(today, 6);
    case "365":
      return subMonths(today, 12);
    default:
      return subDays(today, 7);
  }
};

const Dashboard = () => {
  const { user } = useAuth();
  const { alerts, error: alertsError } = useAlerts();
  const { t, i18n } = useTranslation();
  const dateFnsLocale = normalizeLanguage(i18n.language) === "fr" ? fr : enUS;

  const [stats, setStats] = useState({
    todayIncome: 0,
    weekIncome: 0,
    monthIncome: 0,
    monthExpenses: 0,
    netProfit: 0,
  });
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [dailyReport, setDailyReport] = useState<DailyReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const dashboardRequestVersion = useRef(0);
  const [filterPeriod, setFilterPeriod] = useState("7");
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [detailData, setDetailData] = useState<DetailData | null>(null);
  const [allIncomes, setAllIncomes] = useState<DashboardIncome[]>([]);
  const [allExpenses, setAllExpenses] = useState<DashboardExpense[]>([]);
  const [monthlyRevenueData, setMonthlyRevenueData] = useState<MonthlyRevenuePoint[]>([]);
  const [expenseByCategoryData, setExpenseByCategoryData] = useState<CategorySlice[]>([]);
  const [widgetLayout, setWidgetLayout] = useState<DashboardLayout>(() =>
    loadDashboardLayout("admin", user?.id)
  );
  const [customizerOpen, setCustomizerOpen] = useState(false);

  useLayoutEffect(() => {
    // Clear the previous account's dashboard synchronously before paint.
    dashboardRequestVersion.current += 1;
    setStats({ todayIncome: 0, weekIncome: 0, monthIncome: 0, monthExpenses: 0, netProfit: 0 });
    setChartData([]);
    setDailyReport([]);
    setAllIncomes([]);
    setAllExpenses([]);
    setMonthlyRevenueData([]);
    setExpenseByCategoryData([]);
    setDetailData(null);
    setDetailDialogOpen(false);
    setDashboardError(null);
    setLoading(!!user?.id);
    setWidgetLayout(loadDashboardLayout("admin", user?.id));
  }, [user?.id]);

  const handleLayoutChange = (next: DashboardLayout) => {
    setWidgetLayout(saveDashboardLayout("admin", user?.id, next));
  };

  const handleLayoutReset = () => {
    setWidgetLayout(resetDashboardLayout("admin", user?.id));
  };

  const getCategoryLabel = useCallback(
    (category: string): string => {
      const normalized = category.toLowerCase();
      switch (normalized) {
        case "fuel":
        case "carburant":
          return t("expenses.fuel");
        case "maintenance":
        case "entretien":
          return t("expenses.maintenance");
        case "insurance":
        case "assurance":
          return t("expenses.insurance");
        case "parking":
        case "stationnement":
          return t("expenses.parking");
        case "tolls":
        case "péage":
        case "péages":
          return t("expenses.tolls");
        case "yango":
        case "recharge yango":
          return t("expenses.yango");
        case "other":
        case "autre":
          return t("expenses.other");
        default:
          return category;
      }
    },
    [t]
  );

  const generateChartData = useCallback(
    (today: Date, incomes: DashboardIncome[], expenses: DashboardExpense[], days: number) => {
      const data: ChartPoint[] = [];
      if (days > 60) {
        const weeksCount = Math.ceil(days / 7);
        for (let i = weeksCount - 1; i >= 0; i--) {
          const weekEnd = subDays(today, i * 7);
          const weekStart = subDays(weekEnd, 6);
          const weekStartStr = format(weekStart, "yyyy-MM-dd");
          const weekEndStr = format(weekEnd, "yyyy-MM-dd");

          const weekIncomes = incomes
            .filter((inc) => inc.date >= weekStartStr && inc.date <= weekEndStr)
            .reduce((sum, inc) => sum + Number(inc.amount), 0);
          const weekExpenses = expenses
            .filter((exp) => exp.date >= weekStartStr && exp.date <= weekEndStr)
            .reduce((sum, exp) => sum + Number(exp.amount), 0);
          data.push({
            date: format(weekStart, "dd MMM", { locale: dateFnsLocale }),
            recettes: weekIncomes,
            dépenses: weekExpenses,
          });
        }
      } else {
        for (let i = days - 1; i >= 0; i--) {
          const date = subDays(today, i);
          const dateStr = format(date, "yyyy-MM-dd");
          const dayIncomes = incomes
            .filter((inc) => inc.date === dateStr)
            .reduce((sum, item) => sum + Number(item.amount), 0);
          const dayExpenses = expenses
            .filter((exp) => exp.date === dateStr)
            .reduce((sum, item) => sum + Number(item.amount), 0);
          data.push({
            date: format(date, "dd MMM", { locale: dateFnsLocale }),
            recettes: dayIncomes,
            dépenses: dayExpenses,
          });
        }
      }
      setChartData(data);
    },
    [dateFnsLocale]
  );

  const generateMonthlyRevenueData = useCallback(
    (incomes: DashboardIncome[], expenses: DashboardExpense[]) => {
      const data: MonthlyRevenuePoint[] = [];
      const today = new Date();
      for (let i = 11; i >= 0; i--) {
        const monthDate = subMonths(today, i);
        const mStart = startOfMonth(monthDate);
        const mStartStr = format(mStart, "yyyy-MM-dd");
        const nextMonthStartStr = format(startOfMonth(subMonths(today, i - 1)), "yyyy-MM-dd");
        const todayStr = format(today, "yyyy-MM-dd");

        const inMonth = (dateStr: string) =>
          i === 0
            ? dateStr >= mStartStr && dateStr <= todayStr
            : dateStr >= mStartStr && dateStr < nextMonthStartStr;

        const mInc = incomes
          .filter((inc) => inMonth(inc.date))
          .reduce((sum, inc) => sum + Number(inc.amount), 0);
        const mExp = expenses
          .filter((exp) => inMonth(exp.date))
          .reduce((sum, exp) => sum + Number(exp.amount), 0);
        data.push({
          month: format(mStart, "MMM yy", { locale: dateFnsLocale }),
          revenus: mInc,
          dépenses: mExp,
          bénéfice: mInc - mExp,
        });
      }
      setMonthlyRevenueData(data);
    },
    [dateFnsLocale]
  );

  const generateExpenseByCategoryData = useCallback(
    (expenses: DashboardExpense[]) => {
      const categoryMap = new Map<string, number>();
      expenses.forEach((exp) => {
        const cat = exp.category || "other";
        categoryMap.set(cat, (categoryMap.get(cat) || 0) + Number(exp.amount));
      });
      setExpenseByCategoryData(
        Array.from(categoryMap.entries())
          .map(([name, value]) => ({
            name,
            label: getCategoryLabel(name),
            value,
          }))
          .sort((a, b) => b.value - a.value)
      );
    },
    [getCategoryLabel]
  );

  const fetchDashboardData = useCallback(async () => {
    const requestId = ++dashboardRequestVersion.current;
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setDashboardError(null);
    try {
    const today = new Date();
    const weekStart = startOfWeek(today, { locale: dateFnsLocale });
    const monthStart = startOfMonth(today);
    const twelveMonthsAgo = startOfMonth(subMonths(today, 11));
    const periodStart = getStartDateForPeriod(filterPeriod);

    let earliestDate = periodStart < monthStart ? periodStart : monthStart;
    if (twelveMonthsAgo < earliestDate) earliestDate = twelveMonthsAgo;
    const earliestDateStr = format(earliestDate, "yyyy-MM-dd");

    const [incomeResult, expenseResult] = await Promise.all([
      supabase
        .from("incomes")
        .select("id, date, amount")
        .eq("user_id", user.id)
        .gte("date", earliestDateStr)
        .order("date", { ascending: false }),
      supabase
        .from("expenses")
        .select("id, date, amount, category")
        .eq("user_id", user.id)
        .gte("date", earliestDateStr)
        .order("date", { ascending: false }),
    ]);

    if (requestId !== dashboardRequestVersion.current) return;
    if (incomeResult.error || expenseResult.error) {
      console.error("Dashboard data query failed:", incomeResult.error ?? expenseResult.error);
      setDashboardError("Impossible de charger les données du tableau de bord. Réessayez.");
      setLoading(false);
      return;
    }

    const incomeRows = (incomeResult.data || []) as DashboardIncome[];
    const expenseRows = (expenseResult.data || []) as DashboardExpense[];

    setAllIncomes(incomeRows);
    setAllExpenses(expenseRows);

    const todayStr = format(today, "yyyy-MM-dd");
    const weekStartStr = format(weekStart, "yyyy-MM-dd");
    const monthStartStr = format(monthStart, "yyyy-MM-dd");
    const periodStartStr = format(periodStart, "yyyy-MM-dd");

    const todayIncome = incomeRows
      .filter((i) => i.date === todayStr)
      .reduce((sum, i) => sum + Number(i.amount), 0);
    const weekIncome = incomeRows
      .filter((i) => i.date >= weekStartStr && i.date <= todayStr)
      .reduce((sum, i) => sum + Number(i.amount), 0);
    const monthIncome = incomeRows
      .filter((i) => i.date >= monthStartStr && i.date <= todayStr)
      .reduce((sum, i) => sum + Number(i.amount), 0);
    const monthExpenses = expenseRows
      .filter((e) => e.date >= monthStartStr && e.date <= todayStr)
      .reduce((sum, e) => sum + Number(e.amount), 0);

    setStats({
      todayIncome,
      weekIncome,
      monthIncome,
      monthExpenses,
      netProfit: monthIncome - monthExpenses,
    });

    const periodIncomes = incomeRows.filter((i) => i.date >= periodStartStr && i.date <= todayStr);
    const periodExpenses = expenseRows.filter((e) => e.date >= periodStartStr && e.date <= todayStr);

    generateChartData(today, periodIncomes, periodExpenses, parseInt(filterPeriod, 10));
    generateMonthlyRevenueData(incomeRows, expenseRows);
    generateExpenseByCategoryData(periodExpenses);

    const dailyMap = new Map<string, { date: string; recettes: number; dépenses: number }>();
    periodIncomes.forEach((inc) => {
      const existing = dailyMap.get(inc.date) || { date: inc.date, recettes: 0, dépenses: 0 };
      existing.recettes += Number(inc.amount);
      dailyMap.set(inc.date, existing);
    });
    periodExpenses.forEach((exp) => {
      const existing = dailyMap.get(exp.date) || { date: exp.date, recettes: 0, dépenses: 0 };
      existing.dépenses += Number(exp.amount);
      dailyMap.set(exp.date, existing);
    });

    const dailyReportData: DailyReportRow[] = Array.from(dailyMap.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((day) => ({ ...day, net: day.recettes - day.dépenses }));
    setDailyReport(dailyReportData);
    setLoading(false);
    } catch (error) {
      if (requestId !== dashboardRequestVersion.current) return;
      console.error("Dashboard data loading failed:", error);
      setDashboardError("Impossible de charger les données du tableau de bord. Réessayez.");
      setLoading(false);
    }
  }, [
    user,
    dateFnsLocale,
    filterPeriod,
    generateChartData,
    generateMonthlyRevenueData,
    generateExpenseByCategoryData,
  ]);

  useEffect(() => {
    if (user) {
      void fetchDashboardData();
    }
  }, [user, fetchDashboardData]);

  const getCategoryColor = (category: string) =>
    CATEGORY_COLORS[category.toLowerCase()] || "hsl(var(--muted-foreground))";

  const openDetailDialog = (type: "today" | "week" | "month") => {
    const today = new Date();
    const todayStr = format(today, "yyyy-MM-dd");
    let title = "";
    let period = "";
    let filteredIncomes: DashboardIncome[] = [];
    let filteredExpenses: DashboardExpense[] = [];

    if (type === "today") {
      title = t("dashboard.detailToday");
      period = format(today, "dd MMMM yyyy", { locale: dateFnsLocale });
      filteredIncomes = allIncomes.filter((i) => i.date === todayStr);
      filteredExpenses = allExpenses.filter((e) => e.date === todayStr);
    } else if (type === "week") {
      const weekStart = startOfWeek(today, { locale: dateFnsLocale });
      const weekStartStr = format(weekStart, "yyyy-MM-dd");
      title = t("dashboard.detailWeek");
      period = `${format(weekStart, "dd MMM", { locale: dateFnsLocale })} - ${format(today, "dd MMM yyyy", { locale: dateFnsLocale })}`;
      filteredIncomes = allIncomes.filter((i) => i.date >= weekStartStr && i.date <= todayStr);
      filteredExpenses = allExpenses.filter((e) => e.date >= weekStartStr && e.date <= todayStr);
    } else {
      const mStart = startOfMonth(today);
      const mStartStr = format(mStart, "yyyy-MM-dd");
      title = t("dashboard.detailMonth");
      period = format(today, "MMMM yyyy", { locale: dateFnsLocale });
      filteredIncomes = allIncomes.filter((i) => i.date >= mStartStr && i.date <= todayStr);
      filteredExpenses = allExpenses.filter((e) => e.date >= mStartStr && e.date <= todayStr);
    }

    const revenue = filteredIncomes.reduce((sum, i) => sum + Number(i.amount), 0);
    const expensesByCategory = filteredExpenses.reduce(
      (acc: Record<string, ExpenseDetail>, exp) => {
        const cat = exp.category || "other";
        if (!acc[cat]) acc[cat] = { category: cat, label: getCategoryLabel(cat), amount: 0 };
        acc[cat].amount += Number(exp.amount);
        return acc;
      },
      {}
    );
    const expenseDetails: ExpenseDetail[] = Object.values(expensesByCategory);
    const totalExpenses = filteredExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
    const profit = revenue - totalExpenses;
    const expensePercentage = revenue > 0 ? (totalExpenses / revenue) * 100 : 0;

    setDetailData({ title, period, revenue, expenses: expenseDetails, totalExpenses, profit, expensePercentage });
    setDetailDialogOpen(true);
  };

  const getPeriodLabel = (period: string): string => {
    const labels: Record<string, string> = {
      "7": t("dashboard.last7days"),
      "14": t("dashboard.last14days"),
      "30": t("dashboard.last30days"),
      "90": t("dashboard.last3months"),
      "180": t("dashboard.last6months"),
      "365": t("dashboard.thisYearLabel"),
    };
    return labels[period] || t("dashboard.last7days");
  };

  const todayStr = format(new Date(), "yyyy-MM-dd");
  const periodStartStr = format(getStartDateForPeriod(filterPeriod), "yyyy-MM-dd");
  const periodIncomes = allIncomes.filter((i) => i.date >= periodStartStr && i.date <= todayStr);
  const periodExpenses = allExpenses.filter((e) => e.date >= periodStartStr && e.date <= todayStr);
  const periodTotalIncome = periodIncomes.reduce((sum, i) => sum + Number(i.amount), 0);
  const periodTotalExpenses = periodExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  const hiddenSections = new Set(widgetLayout.hiddenSections);
  const hiddenKpis = new Set(widgetLayout.hiddenKpis);
  const visibleSections = widgetLayout.order.filter((id) => !hiddenSections.has(id));

  const visibleKpiCards = [
    !hiddenKpis.has("today") && (
      <Card
        key="today"
        className="cursor-pointer transition-all hover:shadow-lg hover:border-accent"
        onClick={() => openDetailDialog("today")}
      >
        <CardHeader className="flex flex-row items-center justify-between pb-2 p-3 sm:p-6 sm:pb-2">
          <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">
            {t("dashboard.todayIncome")}
          </CardTitle>
          <TrendingUp className="h-4 w-4 text-accent hidden sm:block" />
        </CardHeader>
        <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
          <div className="text-lg sm:text-2xl font-bold text-foreground tabular-nums">
            {stats.todayIncome.toFixed(0)}
          </div>
          <p className="text-xs text-muted-foreground hidden sm:block">
            {t("dashboard.clickDetails")}
          </p>
        </CardContent>
      </Card>
    ),
    !hiddenKpis.has("week") && (
      <Card
        key="week"
        className="cursor-pointer transition-all hover:shadow-lg hover:border-accent"
        onClick={() => openDetailDialog("week")}
      >
        <CardHeader className="flex flex-row items-center justify-between pb-2 p-3 sm:p-6 sm:pb-2">
          <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">
            {t("dashboard.weekIncome")}
          </CardTitle>
          <TrendingUp className="h-4 w-4 text-accent hidden sm:block" />
        </CardHeader>
        <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
          <div className="text-lg sm:text-2xl font-bold text-foreground tabular-nums">
            {stats.weekIncome.toFixed(0)}
          </div>
          <p className="text-xs text-muted-foreground hidden sm:block">
            {t("dashboard.clickDetails")}
          </p>
        </CardContent>
      </Card>
    ),
    !hiddenKpis.has("month") && (
      <Card
        key="month"
        className="cursor-pointer transition-all hover:shadow-lg hover:border-accent"
        onClick={() => openDetailDialog("month")}
      >
        <CardHeader className="flex flex-row items-center justify-between pb-2 p-3 sm:p-6 sm:pb-2">
          <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">
            {t("dashboard.monthIncome")}
          </CardTitle>
          <TrendingUp className="h-4 w-4 text-accent hidden sm:block" />
        </CardHeader>
        <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
          <div className="text-lg sm:text-2xl font-bold text-foreground tabular-nums">
            {stats.monthIncome.toFixed(0)}
          </div>
          <p className="text-xs text-muted-foreground hidden sm:block">
            {t("dashboard.clickDetails")}
          </p>
        </CardContent>
      </Card>
    ),
    !hiddenKpis.has("profit") && (
      <Card key="profit">
        <CardHeader className="flex flex-row items-center justify-between pb-2 p-3 sm:p-6 sm:pb-2">
          <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">
            {t("dashboard.netProfit")}
          </CardTitle>
          <DollarSign
            className={`h-4 w-4 hidden sm:block ${
              stats.netProfit >= 0 ? "text-accent" : "text-destructive"
            }`}
          />
        </CardHeader>
        <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
          <div
            className={`text-lg sm:text-2xl font-bold tabular-nums ${
              stats.netProfit >= 0 ? "text-accent" : "text-destructive"
            }`}
          >
            {stats.netProfit.toFixed(0)}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {t("dashboard.expenses")}: {stats.monthExpenses.toFixed(0)}
          </p>
        </CardContent>
      </Card>
    ),
  ].filter(Boolean);

  const kpiGridCols =
    visibleKpiCards.length === 1
      ? "grid-cols-1"
      : visibleKpiCards.length === 2
        ? "grid-cols-2"
        : visibleKpiCards.length === 3
          ? "grid-cols-1 sm:grid-cols-3"
          : "grid-cols-2 lg:grid-cols-4";

  const renderSection = (sectionId: string) => {
    switch (sectionId) {
      case "alerts":
        if (alertsError) {
          return (
            <Card key="alerts-error" role="alert" className="border-destructive/40">
              <CardContent className="p-4 text-sm text-destructive">{alertsError}</CardContent>
            </Card>
          );
        }
        if (alerts.length === 0) return null;
        return (
          <div key="alerts" className="space-y-2">
            {alerts.map((alert) => (
              <Card
                key={alert.id}
                className={`border ${
                  alert.severity === "error"
                    ? "border-destructive/40 bg-destructive/5"
                    : "border-warning/40 bg-warning/5"
                }`}
              >
                <CardContent className="flex items-center gap-3 p-3 sm:p-4">
                  <AlertTriangle
                    className={`h-4 w-4 sm:h-5 sm:w-5 shrink-0 ${
                      alert.severity === "error" ? "text-destructive" : "text-warning"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-sm sm:text-base">{alert.title}</p>
                    <p className="text-xs sm:text-sm text-muted-foreground">{alert.message}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        );

      case "kpis":
        if (visibleKpiCards.length === 0) return null;
        return (
          <div key="kpis" className={`grid gap-3 sm:gap-4 ${kpiGridCols}`}>
            {visibleKpiCards}
          </div>
        );

      case "period_summary":
        return (
          <Card key="period_summary">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base sm:text-lg">
                  {t("dashboard.periodFilter")}
                </CardTitle>
                <Filter className="h-5 w-5 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent>
              <Select value={filterPeriod} onValueChange={setFilterPeriod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">{t("dashboard.last7days")}</SelectItem>
                  <SelectItem value="14">{t("dashboard.last14days")}</SelectItem>
                  <SelectItem value="30">{t("dashboard.last30days")}</SelectItem>
                  <SelectItem value="90">{t("dashboard.last3months")}</SelectItem>
                  <SelectItem value="180">{t("dashboard.last6months")}</SelectItem>
                  <SelectItem value="365">{t("dashboard.thisYearLabel")}</SelectItem>
                </SelectContent>
              </Select>

              <div className="mt-4 p-3 sm:p-4 rounded-lg bg-muted/50 border">
                <p className="text-sm font-medium text-muted-foreground mb-2">
                  {t("dashboard.periodSummary")} - {getPeriodLabel(filterPeriod)}
                </p>
                <div className="grid grid-cols-3 gap-2 sm:gap-4 text-center">
                  <div>
                    <p className="text-sm sm:text-lg font-bold text-accent tabular-nums">
                      {periodTotalIncome.toFixed(0)}
                    </p>
                    <p className="text-xs text-muted-foreground">{t("dashboard.revenue")}</p>
                  </div>
                  <div>
                    <p className="text-sm sm:text-lg font-bold text-destructive tabular-nums">
                      {periodTotalExpenses.toFixed(0)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("dashboard.expensesLabel")}
                    </p>
                  </div>
                  <div>
                    <p
                      className={`text-sm sm:text-lg font-bold tabular-nums ${
                        periodTotalIncome - periodTotalExpenses >= 0
                          ? "text-accent"
                          : "text-destructive"
                      }`}
                    >
                      {(periodTotalIncome - periodTotalExpenses).toFixed(0)}
                    </p>
                    <p className="text-xs text-muted-foreground">{t("dashboard.profit")}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        );

      case "charts_comparison":
        return (
          <div key="charts_comparison" className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm sm:text-base">
                  {t("dashboard.evolution")} - {getPeriodLabel(filterPeriod)}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-2 sm:p-6 pt-0">
                <ResponsiveContainer width="100%" height={250}>
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="date" className="text-xs" tick={{ fontSize: 10 }} />
                    <YAxis className="text-xs" tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line
                      type="monotone"
                      dataKey="recettes"
                      stroke="hsl(var(--accent))"
                      strokeWidth={2}
                      name={t("dashboard.revenue")}
                    />
                    <Line
                      type="monotone"
                      dataKey="dépenses"
                      stroke="hsl(var(--destructive))"
                      strokeWidth={2}
                      name={t("dashboard.expensesLabel")}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm sm:text-base">
                  {t("dashboard.expensesByCategory")}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-2 sm:p-6 pt-0">
                {expenseByCategoryData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie
                        data={expenseByCategoryData}
                        cx="50%"
                        cy="50%"
                        innerRadius={40}
                        outerRadius={80}
                        paddingAngle={2}
                        dataKey="value"
                        nameKey="label"
                        label={({ payload, percent }) =>
                          `${(payload as CategorySlice | undefined)?.label ?? ""} (${(
                            percent * 100
                          ).toFixed(0)}%)`
                        }
                        labelLine={true}
                      >
                        {expenseByCategoryData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={getCategoryColor(entry.name)} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: number) => `${value.toFixed(0)} CFA`} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-[250px] text-muted-foreground">
                    {t("dashboard.noDataPeriod")}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        );

      case "monthly_revenue":
        return (
          <Card key="monthly_revenue">
            <CardHeader>
              <CardTitle className="text-sm sm:text-base">
                {t("dashboard.monthlyRevenue")}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-2 sm:p-6 pt-0">
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={monthlyRevenueData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="month" className="text-xs" tick={{ fontSize: 10 }} />
                  <YAxis className="text-xs" tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(value: number) => `${value.toFixed(0)} CFA`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="revenus"
                    fill="hsl(var(--accent))"
                    name={t("dashboard.revenue")}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="dépenses"
                    fill="hsl(var(--destructive))"
                    name={t("dashboard.expensesLabel")}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="bénéfice"
                    fill="hsl(var(--primary))"
                    name={t("dashboard.profit")}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        );

      case "daily_report":
        return (
          <Card key="daily_report">
            <CardHeader>
              <CardTitle className="text-sm sm:text-base">
                {t("dashboard.dailyReport")} - {getPeriodLabel(filterPeriod)}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3 max-h-[500px] overflow-y-auto">
                {dailyReport.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">
                    {t("dashboard.noDataPeriod")}
                  </p>
                ) : (
                  dailyReport.map((day) => (
                    <div
                      key={day.date}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between p-3 sm:p-4 rounded-lg border ${
                        day.dépenses > day.recettes
                          ? "bg-destructive/5 border-destructive/20"
                          : "bg-accent/5 border-accent/20"
                      }`}
                    >
                      <div className="flex-1">
                        <p className="font-semibold text-foreground text-sm sm:text-base">
                          {format(parseISO(day.date), "EEEE dd MMMM yyyy", {
                            locale: dateFnsLocale,
                          })}
                        </p>
                        <div className="flex gap-3 sm:gap-4 mt-1 text-xs sm:text-sm tabular-nums">
                          <span className="text-accent">
                            {t("dashboard.revenue")}: {day.recettes.toFixed(0)}
                          </span>
                          <span className="text-destructive">
                            {t("dashboard.expensesLabel")}: {day.dépenses.toFixed(0)}
                          </span>
                        </div>
                      </div>
                      <div
                        className={`text-base sm:text-lg font-bold mt-1 sm:mt-0 tabular-nums ${
                          day.net >= 0 ? "text-accent" : "text-destructive"
                        }`}
                      >
                        {day.net >= 0 ? "+" : ""}
                        {day.net.toFixed(0)} CFA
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

  const renderedSections = visibleSections.map((id) => renderSection(id)).filter(Boolean);

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("dashboard.title")}
        description={t("seo.dashboard")}
        path="/"
      />
      {dashboardError && (
        <Card role="alert" className="border-destructive/40">
          <CardContent className="p-4 text-sm text-destructive">{dashboardError}</CardContent>
        </Card>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">{t("dashboard.title")}</h1>
          <p className="text-muted-foreground text-sm sm:text-base">{t("dashboard.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthlyReportExportDialog includeDriverFilter />
          <DashboardCustomizer
            variant="admin"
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

      {/* Detail Dialog */}
      <Dialog open={detailDialogOpen} onOpenChange={setDetailDialogOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detailData?.title}</DialogTitle>
          </DialogHeader>
          {detailData && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground text-center font-medium">
                {detailData.period}
              </p>
              <div className="p-4 rounded-lg bg-accent/10 border border-accent/20">
                <p className="text-sm text-muted-foreground">{t("dashboard.turnover")}</p>
                <p className="text-2xl font-bold text-accent tabular-nums">
                  {detailData.revenue.toFixed(0)} CFA
                </p>
              </div>
              <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20">
                <p className="text-sm text-muted-foreground mb-3">
                  {t("dashboard.expensesByType")}
                </p>
                {detailData.expenses.length > 0 ? (
                  <div className="space-y-2">
                    {detailData.expenses.map((exp, idx) => (
                      <div key={idx} className="flex justify-between items-center">
                        <span className="text-sm">{exp.label}</span>
                        <span className="font-medium text-destructive tabular-nums">
                          {exp.amount.toFixed(0)} CFA
                        </span>
                      </div>
                    ))}
                    <div className="border-t border-destructive/20 pt-2 mt-2">
                      <div className="flex justify-between items-center font-bold">
                        <span>{t("dashboard.totalExpenses")}</span>
                        <span className="text-destructive tabular-nums">
                          {detailData.totalExpenses.toFixed(0)} CFA
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("dashboard.noExpenses")}</p>
                )}
              </div>
              <div className="p-4 rounded-lg bg-muted">
                <p className="text-sm text-muted-foreground">{t("dashboard.ratioLabel")}</p>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 h-2 bg-background rounded-full overflow-hidden">
                    <div
                      className={`h-full ${
                        detailData.expensePercentage > 80
                          ? "bg-destructive"
                          : detailData.expensePercentage > 50
                            ? "bg-warning"
                            : "bg-accent"
                      }`}
                      style={{ width: `${Math.min(detailData.expensePercentage, 100)}%` }}
                    />
                  </div>
                  <span className="font-bold text-sm tabular-nums">
                    {detailData.expensePercentage.toFixed(1)}%
                  </span>
                </div>
              </div>
              <div
                className={`p-4 rounded-lg ${
                  detailData.profit >= 0
                    ? "bg-accent/10 border border-accent/20"
                    : "bg-destructive/10 border border-destructive/20"
                }`}
              >
                <p className="text-sm text-muted-foreground">{t("dashboard.profit")}</p>
                <p
                  className={`text-2xl font-bold tabular-nums ${
                    detailData.profit >= 0 ? "text-accent" : "text-destructive"
                  }`}
                >
                  {detailData.profit >= 0 ? "+" : ""}
                  {detailData.profit.toFixed(0)} CFA
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboard;
