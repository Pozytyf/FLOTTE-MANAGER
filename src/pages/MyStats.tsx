import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { TrendingUp, MapPin, Target } from "lucide-react";
import { format, startOfMonth, startOfWeek } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import { PageSEO } from "@/components/PageSEO";
import { MonthlyReportExportDialog } from "@/components/MonthlyReportExportDialog";
import { normalizeLanguage } from "@/lib/i18n";

const MyStats = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const dateFnsLocale = normalizeLanguage(i18n.language) === "fr" ? fr : enUS;
  const [stats, setStats] = useState({
    todayRevenue: 0,
    weekRevenue: 0,
    monthRevenue: 0,
    totalKm: 0,
    shiftCount: 0,
    avgPerShift: 0,
    performancePercent: 0,
  });
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    if (!user) return;
    const today = new Date();
    const todayStr = format(today, "yyyy-MM-dd");
    const weekStart = startOfWeek(today, { locale: dateFnsLocale });
    const monthStart = startOfMonth(today);

    const { data: shifts } = await supabase
      .from("shifts")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "completed")
      .gte("created_at", monthStart.toISOString());

    const todayShifts = (shifts || []).filter(
      (s) => s.end_time && format(new Date(s.end_time), "yyyy-MM-dd") === todayStr
    );
    const weekShifts = (shifts || []).filter(
      (s) => s.end_time && new Date(s.end_time) >= weekStart
    );

    const todayRevenue = todayShifts.reduce((sum, s) => sum + Number(s.total_revenue), 0);
    const weekRevenue = weekShifts.reduce((sum, s) => sum + Number(s.total_revenue), 0);
    const monthRevenue = (shifts || []).reduce((sum, s) => sum + Number(s.total_revenue), 0);
    const totalKm = (shifts || []).reduce((sum, s) => sum + ((s.end_mileage || 0) - s.start_mileage), 0);
    const shiftCount = (shifts || []).length;
    const avgPerShift = shiftCount > 0 ? monthRevenue / shiftCount : 0;
    const performancePercent = Math.min(100, (avgPerShift / 150000) * 100);

    setStats({ todayRevenue, weekRevenue, monthRevenue, totalKm, shiftCount, avgPerShift, performancePercent });
    setLoading(false);
  }, [user, dateFnsLocale]);

  useEffect(() => {
    if (user) {
      void fetchStats();
    }
  }, [user, fetchStats]);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  const performanceLevel = stats.performancePercent >= 80 ? "excellent" : stats.performancePercent >= 50 ? "average" : "poor";

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("myStats.title")}
        description={t("seo.myStats")}
        path="/my-stats"
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">{t("myStats.title")}</h1>
          <p className="text-muted-foreground">{t("myStats.subtitle")}</p>
        </div>
        <MonthlyReportExportDialog defaultDriverLabel={user?.email ?? undefined} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">{t("myStats.today")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-accent" />
              <span className="text-2xl font-bold">{stats.todayRevenue.toLocaleString()} CFA</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">{t("myStats.thisWeek")}</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-2xl font-bold">{stats.weekRevenue.toLocaleString()} CFA</span>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">{t("myStats.thisMonth")}</CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-2xl font-bold text-accent">{stats.monthRevenue.toLocaleString()} CFA</span>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">{t("myStats.kmDriven")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-primary" />
              <span className="text-2xl font-bold">{stats.totalKm.toLocaleString()}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5" />
            {t("myStats.performanceLevel")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{t("myStats.avgPerShift")}</span>
            <span className="font-semibold">{stats.avgPerShift.toLocaleString()} CFA</span>
          </div>
          <Progress value={stats.performancePercent} className="h-4" />
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              {t("myStats.shiftsThisMonth", { count: stats.shiftCount })}
            </span>
            <Badge
              className={
                performanceLevel === "excellent"
                  ? "bg-accent"
                  : performanceLevel === "average"
                    ? "bg-warning"
                    : "bg-destructive"
              }
            >
              {performanceLevel === "excellent"
                ? t("myStats.excellent")
                : performanceLevel === "average"
                  ? t("myStats.average")
                  : t("myStats.needsImprovement")}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default MyStats;
