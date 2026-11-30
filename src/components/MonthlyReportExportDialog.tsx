import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { endOfMonth, format, parse, startOfMonth, subMonths } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import { FileDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { exportMonthlyActivityPDF } from "@/lib/exportUtils";
import { normalizeLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface DriverOption {
  id: string;
  first_name: string;
  last_name: string;
  assigned_vehicle_id: string | null;
}

interface MonthlyReportExportDialogProps {
  includeDriverFilter?: boolean;
  defaultDriverLabel?: string;
  buttonVariant?: "default" | "outline" | "secondary";
}

export const MonthlyReportExportDialog = ({
  includeDriverFilter = false,
  defaultDriverLabel,
  buttonVariant = "outline",
}: MonthlyReportExportDialogProps) => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const lang = normalizeLanguage(i18n.language);
  const dateFnsLocale = lang === "fr" ? fr : enUS;

  const [open, setOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => format(new Date(), "yyyy-MM"));
  const [selectedDriverId, setSelectedDriverId] = useState<string>("all");
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [exporting, setExporting] = useState(false);

  const monthOptions = useMemo(() => {
    const today = new Date();
    return Array.from({ length: 12 }, (_, idx) => {
      const m = subMonths(today, idx);
      return {
        value: format(m, "yyyy-MM"),
        label: format(m, "MMMM yyyy", { locale: dateFnsLocale }),
      };
    });
  }, [dateFnsLocale]);

  useEffect(() => {
    if (!open || !includeDriverFilter || !user) return;
    let active = true;
    const loadDrivers = async () => {
      const { data } = await supabase
        .from("drivers")
        .select("id, first_name, last_name, assigned_vehicle_id")
        .eq("user_id", user.id)
        .order("first_name", { ascending: true });
      if (active && data) {
        setDrivers(data);
      }
    };
    void loadDrivers();
    return () => {
      active = false;
    };
  }, [open, includeDriverFilter, user]);

  const handleExport = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const refDate = parse(selectedMonth, "yyyy-MM", new Date());
      const mStart = startOfMonth(refDate);
      const mEnd = endOfMonth(refDate);
      const mStartStr = format(mStart, "yyyy-MM-dd");
      const mEndStr = format(mEnd, "yyyy-MM-dd");
      const nextMonthStartIso = new Date(
        mStart.getFullYear(),
        mStart.getMonth() + 1,
        1,
      ).toISOString();

      const [{ data: shiftsData }, { data: incomesData }, { data: expensesData }, { data: vehiclesData }] =
        await Promise.all([
          supabase
            .from("shifts")
            .select(
              "id, start_time, end_time, start_mileage, end_mileage, total_revenue, fuel_cost, status, vehicle_id, driver_id, notes",
            )
            .eq("user_id", user.id)
            .gte("start_time", mStart.toISOString())
            .lt("start_time", nextMonthStartIso),
          supabase
            .from("incomes")
            .select("id, date, amount, payment_method, vehicle_id, shift_id, notes")
            .eq("user_id", user.id)
            .gte("date", mStartStr)
            .lte("date", mEndStr),
          supabase
            .from("expenses")
            .select("id, date, amount, category, vehicle_id, shift_id, description")
            .eq("user_id", user.id)
            .gte("date", mStartStr)
            .lte("date", mEndStr),
          supabase
            .from("vehicles")
            .select("id, model, plate_number")
            .eq("user_id", user.id),
        ]);

      let shifts = shiftsData || [];
      let incomes = incomesData || [];
      let expenses = expensesData || [];
      let resolvedDriverLabel = defaultDriverLabel;

      if (includeDriverFilter && selectedDriverId !== "all") {
        const chosen = drivers.find((d) => d.id === selectedDriverId);
        if (chosen) {
          resolvedDriverLabel = `${chosen.first_name} ${chosen.last_name}`;
          shifts = shifts.filter((s) => s.driver_id === chosen.id);
          const driverShiftIds = new Set(shifts.map((s) => s.id));
          incomes = incomes.filter(
            (inc) =>
              (inc.shift_id && driverShiftIds.has(inc.shift_id)) ||
              (chosen.assigned_vehicle_id && inc.vehicle_id === chosen.assigned_vehicle_id),
          );
          expenses = expenses.filter(
            (exp) =>
              (exp.shift_id && driverShiftIds.has(exp.shift_id)) ||
              (chosen.assigned_vehicle_id && exp.vehicle_id === chosen.assigned_vehicle_id),
          );
        }
      }

      const monthLabel =
        monthOptions.find((m) => m.value === selectedMonth)?.label || selectedMonth;

      exportMonthlyActivityPDF({
        month: selectedMonth,
        monthLabel,
        ownerLabel: user.email ?? undefined,
        driverLabel: resolvedDriverLabel,
        shifts,
        incomes,
        expenses,
        vehicles: vehiclesData || [],
        lang,
      });

      toast({
        title: t("common.success"),
        description: t("dashboard.pdfExported"),
      });
      setOpen(false);
    } catch {
      toast({
        title: t("common.error"),
        description: t("dashboard.pdfExportError"),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={buttonVariant} size="sm" className="whitespace-nowrap shrink-0">
          <FileDown className="mr-2 h-4 w-4" />
          {t("dashboard.monthlyReportPdf")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("dashboard.exportMonthlyTitle")}</DialogTitle>
          <DialogDescription>{t("dashboard.exportMonthlyDesc")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="report-month-select">{t("dashboard.selectMonth")}</Label>
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger id="report-month-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {monthOptions.map((m) => (
                  <SelectItem key={m.value} value={m.value} className="capitalize">
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {includeDriverFilter && (
            <div className="space-y-2">
              <Label htmlFor="report-driver-select">{t("dashboard.selectDriverScope")}</Label>
              <Select value={selectedDriverId} onValueChange={setSelectedDriverId}>
                <SelectTrigger id="report-driver-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("dashboard.allDriversScope")}</SelectItem>
                  {drivers.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.first_name} {d.last_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={exporting}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="whitespace-nowrap shrink-0"
          >
            <FileDown className="mr-2 h-4 w-4" />
            {exporting ? t("dashboard.generatingPdf") : t("dashboard.generatePdf")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
