/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useTenant } from "@/lib/tenant";
import { triggerAlertsRefresh } from "@/hooks/useAlerts";
import { usePendingSync } from "@/hooks/useOfflineCache";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, Trash2, Wrench, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import ConfirmDialog from "@/components/ConfirmDialog";
import { maintenanceSchema, getValidationErrors } from "@/lib/validations";
import { useTranslation } from "react-i18next";
import { PageSEO } from "@/components/PageSEO";

interface MaintenanceItem {
  id: string;
  type: string;
  cost: number;
  date: string;
  status: string;
  notes?: string | null;
  vehicle_id?: string | null;
  last_oil_change_km?: number | null;
  oil_change_interval?: number | null;
  next_oil_change_km?: number | null;
}

interface Vehicle {
  id: string;
  model: string;
  plate_number: string;
  fleet_id?: string | null;
  mileage: number;
  next_oil_change?: number | null;
}

const Maintenance = () => {
  const { user } = useAuth();
  const { companyId, fleetId } = useTenant();
  const userId = user?.id ?? null;
  const vehiclesRequestVersion = useRef(0);
  const maintenanceRequestVersion = useRef(0);
  const { toast } = useToast();
  const { t } = useTranslation();
  const { addPendingChange } = usePendingSync();

  const [maintenances, setMaintenances] = useState<MaintenanceItem[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingMaintenance, setEditingMaintenance] = useState<MaintenanceItem | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const [formData, setFormData] = useState({
    type: "",
    cost: "",
    date: format(new Date(), "yyyy-MM-dd"),
    status: "pending",
    notes: "",
    vehicle_id: "",
    last_oil_change_km: "",
    oil_change_interval: "5000",
  });
  const [autoCreateExpense, setAutoCreateExpense] = useState(true);
  const [updateVehicleOilChange, setUpdateVehicleOilChange] = useState(true);

  // Quick complete dialog state
  const [completeTarget, setCompleteTarget] = useState<MaintenanceItem | null>(null);
  const [completeCost, setCompleteCost] = useState("");
  const [completeDate, setCompleteDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [completeLastOilKm, setCompleteLastOilKm] = useState("");
  const [completeInterval, setCompleteInterval] = useState("5000");
  const [completeCreateExpense, setCompleteCreateExpense] = useState(true);
  const [completeUpdateVehicle, setCompleteUpdateVehicle] = useState(true);

  const fetchVehicles = useCallback(async () => {
    if (!userId || !companyId) { setVehicles([]); return; }
    const requestId = ++vehiclesRequestVersion.current;
    let query = (supabase as any).from("vehicles").select("id, model, plate_number, mileage, next_oil_change, fleet_id").eq("company_id", companyId);
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data, error } = await query;
    if (requestId !== vehiclesRequestVersion.current) return;
    if (error) {
      setVehicles([]);
      toast({ title: t("common.error"), description: error.message, variant: "destructive" });
      return;
    }
    setVehicles(data || []);
  }, [userId, companyId, fleetId, toast, t]);

  const fetchMaintenances = useCallback(async () => {
    if (!userId || !companyId) { setMaintenances([]); setLoading(false); return; }
    const requestId = ++maintenanceRequestVersion.current;
    let query = (supabase as any).from("maintenance").select("*").eq("company_id", companyId).order("date", { ascending: false });
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data, error } = await query;
    if (requestId !== maintenanceRequestVersion.current) return;
    if (error) {
      setMaintenances([]);
      toast({ title: t("common.error"), description: t("maintenance.loadError"), variant: "destructive" });
    } else {
      setMaintenances(data || []);
    }
    setLoading(false);
  }, [userId, companyId, fleetId, toast, t]);

  useLayoutEffect(() => {
    vehiclesRequestVersion.current += 1;
    maintenanceRequestVersion.current += 1;
    setMaintenances([]);
    setVehicles([]);
    setDialogOpen(false);
    setEditingMaintenance(null);
    setDeleteId(null);
    setErrors([]);
    setCompleteTarget(null);
    setCompleteCost("");
    setCompleteLastOilKm("");
    setFormData({
      type: "", cost: "", date: format(new Date(), "yyyy-MM-dd"), status: "pending",
      notes: "", vehicle_id: "", last_oil_change_km: "", oil_change_interval: "5000",
    });
    setAutoCreateExpense(true);
    setUpdateVehicleOilChange(true);
    setLoading(Boolean(userId));
    if (userId) { void fetchVehicles(); void fetchMaintenances(); }
    else setLoading(false);
    return () => {
      vehiclesRequestVersion.current += 1;
      maintenanceRequestVersion.current += 1;
    };
  }, [userId, companyId, fetchVehicles, fetchMaintenances]);

  const isOilChangeType = (type: string) =>
    type.toLowerCase().includes("vidange") || type.toLowerCase().includes("oil");

  const applyVehicleDefaults = (vehicleId: string, currentType: string) => {
    const selected = vehicles.find((v) => v.id === vehicleId);
    setFormData((prev) => ({
      ...prev,
      vehicle_id: vehicleId,
      last_oil_change_km:
        isOilChangeType(currentType) && !prev.last_oil_change_km && selected
          ? String(selected.mileage)
          : prev.last_oil_change_km,
    }));
  };

  const syncVehicleOilChange = async (
    vehicleId: string,
    lastOilKm: number | null,
    nextOilKm: number | null
  ) => {
    if (!vehicleId || !nextOilKm) return false;
    const targetVehicle = vehicles.find((v) => v.id === vehicleId);
    const updatePayload: { next_oil_change: number; mileage?: number } = {
      next_oil_change: nextOilKm,
    };
    if (lastOilKm && (!targetVehicle || lastOilKm > targetVehicle.mileage)) {
      updatePayload.mileage = lastOilKm;
    }

    const { error } = await (supabase as any).from("vehicles")
      .update(updatePayload)
      .eq("id", vehicleId)
      .eq("company_id", companyId);

    if (!error) {
      triggerAlertsRefresh();
      return true;
    }
    return false;
  };

  const createLinkedExpense = async (params: {
    cost: number;
    date: string;
    type: string;
    vehicleId?: string | null;
  }) => {
    if (!user || params.cost <= 0) return false;
    const vehicleLabel = params.vehicleId ? getVehicleName(params.vehicleId) : "";
    const description = vehicleLabel && vehicleLabel !== "-"
      ? `Maintenance (${vehicleLabel}): ${params.type}`
      : `Maintenance: ${params.type}`;

    if (!navigator.onLine) {
      addPendingChange("expenses", "insert", {
        user_id: user.id,
      company_id: companyId,
      fleet_id: vehicles.find((vehicle) => vehicle.id === params.vehicleId)?.fleet_id ?? fleetId,
        amount: params.cost,
        category: "maintenance",
        date: params.date,
        description,
        vehicle_id: params.vehicleId || null,
      });
      return true;
    }

    const { error } = await (supabase as any).from("expenses").insert({
      user_id: user.id,
      company_id: companyId,
      fleet_id: vehicles.find((vehicle) => vehicle.id === params.vehicleId)?.fleet_id ?? fleetId,
      amount: params.cost,
      category: "maintenance",
      date: params.date,
      description,
      vehicle_id: params.vehicleId || null,
    });
    return !error;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !companyId) return;
    setErrors([]);

    const validation = maintenanceSchema.safeParse(formData);
    if (!validation.success) {
      setErrors(getValidationErrors(validation));
      return;
    }

    const lastOilKm = formData.last_oil_change_km ? parseInt(formData.last_oil_change_km, 10) : null;
    const interval = formData.oil_change_interval ? parseInt(formData.oil_change_interval, 10) : null;
    const nextOilKm = lastOilKm && interval ? lastOilKm + interval : null;
    const parsedCost = parseFloat(formData.cost);
    const vehicleIdOrNull = formData.vehicle_id || null;

    if (!navigator.onLine && !editingMaintenance) {
      const offlineId = `offline-${Date.now()}`;
      addPendingChange("maintenance", "insert", {
        user_id: user.id,
        type: formData.type,
        cost: parsedCost,
        date: formData.date,
        status: formData.status,
        notes: formData.notes || null,
        vehicle_id: vehicleIdOrNull,
        last_oil_change_km: lastOilKm,
        oil_change_interval: interval,
        next_oil_change_km: nextOilKm,
      });
      if (autoCreateExpense && parsedCost > 0) {
        await createLinkedExpense({
          cost: parsedCost,
          date: formData.date,
          type: formData.type,
          vehicleId: vehicleIdOrNull,
        });
      }
      setMaintenances((prev) => [
        {
          id: offlineId,
          type: formData.type,
          cost: parsedCost,
          date: formData.date,
          status: formData.status,
          notes: formData.notes || null,
          vehicle_id: vehicleIdOrNull,
          last_oil_change_km: lastOilKm,
          oil_change_interval: interval,
          next_oil_change_km: nextOilKm,
        },
        ...prev,
      ]);
      toast({
        title: t("offline.indicator"),
        description: t("maintenance.expenseCreatedNote"),
      });
      handleCloseDialog();
      return;
    }

    if (editingMaintenance) {
      const { error } = await (supabase as any).from("maintenance")
        .update({
          type: formData.type,
          cost: parsedCost,
          date: formData.date,
          status: formData.status,
          notes: formData.notes || null,
          vehicle_id: vehicleIdOrNull,
          last_oil_change_km: lastOilKm,
          oil_change_interval: interval,
          next_oil_change_km: nextOilKm,
        })
        .eq("id", editingMaintenance.id)
        .eq("company_id", companyId);

      if (error) {
        toast({ title: t("common.error"), description: t("maintenance.updateError"), variant: "destructive" });
        return;
      }

      if (autoCreateExpense && parsedCost > 0) {
        await createLinkedExpense({
          cost: parsedCost,
          date: formData.date,
          type: formData.type,
          vehicleId: vehicleIdOrNull,
        });
      }
      if (updateVehicleOilChange && vehicleIdOrNull && nextOilKm) {
        await syncVehicleOilChange(vehicleIdOrNull, lastOilKm, nextOilKm);
      }

      toast({ title: t("common.success"), description: t("common.edit") });
      await Promise.all([fetchMaintenances(), fetchVehicles()]);
      handleCloseDialog();
      return;
    }

    const { error } = await (supabase as any).from("maintenance").insert({
      user_id: user.id,
      company_id: companyId,
      fleet_id: vehicles.find((vehicle) => vehicle.id === vehicleIdOrNull)?.fleet_id ?? fleetId,
      type: formData.type,
      cost: parsedCost,
      date: formData.date,
      status: formData.status,
      notes: formData.notes || null,
      vehicle_id: vehicleIdOrNull,
      last_oil_change_km: lastOilKm,
      oil_change_interval: interval,
      next_oil_change_km: nextOilKm,
    });

    if (error) {
      toast({ title: t("common.error"), description: t("maintenance.addError"), variant: "destructive" });
      return;
    }

    let expenseCreated = false;
    let vehicleUpdated = false;

    if (autoCreateExpense && parsedCost > 0) {
      expenseCreated = await createLinkedExpense({
        cost: parsedCost,
        date: formData.date,
        type: formData.type,
        vehicleId: vehicleIdOrNull,
      });
    }

    if (updateVehicleOilChange && vehicleIdOrNull && nextOilKm) {
      vehicleUpdated = await syncVehicleOilChange(vehicleIdOrNull, lastOilKm, nextOilKm);
    }

    toast({
      title: t("common.success"),
      description:
        expenseCreated || vehicleUpdated ? t("maintenance.expenseCreatedNote") : t("common.add"),
    });
    await Promise.all([fetchMaintenances(), fetchVehicles()]);
    handleCloseDialog();
  };

  const openCompleteDialog = (item: MaintenanceItem) => {
    const linkedVehicle = item.vehicle_id
      ? vehicles.find((v) => v.id === item.vehicle_id)
      : undefined;
    setCompleteTarget(item);
    setCompleteCost(String(item.cost ?? 0));
    setCompleteDate(format(new Date(), "yyyy-MM-dd"));
    setCompleteLastOilKm(
      item.last_oil_change_km
        ? String(item.last_oil_change_km)
        : linkedVehicle && isOilChangeType(item.type)
          ? String(linkedVehicle.mileage)
          : ""
    );
    setCompleteInterval(String(item.oil_change_interval || 5000));
    setCompleteCreateExpense(Number(item.cost) > 0);
    setCompleteUpdateVehicle(Boolean(item.vehicle_id && isOilChangeType(item.type)));
  };

  const handleConfirmComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget || !user) return;
    const finalCost = parseFloat(completeCost) || 0;
    const lastOilKm = completeLastOilKm ? parseInt(completeLastOilKm, 10) : null;
    const interval = completeInterval ? parseInt(completeInterval, 10) : null;
    const nextOilKm = lastOilKm && interval ? lastOilKm + interval : null;

    const { error } = await (supabase as any).from("maintenance")
      .update({
        status: "completed",
        cost: finalCost,
        date: completeDate,
        last_oil_change_km: lastOilKm,
        oil_change_interval: interval,
        next_oil_change_km: nextOilKm,
      })
      .eq("id", completeTarget.id)
      .eq("company_id", companyId);

    if (error) {
      toast({ title: t("common.error"), description: error.message, variant: "destructive" });
      return;
    }

    if (completeCreateExpense && finalCost > 0) {
      await createLinkedExpense({
        cost: finalCost,
        date: completeDate,
        type: completeTarget.type,
        vehicleId: completeTarget.vehicle_id,
      });
    }

    if (completeUpdateVehicle && completeTarget.vehicle_id && nextOilKm) {
      await syncVehicleOilChange(completeTarget.vehicle_id, lastOilKm, nextOilKm);
    }

    toast({ title: t("common.success"), description: t("maintenance.expenseCreatedNote") });
    setCompleteTarget(null);
    await Promise.all([fetchMaintenances(), fetchVehicles()]);
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const { error } = await (supabase as any).from("maintenance").delete().eq("id", deleteId).eq("company_id", companyId);
    if (error) {
      toast({ title: t("common.error"), description: t("maintenance.deleteError"), variant: "destructive" });
    } else {
      toast({ title: t("common.success") });
      await fetchMaintenances();
    }
    setDeleteId(null);
  };

  const handleEdit = (m: MaintenanceItem) => {
    setEditingMaintenance(m);
    setFormData({
      type: m.type,
      cost: m.cost.toString(),
      date: m.date,
      status: m.status,
      notes: m.notes || "",
      vehicle_id: m.vehicle_id || "",
      last_oil_change_km: m.last_oil_change_km?.toString() || "",
      oil_change_interval: m.oil_change_interval?.toString() || "5000",
    });
    // Avoid creating duplicate expenses on routine edits unless user explicitly ticks it
    setAutoCreateExpense(false);
    setUpdateVehicleOilChange(Boolean(m.vehicle_id && isOilChangeType(m.type)));
    setErrors([]);
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingMaintenance(null);
    setErrors([]);
    setAutoCreateExpense(true);
    setUpdateVehicleOilChange(true);
    setFormData({
      type: "",
      cost: "",
      date: format(new Date(), "yyyy-MM-dd"),
      status: "pending",
      notes: "",
      vehicle_id: "",
      last_oil_change_km: "",
      oil_change_interval: "5000",
    });
  };

  const getVehicleName = (vehicleId?: string | null) => {
    if (!vehicleId) return "-";
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    return vehicle ? `${vehicle.model} (${vehicle.plate_number})` : "-";
  };

  const selectedVehicle = formData.vehicle_id
    ? vehicles.find((v) => v.id === formData.vehicle_id)
    : undefined;

  const totalCost = maintenances.reduce((sum, m) => sum + Number(m.cost), 0);
  const pendingCount = maintenances.filter((m) => m.status === "pending").length;
  const completedCount = maintenances.filter((m) => m.status === "completed").length;

  const presets = [
    t("maintenance.presets.oilChange"),
    t("maintenance.presets.brakes"),
    t("maintenance.presets.tires"),
    t("maintenance.presets.fullService"),
    t("maintenance.presets.battery"),
    t("maintenance.presets.ac"),
  ];

  const statusColors: Record<string, string> = {
    pending: "bg-warning text-warning-foreground",
    completed: "bg-accent text-accent-foreground",
    scheduled: "bg-secondary text-secondary-foreground",
  };
  const statusLabels: Record<string, string> = {
    pending: t("maintenance.pending"),
    completed: t("maintenance.completed"),
    scheduled: t("maintenance.scheduled"),
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("maintenance.title")}
        description={t("seo.maintenance")}
        path="/maintenance"
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            {t("maintenance.title")}
          </h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            {t("maintenance.subtitle")}
          </p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditingMaintenance(null);
                setAutoCreateExpense(true);
                setUpdateVehicleOilChange(true);
                setErrors([]);
              }}
              className="w-full sm:w-auto"
            >
              <Plus className="mr-2 h-4 w-4" />
              {t("maintenance.addMaintenance")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingMaintenance ? t("maintenance.editMaintenance") : t("maintenance.newMaintenance")}
              </DialogTitle>
            </DialogHeader>
            {errors.length > 0 && (
              <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                <ul className="list-inside list-disc space-y-1">
                  {errors.map((error, i) => (
                    <li key={i}>{error}</li>
                  ))}
                </ul>
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label>{t("maintenance.presetsLabel")}</Label>
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      size="sm"
                      variant={formData.type === preset ? "default" : "outline"}
                      onClick={() => {
                        setFormData((prev) => ({
                          ...prev,
                          type: preset,
                          last_oil_change_km:
                            isOilChangeType(preset) && !prev.last_oil_change_km && selectedVehicle
                              ? String(selectedVehicle.mileage)
                              : prev.last_oil_change_km,
                        }));
                      }}
                    >
                      {preset}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t("maintenance.maintenanceType")}</Label>
                <Input
                  placeholder={t("maintenance.typePlaceholder")}
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  required
                  maxLength={200}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>{t("common.cost")} (CFA)</Label>
                  <Input
                    type="number"
                    step="1"
                    placeholder="0"
                    value={formData.cost}
                    onChange={(e) => setFormData({ ...formData, cost: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("common.date")}</Label>
                  <Input
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>{t("common.status")}</Label>
                  <Select
                    value={formData.status}
                    onValueChange={(v) => setFormData({ ...formData, status: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">{t("maintenance.pending")}</SelectItem>
                      <SelectItem value="scheduled">{t("maintenance.scheduled")}</SelectItem>
                      <SelectItem value="completed">{t("maintenance.completed")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>{t("common.vehicle")}</Label>
                  <Select
                    value={formData.vehicle_id || "none"}
                    onValueChange={(v) => applyVehicleDefaults(v === "none" ? "" : v, formData.type)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("common.noVehicle")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("common.noVehicle")}</SelectItem>
                      {vehicles.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.model} - {v.plate_number}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {selectedVehicle && (
                <p className="text-xs text-muted-foreground">
                  {t("maintenance.currentVehicleMileage")}:{" "}
                  <span className="font-semibold text-foreground">
                    {selectedVehicle.mileage.toLocaleString()} km
                  </span>
                  {selectedVehicle.next_oil_change
                    ? ` · ${t("vehicles.oilChange")}: ${selectedVehicle.next_oil_change.toLocaleString()} km`
                    : ""}
                </p>
              )}

              {isOilChangeType(formData.type) && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>{t("maintenance.lastOilKm")}</Label>
                      <Input
                        type="number"
                        placeholder="Ex: 45000"
                        value={formData.last_oil_change_km}
                        onChange={(e) =>
                          setFormData({ ...formData, last_oil_change_km: e.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>{t("maintenance.oilInterval")}</Label>
                      <Select
                        value={formData.oil_change_interval}
                        onValueChange={(v) =>
                          setFormData({ ...formData, oil_change_interval: v })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="5000">5 000 km</SelectItem>
                          <SelectItem value="7500">7 500 km</SelectItem>
                          <SelectItem value="10000">10 000 km</SelectItem>
                          <SelectItem value="15000">15 000 km</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {formData.last_oil_change_km && formData.oil_change_interval && (
                    <div className="rounded-lg bg-muted p-3">
                      <p className="text-sm text-muted-foreground">
                        {t("maintenance.nextOilAt")} :{" "}
                        <span className="font-medium text-foreground">
                          {(
                            parseInt(formData.last_oil_change_km, 10) +
                            parseInt(formData.oil_change_interval, 10)
                          ).toLocaleString()}{" "}
                          km
                        </span>
                      </p>
                    </div>
                  )}
                </>
              )}

              <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-start space-x-2.5">
                  <Checkbox
                    id="auto-create-expense"
                    checked={autoCreateExpense}
                    onCheckedChange={(checked) => setAutoCreateExpense(checked === true)}
                  />
                  <div className="space-y-0.5 leading-tight">
                    <Label htmlFor="auto-create-expense" className="cursor-pointer">
                      {t("maintenance.autoCreateExpense")}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t("maintenance.autoCreateExpenseHint")}
                    </p>
                  </div>
                </div>

                {isOilChangeType(formData.type) && formData.vehicle_id && (
                  <div className="flex items-start space-x-2.5">
                    <Checkbox
                      id="update-vehicle-oil"
                      checked={updateVehicleOilChange}
                      onCheckedChange={(checked) => setUpdateVehicleOilChange(checked === true)}
                    />
                    <div className="space-y-0.5 leading-tight">
                      <Label htmlFor="update-vehicle-oil" className="cursor-pointer">
                        {t("maintenance.updateVehicleOilChange")}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t("maintenance.updateVehicleOilChangeHint")}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label>{t("common.notes")}</Label>
                <Textarea
                  placeholder={t("maintenance.notesPlaceholder")}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  rows={3}
                  maxLength={1000}
                />
              </div>

              <div className="flex gap-2">
                <Button type="submit" className="flex-1">
                  {editingMaintenance ? t("common.edit") : t("common.add")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCloseDialog}
                  className="flex-1"
                >
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("maintenance.totalCost")}
            </CardTitle>
            <Wrench className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold text-foreground">
              {totalCost.toFixed(0)} CFA
            </div>
            <p className="text-xs text-muted-foreground">
              {maintenances.length} {t("maintenance.totalOperations")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("maintenance.pending")}
            </CardTitle>
            <Wrench className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold text-warning">{pendingCount}</div>
            <p className="text-xs text-muted-foreground">{t("maintenance.operationsToDo")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("maintenance.completed")}
            </CardTitle>
            <Wrench className="h-4 w-4 text-accent" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold text-accent">{completedCount}</div>
            <p className="text-xs text-muted-foreground">{t("maintenance.operationsDone")}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("common.date")}</TableHead>
                <TableHead>{t("common.type")}</TableHead>
                <TableHead className="hidden sm:table-cell">{t("common.vehicle")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead className="text-right">{t("common.cost")}</TableHead>
                <TableHead className="text-right">{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {maintenances.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    {t("maintenance.noMaintenance")}
                  </TableCell>
                </TableRow>
              ) : (
                maintenances.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="text-xs sm:text-sm">
                      {format(new Date(m.date), "dd/MM/yyyy")}
                    </TableCell>
                    <TableCell className="text-xs sm:text-sm max-w-[140px] truncate">
                      {m.type}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {getVehicleName(m.vehicle_id)}
                    </TableCell>
                    <TableCell>
                      <Badge className={statusColors[m.status] || "bg-secondary"}>
                        {statusLabels[m.status] || m.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-medium text-xs sm:text-sm">
                      {Number(m.cost).toFixed(0)} CFA
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {m.status !== "completed" && !m.id.startsWith("offline-") && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-accent"
                            onClick={() => openCompleteDialog(m)}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span className="hidden md:inline">
                              {t("maintenance.markCompleted")}
                            </span>
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" onClick={() => handleEdit(m)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(m.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Complete Maintenance Workflow Dialog */}
      <Dialog
        open={Boolean(completeTarget)}
        onOpenChange={(open) => !open && setCompleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("maintenance.completeTitle")}</DialogTitle>
          </DialogHeader>
          {completeTarget && (
            <form onSubmit={handleConfirmComplete} className="space-y-4">
              <div className="rounded-lg bg-muted/40 p-3 text-sm">
                <p className="font-semibold">{completeTarget.type}</p>
                <p className="text-muted-foreground">
                  {getVehicleName(completeTarget.vehicle_id)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>{t("common.cost")} (CFA)</Label>
                  <Input
                    type="number"
                    min={0}
                    step="1"
                    value={completeCost}
                    onChange={(e) => setCompleteCost(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("common.date")}</Label>
                  <Input
                    type="date"
                    value={completeDate}
                    onChange={(e) => setCompleteDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              {isOilChangeType(completeTarget.type) && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>{t("maintenance.lastOilKm")}</Label>
                    <Input
                      type="number"
                      min={0}
                      value={completeLastOilKm}
                      onChange={(e) => setCompleteLastOilKm(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>{t("maintenance.oilInterval")}</Label>
                    <Select value={completeInterval} onValueChange={setCompleteInterval}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="5000">5 000 km</SelectItem>
                        <SelectItem value="7500">7 500 km</SelectItem>
                        <SelectItem value="10000">10 000 km</SelectItem>
                        <SelectItem value="15000">15 000 km</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-start space-x-2.5">
                  <Checkbox
                    id="complete-create-expense"
                    checked={completeCreateExpense}
                    onCheckedChange={(checked) => setCompleteCreateExpense(checked === true)}
                  />
                  <div className="space-y-0.5 leading-tight">
                    <Label htmlFor="complete-create-expense" className="cursor-pointer">
                      {t("maintenance.autoCreateExpense")}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t("maintenance.autoCreateExpenseHint")}
                    </p>
                  </div>
                </div>

                {completeTarget.vehicle_id && isOilChangeType(completeTarget.type) && (
                  <div className="flex items-start space-x-2.5">
                    <Checkbox
                      id="complete-update-vehicle"
                      checked={completeUpdateVehicle}
                      onCheckedChange={(checked) => setCompleteUpdateVehicle(checked === true)}
                    />
                    <div className="space-y-0.5 leading-tight">
                      <Label htmlFor="complete-update-vehicle" className="cursor-pointer">
                        {t("maintenance.updateVehicleOilChange")}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t("maintenance.updateVehicleOilChangeHint")}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <Button type="submit" className="flex-1">
                  {t("maintenance.completeConfirm")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCompleteTarget(null)}
                  className="flex-1"
                >
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title={t("common.delete")}
        description={t("maintenance.deleteConfirm")}
        onConfirm={handleDelete}
        confirmText={t("common.delete")}
      />
    </div>
  );
};

export default Maintenance;