/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useTenant } from "@/lib/tenant";
import { usePendingSync } from "@/hooks/useOfflineCache";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Pencil, Trash2, TrendingUp } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format, parseISO } from "date-fns";
import ConfirmDialog from "@/components/ConfirmDialog";
import { incomeSchema, getValidationErrors, devLog } from "@/lib/validations";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "@/lib/i18n";
import { ExportButtons } from "@/components/ExportButtons";
import { PageSEO } from "@/components/PageSEO";
import {
  exportToPDF,
  exportToCSV,
  formatIncomeForExport,
  getDateRangeForPeriod,
  type PeriodFilter,
} from "@/lib/exportUtils";

interface Income {
  id: string;
  date: string;
  amount: number;
  payment_method: string;
  notes?: string | null;
  vehicle_id?: string | null;
}

interface Vehicle {
  id: string;
  model: string;
  plate_number: string;
  fleet_id?: string | null;
}

const Incomes = () => {
  const { user } = useAuth();
  const { companyId, fleetId } = useTenant();
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.language);
  const { addPendingChange } = usePendingSync();

  const [incomes, setIncomes] = useState<Income[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState<Income | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("month");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    date: format(new Date(), "yyyy-MM-dd"),
    amount: "",
    payment_method: "cash",
    notes: "",
    vehicle_id: "",
  });

  useEffect(() => {
    if (periodFilter !== "custom") {
      const range = getDateRangeForPeriod(periodFilter);
      setStartDate(format(range.start, "yyyy-MM-dd"));
      setEndDate(format(range.end, "yyyy-MM-dd"));
    }
  }, [periodFilter]);

  const fetchVehicles = useCallback(async () => {
    if (!user || !companyId) return;
    let query = (supabase as any).from("vehicles").select("id, model, plate_number, fleet_id").eq("company_id", companyId);
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data } = await query;
    setVehicles(data || []);
  }, [user, companyId, fleetId]);

  const fetchIncomes = useCallback(async () => {
    if (!user || !companyId) { setIncomes([]); setLoading(false); return; }
    let query = (supabase as any)
      .from("incomes")
      .select("id, date, amount, payment_method, notes, vehicle_id")
      .eq("company_id", companyId)
      .order("date", { ascending: false });
    if (fleetId) query = query.eq("fleet_id", fleetId);

    if (startDate) {
      query = query.gte("date", startDate);
    }
    if (endDate) {
      query = query.lte("date", endDate);
    }

    const { data, error } = await query;

    if (error) {
      devLog.error("Error fetching incomes:", error);
      toast({
        title: t("common.error"),
        description: t("incomes.noIncomes"),
        variant: "destructive",
      });
    } else {
      let filteredData = (data || []) as Income[];
      if (vehicleFilter) {
        filteredData = filteredData.filter((i) => i.vehicle_id === vehicleFilter);
      }
      setIncomes(filteredData);
    }
    setLoading(false);
  }, [user, companyId, fleetId, startDate, endDate, vehicleFilter, toast, t]);

  useEffect(() => {
    void fetchVehicles();
  }, [fetchVehicles]);

  useEffect(() => {
    void fetchIncomes();
  }, [fetchIncomes]);

  const getVehicleName = (vehicleId?: string | null) => {
    if (!vehicleId) return "-";
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    return vehicle ? `${vehicle.model} (${vehicle.plate_number})` : "-";
  };

  const paymentMethodLabels: Record<string, string> = {
    cash: t("incomes.cash"),
    card: t("incomes.card"),
    app: t("incomes.app"),
    mobile_money: t("incomes.mobileMoney"),
    other: t("incomes.other"),
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingIncome(null);
    setErrors([]);
    setFormData({
      date: format(new Date(), "yyyy-MM-dd"),
      amount: "",
      payment_method: "cash",
      notes: "",
      vehicle_id: "",
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors([]);
    if (!user || !companyId) return;

    const validation = incomeSchema.safeParse(formData);
    if (!validation.success) {
      setErrors(getValidationErrors(validation));
      return;
    }

    const payload = {
      company_id: companyId,
      fleet_id: vehicles.find((vehicle) => vehicle.id === formData.vehicle_id)?.fleet_id ?? fleetId,
      date: formData.date,
      amount: parseFloat(formData.amount),
      payment_method: formData.payment_method,
      notes: formData.notes || null,
      vehicle_id: formData.vehicle_id || null,
    };

    if (!navigator.onLine) {
      if (editingIncome) {
        addPendingChange("incomes", "update", { id: editingIncome.id, ...payload });
        setIncomes((prev) =>
          prev.map((item) => (item.id === editingIncome.id ? { ...item, ...payload } : item))
        );
      } else {
        const localId = `offline-${Date.now()}`;
        addPendingChange("incomes", "insert", { user_id: user.id, ...payload });
        setIncomes((prev) => [{ id: localId, ...payload }, ...prev]);
      }
      toast({
        title: t("pwa.offline"),
        description: t("pwa.queuedForSync"),
      });
      handleCloseDialog();
      return;
    }

    if (editingIncome) {
      const { error } = await (supabase as any).from("incomes")
        .update(payload)
        .eq("id", editingIncome.id);

      if (error) {
        devLog.error("Error updating income:", error);
        toast({
          title: t("common.error"),
          description: t("common.error"),
          variant: "destructive",
        });
      } else {
        toast({ title: t("common.success"), description: t("incomes.incomeUpdated") });
        void fetchIncomes();
        handleCloseDialog();
      }
    } else {
      const { error } = await (supabase as any).from("incomes").insert({
        user_id: user.id,
        ...payload,
      });

      if (error) {
        devLog.error("Error creating income:", error);
        toast({
          title: t("common.error"),
          description: t("common.error"),
          variant: "destructive",
        });
      } else {
        toast({ title: t("common.success"), description: t("incomes.incomeAdded") });
        void fetchIncomes();
        handleCloseDialog();
      }
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;

    if (!navigator.onLine) {
      addPendingChange("incomes", "delete", { id: deleteId });
      setIncomes((prev) => prev.filter((item) => item.id !== deleteId));
      toast({
        title: t("pwa.offline"),
        description: t("pwa.queuedForSync"),
      });
      setDeleteId(null);
      return;
    }

    const { error } = await (supabase as any).from("incomes").delete().eq("id", deleteId);

    if (error) {
      devLog.error("Error deleting income:", error);
      toast({
        title: t("common.error"),
        description: t("common.error"),
        variant: "destructive",
      });
    } else {
      toast({ title: t("common.success"), description: t("incomes.incomeDeleted") });
      void fetchIncomes();
    }
    setDeleteId(null);
  };

  const handleEdit = (income: Income) => {
    setEditingIncome(income);
    setFormData({
      date: income.date,
      amount: income.amount.toString(),
      payment_method: income.payment_method,
      notes: income.notes || "",
      vehicle_id: income.vehicle_id || "",
    });
    setErrors([]);
    setDialogOpen(true);
  };

  const totalAmount = incomes.reduce((sum, income) => sum + Number(income.amount), 0);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  const handleExportPDF = () => {
    const range = getDateRangeForPeriod(periodFilter, startDate, endDate);
    const data = formatIncomeForExport(incomes, vehicles, range, lang);
    exportToPDF(data, `${lang === "en" ? "incomes" : "recettes"}_${format(new Date(), "yyyy-MM-dd")}`, lang);
  };

  const handleExportCSV = () => {
    const range = getDateRangeForPeriod(periodFilter, startDate, endDate);
    const data = formatIncomeForExport(incomes, vehicles, range, lang);
    exportToCSV(data, `${lang === "en" ? "incomes" : "recettes"}_${format(new Date(), "yyyy-MM-dd")}`, lang);
  };

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("incomes.title")}
        description={t("seo.incomes")}
        path="/incomes"
      />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">{t("incomes.title")}</h1>
          <p className="text-muted-foreground">{t("incomes.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <ExportButtons
            onExportPDF={handleExportPDF}
            onExportCSV={handleExportCSV}
            disabled={incomes.length === 0}
          />
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => { setEditingIncome(null); setErrors([]); }}>
                <Plus className="mr-2 h-4 w-4" />
                {t("incomes.addIncome")}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {editingIncome ? t("incomes.editIncome") : t("incomes.newIncome")}
                </DialogTitle>
              </DialogHeader>
              {errors.length > 0 && (
                <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  <ul className="list-inside list-disc space-y-1">
                    {errors.map((error, index) => (
                      <li key={index}>{error}</li>
                    ))}
                  </ul>
                </div>
              )}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="date">{t("common.date")}</Label>
                  <Input
                    id="date"
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="amount">{t("common.amount")} (CFA)</Label>
                  <Input
                    id="amount"
                    type="number"
                    step="1"
                    placeholder="0"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="payment">{t("incomes.paymentMethod")}</Label>
                  <Select
                    value={formData.payment_method}
                    onValueChange={(value) => setFormData({ ...formData, payment_method: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">{t("incomes.cash")}</SelectItem>
                      <SelectItem value="card">{t("incomes.card")}</SelectItem>
                      <SelectItem value="app">{t("incomes.app")}</SelectItem>
                      <SelectItem value="mobile_money">{t("incomes.mobileMoney")}</SelectItem>
                      <SelectItem value="other">{t("incomes.other")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="notes">{t("common.notes")}</Label>
                  <Input
                    id="notes"
                    placeholder={t("common.notes")}
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    maxLength={500}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="vehicle">{t("common.vehicle")}</Label>
                  <Select
                    value={formData.vehicle_id || "none"}
                    onValueChange={(value) =>
                      setFormData({ ...formData, vehicle_id: value === "none" ? "" : value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("common.vehicle")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("common.noVehicle")}</SelectItem>
                      {vehicles.map((vehicle) => (
                        <SelectItem key={vehicle.id} value={vehicle.id}>
                          {vehicle.model} - {vehicle.plate_number}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" className="flex-1">
                    {editingIncome ? t("common.edit") : t("common.add")}
                  </Button>
                  <Button type="button" variant="outline" onClick={handleCloseDialog} className="flex-1">
                    {t("common.cancel")}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t("common.filters")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div>
              <Label>{t("common.period")}</Label>
              <Select
                value={periodFilter}
                onValueChange={(value) => setPeriodFilter(value as PeriodFilter)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="today">{t("common.today")}</SelectItem>
                  <SelectItem value="week">{t("common.thisWeek")}</SelectItem>
                  <SelectItem value="month">{t("common.thisMonth")}</SelectItem>
                  <SelectItem value="year">{t("common.thisYear")}</SelectItem>
                  <SelectItem value="custom">{t("common.custom")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="startDate">{t("common.startDate")}</Label>
              <Input
                id="startDate"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPeriodFilter("custom");
                }}
              />
            </div>
            <div>
              <Label htmlFor="endDate">{t("common.endDate")}</Label>
              <Input
                id="endDate"
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPeriodFilter("custom");
                }}
              />
            </div>
            <div>
              <Label htmlFor="vehicleFilter">{t("common.vehicle")}</Label>
              <Select
                value={vehicleFilter || "all"}
                onValueChange={(value) => setVehicleFilter(value === "all" ? "" : value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("common.allVehicles")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("common.allVehicles")}</SelectItem>
                  {vehicles.map((vehicle) => (
                    <SelectItem key={vehicle.id} value={vehicle.id}>
                      {vehicle.model} - {vehicle.plate_number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button
                variant="outline"
                onClick={() => {
                  setPeriodFilter("month");
                  setVehicleFilter("");
                }}
              >
                {t("common.reset")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("incomes.totalIncomes")}
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-accent" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-accent">{totalAmount.toFixed(0)} CFA</div>
            <p className="text-xs text-muted-foreground">
              {incomes.length} {t("incomes.ridesRecorded")}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("incomes.payments")}
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-secondary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{incomes.length}</div>
            <p className="text-xs text-muted-foreground">
              {t("incomes.averagePerRide")}:{" "}
              {incomes.length > 0 ? (totalAmount / incomes.length).toFixed(0) : "0"} CFA
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("common.date")}</TableHead>
                  <TableHead className="text-right">{t("common.amount")}</TableHead>
                  <TableHead>{t("common.vehicle")}</TableHead>
                  <TableHead>{t("incomes.paymentMethod")}</TableHead>
                  <TableHead>{t("common.notes")}</TableHead>
                  <TableHead className="text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {incomes.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                      {t("incomes.noIncomes")}
                    </TableCell>
                  </TableRow>
                ) : (
                  incomes.map((income) => (
                    <TableRow key={income.id}>
                      <TableCell>{format(parseISO(income.date), "dd/MM/yyyy")}</TableCell>
                      <TableCell className="text-right font-medium text-accent">
                        {Number(income.amount).toFixed(0)} CFA
                      </TableCell>
                      <TableCell>{getVehicleName(income.vehicle_id)}</TableCell>
                      <TableCell>{paymentMethodLabels[income.payment_method] || income.payment_method}</TableCell>
                      <TableCell>{income.notes || "-"}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="icon" onClick={() => handleEdit(income)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => setDeleteId(income.id)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title={t("common.delete")}
        description={t("incomes.deleteConfirm")}
        onConfirm={handleDelete}
        confirmText={t("common.delete")}
      />
    </div>
  );
};

export default Incomes;
