/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { Plus, Pencil, Trash2, TrendingDown } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format, parseISO } from "date-fns";
import ConfirmDialog from "@/components/ConfirmDialog";
import { expenseSchema, getValidationErrors, devLog } from "@/lib/validations";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "@/lib/i18n";
import { ExportButtons } from "@/components/ExportButtons";
import { PageSEO } from "@/components/PageSEO";
import {
  exportToPDF,
  exportToCSV,
  formatExpenseForExport,
  getDateRangeForPeriod,
  type PeriodFilter,
} from "@/lib/exportUtils";

interface Expense {
  id: string;
  date: string;
  category: string;
  amount: number;
  description?: string | null;
  vehicle_id?: string | null;
}

interface Vehicle {
  id: string;
  model: string;
  plate_number: string;
  fleet_id?: string | null;
}

const Expenses = () => {
  const { user } = useAuth();
  const { companyId, fleetId } = useTenant();
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.language);
  const { addPendingChange } = usePendingSync();

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("month");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    date: format(new Date(), "yyyy-MM-dd"),
    category: "fuel",
    amount: "",
    description: "",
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

  const fetchExpenses = useCallback(async () => {
    if (!user || !companyId) { setExpenses([]); setLoading(false); return; }
    let query = (supabase as any)
      .from("expenses")
      .select("id, date, category, amount, description, vehicle_id")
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
      devLog.error("Error fetching expenses:", error);
      toast({
        title: t("common.error"),
        description: t("expenses.loadError"),
        variant: "destructive",
      });
    } else {
      let filteredData = (data || []) as Expense[];
      if (vehicleFilter) {
        filteredData = filteredData.filter((e) => e.vehicle_id === vehicleFilter);
      }
      setExpenses(filteredData);
    }
    setLoading(false);
  }, [user, companyId, fleetId, startDate, endDate, vehicleFilter, toast, t]);

  useEffect(() => {
    void fetchVehicles();
  }, [fetchVehicles]);

  useEffect(() => {
    void fetchExpenses();
  }, [fetchExpenses]);

  const getVehicleName = (vehicleId?: string | null) => {
    if (!vehicleId) return "-";
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    return vehicle ? `${vehicle.model} (${vehicle.plate_number})` : "-";
  };

  const categoryLabels = useMemo<Record<string, string>>(
    () => ({
      fuel: t("expenses.fuel"),
      Carburant: t("expenses.fuel"),
      maintenance: t("expenses.maintenance"),
      Entretien: t("expenses.maintenance"),
      insurance: t("expenses.insurance"),
      Assurance: t("expenses.insurance"),
      parking: t("expenses.parking"),
      tolls: t("expenses.tolls"),
      yango: t("expenses.yango"),
      "Recharge Yango": t("expenses.yango"),
      other: t("expenses.other"),
      Autre: t("expenses.other"),
    }),
    [t]
  );

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingExpense(null);
    setErrors([]);
    setFormData({
      date: format(new Date(), "yyyy-MM-dd"),
      category: "fuel",
      amount: "",
      description: "",
      vehicle_id: "",
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors([]);
    if (!user || !companyId) return;

    const validation = expenseSchema.safeParse(formData);
    if (!validation.success) {
      setErrors(getValidationErrors(validation));
      return;
    }

    const payload = {
      company_id: companyId,
      fleet_id: vehicles.find((vehicle) => vehicle.id === formData.vehicle_id)?.fleet_id ?? fleetId,
      date: formData.date,
      category: formData.category,
      amount: parseFloat(formData.amount),
      description: formData.description || null,
      vehicle_id: formData.vehicle_id || null,
    };

    if (!navigator.onLine) {
      if (editingExpense) {
        addPendingChange("expenses", "update", { id: editingExpense.id, ...payload });
        setExpenses((prev) =>
          prev.map((item) => (item.id === editingExpense.id ? { ...item, ...payload } : item))
        );
      } else {
        const localId = `offline-${Date.now()}`;
        addPendingChange("expenses", "insert", { user_id: user.id, ...payload });
        setExpenses((prev) => [{ id: localId, ...payload }, ...prev]);
      }
      toast({
        title: t("pwa.offline"),
        description: t("pwa.queuedForSync"),
      });
      handleCloseDialog();
      return;
    }

    if (editingExpense) {
      const { error } = await (supabase as any).from("expenses")
        .update(payload)
        .eq("id", editingExpense.id);

      if (error) {
        devLog.error("Error updating expense:", error);
        toast({
          title: t("common.error"),
          description: t("expenses.updateError"),
          variant: "destructive",
        });
      } else {
        toast({
          title: t("common.success"),
          description: t("expenses.expenseUpdated"),
        });
        void fetchExpenses();
        handleCloseDialog();
      }
    } else {
      const { error } = await (supabase as any).from("expenses").insert({
        user_id: user.id,
        ...payload,
      });

      if (error) {
        devLog.error("Error creating expense:", error);
        toast({
          title: t("common.error"),
          description: t("expenses.addError"),
          variant: "destructive",
        });
      } else {
        toast({
          title: t("common.success"),
          description: t("expenses.expenseAdded"),
        });
        void fetchExpenses();
        handleCloseDialog();
      }
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;

    if (!navigator.onLine) {
      addPendingChange("expenses", "delete", { id: deleteId });
      setExpenses((prev) => prev.filter((item) => item.id !== deleteId));
      toast({
        title: t("pwa.offline"),
        description: t("pwa.queuedForSync"),
      });
      setDeleteId(null);
      return;
    }

    const { error } = await (supabase as any).from("expenses").delete().eq("id", deleteId);

    if (error) {
      devLog.error("Error deleting expense:", error);
      toast({
        title: t("common.error"),
        description: t("expenses.deleteError"),
        variant: "destructive",
      });
    } else {
      toast({
        title: t("common.success"),
        description: t("expenses.expenseDeleted"),
      });
      void fetchExpenses();
    }
    setDeleteId(null);
  };

  const handleEdit = (expense: Expense) => {
    setEditingExpense(expense);
    setFormData({
      date: expense.date,
      category: expense.category,
      amount: expense.amount.toString(),
      description: expense.description || "",
      vehicle_id: expense.vehicle_id || "",
    });
    setErrors([]);
    setDialogOpen(true);
  };

  const totalAmount = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  const categoryTotals = expenses.reduce((acc, expense) => {
    acc[expense.category] = (acc[expense.category] || 0) + Number(expense.amount);
    return acc;
  }, {} as Record<string, number>);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  const handleExportPDF = () => {
    const range = getDateRangeForPeriod(periodFilter, startDate, endDate);
    const data = formatExpenseForExport(expenses, vehicles, range, lang);
    exportToPDF(data, `${lang === "en" ? "expenses" : "depenses"}_${format(new Date(), "yyyy-MM-dd")}`, lang);
  };

  const handleExportCSV = () => {
    const range = getDateRangeForPeriod(periodFilter, startDate, endDate);
    const data = formatExpenseForExport(expenses, vehicles, range, lang);
    exportToCSV(data, `${lang === "en" ? "expenses" : "depenses"}_${format(new Date(), "yyyy-MM-dd")}`, lang);
  };

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("expenses.title")}
        description={t("seo.expenses")}
        path="/expenses"
      />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">{t("expenses.title")}</h1>
          <p className="text-muted-foreground">{t("expenses.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <ExportButtons
            onExportPDF={handleExportPDF}
            onExportCSV={handleExportCSV}
            disabled={expenses.length === 0}
          />
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => { setEditingExpense(null); setErrors([]); }}>
                <Plus className="mr-2 h-4 w-4" />
                {t("expenses.addExpense")}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {editingExpense ? t("expenses.editExpense") : t("expenses.newExpense")}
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
                  <Label htmlFor="category">{t("expenses.category")}</Label>
                  <Select
                    value={formData.category}
                    onValueChange={(value) => setFormData({ ...formData, category: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="fuel">{t("expenses.fuel")}</SelectItem>
                      <SelectItem value="maintenance">{t("expenses.maintenance")}</SelectItem>
                      <SelectItem value="insurance">{t("expenses.insurance")}</SelectItem>
                      <SelectItem value="parking">{t("expenses.parking")}</SelectItem>
                      <SelectItem value="tolls">{t("expenses.tolls")}</SelectItem>
                      <SelectItem value="yango">{t("expenses.yango")}</SelectItem>
                      <SelectItem value="other">{t("expenses.other")}</SelectItem>
                    </SelectContent>
                  </Select>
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
                  <Label htmlFor="description">{t("common.description")} ({t("common.optional")})</Label>
                  <Input
                    id="description"
                    placeholder={t("expenses.detailsPlaceholder")}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    maxLength={500}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="vehicle">{t("common.vehicle")} ({t("common.optional")})</Label>
                  <Select
                    value={formData.vehicle_id || "none"}
                    onValueChange={(value) =>
                      setFormData({ ...formData, vehicle_id: value === "none" ? "" : value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("common.noVehicle")} />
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
                    {editingExpense ? t("common.edit") : t("common.add")}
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

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("expenses.totalExpenses")}
            </CardTitle>
            <TrendingDown className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{totalAmount.toFixed(0)} CFA</div>
            <p className="text-xs text-muted-foreground">
              {expenses.length} {t("expenses.expensesRecorded")}
            </p>
          </CardContent>
        </Card>

        {Object.entries(categoryTotals)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 2)
          .map(([category, amount]) => (
            <Card key={category}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {categoryLabels[category] || category}
                </CardTitle>
                <TrendingDown className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-foreground">{amount.toFixed(0)} CFA</div>
                <p className="text-xs text-muted-foreground">
                  {totalAmount > 0 ? ((amount / totalAmount) * 100).toFixed(0) : 0}% {t("expenses.ofTotal")}
                </p>
              </CardContent>
            </Card>
          ))}
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("common.date")}</TableHead>
                  <TableHead>{t("expenses.category")}</TableHead>
                  <TableHead>{t("common.vehicle")}</TableHead>
                  <TableHead>{t("common.description")}</TableHead>
                  <TableHead className="text-right">{t("common.amount")}</TableHead>
                  <TableHead className="text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {expenses.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                      {t("expenses.noExpenses")}
                    </TableCell>
                  </TableRow>
                ) : (
                  expenses.map((expense) => (
                    <TableRow key={expense.id}>
                      <TableCell>{format(parseISO(expense.date), "dd/MM/yyyy")}</TableCell>
                      <TableCell>{categoryLabels[expense.category] || expense.category}</TableCell>
                      <TableCell>{getVehicleName(expense.vehicle_id)}</TableCell>
                      <TableCell className="max-w-[200px] truncate">{expense.description || "-"}</TableCell>
                      <TableCell className="text-right font-medium text-destructive">
                        {Number(expense.amount).toFixed(0)} CFA
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => handleEdit(expense)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => setDeleteId(expense.id)}>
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
        description={t("expenses.deleteConfirm")}
        onConfirm={handleDelete}
        confirmText={t("common.delete")}
      />
    </div>
  );
};

export default Expenses;