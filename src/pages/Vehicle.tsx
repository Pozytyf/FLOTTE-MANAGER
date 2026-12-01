/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useTenant } from "@/lib/tenant";
import { triggerAlertsRefresh } from "@/hooks/useAlerts";
import {
  computeVehicleOilChangeMetrics,
  OIL_CHANGE_KM_THRESHOLD,
  type AlertMaintenance,
} from "@/lib/alerts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Car, AlertCircle, CheckCircle, Plus, Pencil, Trash2, MapPin } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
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
import { useTranslation } from "react-i18next";
import ConfirmDialog from "@/components/ConfirmDialog";
import { PageSEO } from "@/components/PageSEO";
import { vehicleSchema, getValidationErrors } from "@/lib/validations";

interface VehicleData {
  id: string;
  fleet_id?: string | null;
  model: string;
  plate_number: string;
  mileage: number;
  next_oil_change?: number | null;
  insurance_expiry?: string | null;
  technical_inspection_expiry?: string | null;
  assigned_driver_id?: string | null;
  purchase_price?: number | null;
  monthly_insurance_cost?: number | null;
  monthly_lease_cost?: number | null;
}

interface Driver {
  id: string;
  first_name: string;
  last_name: string;
  fleet_id?: string | null;
  assigned_vehicle_id?: string | null;
}

const Vehicle = () => {
  const { user } = useAuth();
  const { companyId, fleetId } = useTenant();
  const { toast } = useToast();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [vehicles, setVehicles] = useState<VehicleData[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [maintenances, setMaintenances] = useState<AlertMaintenance[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehicleData | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    model: "",
    plate_number: "",
    mileage: "",
    next_oil_change: "",
    insurance_expiry: "",
    technical_inspection_expiry: "",
    assigned_driver_id: "",
    purchase_price: "",
    monthly_insurance_cost: "",
    monthly_lease_cost: "",
  });

  const fetchDrivers = useCallback(async () => {
    if (!user || !companyId) return;
    let query = (supabase as any).from("drivers").select("id, first_name, last_name, fleet_id, assigned_vehicle_id").eq("company_id", companyId).order("first_name", { ascending: true });
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data } = await query;
    if (data) setDrivers(data);
  }, [user, companyId, fleetId]);

  const fetchVehicles = useCallback(async () => {
    if (!user || !companyId) {
      setLoading(false);
      return;
    }
    let query = (supabase as any).from("vehicles").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data, error } = await query;
    if (error) {
      toast({
        title: t("common.error"),
        description: t("vehicles.loadError"),
        variant: "destructive",
      });
    } else {
      setVehicles(data || []);
    }
    setLoading(false);
  }, [user, companyId, fleetId, toast, t]);

  const fetchMaintenances = useCallback(async () => {
    if (!user || !companyId) return;
    let query = (supabase as any).from("maintenance").select("id, vehicle_id, type, status, date, created_at, last_oil_change_km, oil_change_interval, next_oil_change_km").eq("company_id", companyId);
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data } = await query;
    if (data) setMaintenances(data);
  }, [user, companyId, fleetId]);

  useEffect(() => {
    if (user) {
      void fetchVehicles();
      void fetchDrivers();
      void fetchMaintenances();
    } else {
      setLoading(false);
    }
  }, [user, companyId, fetchVehicles, fetchDrivers, fetchMaintenances]);

  const syncDriverAssignment = async (
    vehicleId: string,
    previousDriverId: string | null | undefined,
    nextDriverId: string | null
  ) => {
    if (previousDriverId && previousDriverId !== nextDriverId) {
      await (supabase as any).from("drivers")
        .update({ assigned_vehicle_id: null })
        .eq("id", previousDriverId);
    }
    if (nextDriverId) {
      const nextDriver = drivers.find((driver) => driver.id === nextDriverId);
      if (nextDriver?.assigned_vehicle_id && nextDriver.assigned_vehicle_id !== vehicleId) {
        await (supabase as any).from("vehicles")
          .update({ assigned_driver_id: null })
          .eq("id", nextDriver.assigned_vehicle_id)
          .eq("company_id", companyId);
      }
      await (supabase as any).from("drivers")
        .update({ assigned_vehicle_id: vehicleId, company_id: companyId, fleet_id: fleetId ?? drivers.find((driver) => driver.id === nextDriverId)?.fleet_id ?? null })
        .eq("id", nextDriverId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrors([]);

    const validation = vehicleSchema.safeParse(formData);
    if (!validation.success) {
      setErrors(getValidationErrors(validation));
      return;
    }

    const nextDriverId = formData.assigned_driver_id || null;
    const vehicleData = {
      user_id: user.id,
      company_id: companyId,
      fleet_id: fleetId ?? drivers.find((driver) => driver.id === nextDriverId)?.fleet_id ?? editingVehicle?.fleet_id ?? null,
      model: formData.model.trim(),
      plate_number: formData.plate_number.trim(),
      mileage: parseInt(formData.mileage, 10),
      next_oil_change: formData.next_oil_change ? parseInt(formData.next_oil_change, 10) : null,
      insurance_expiry: formData.insurance_expiry || null,
      technical_inspection_expiry: formData.technical_inspection_expiry || null,
      assigned_driver_id: nextDriverId,
      purchase_price: formData.purchase_price ? parseFloat(formData.purchase_price) : null,
      monthly_insurance_cost: formData.monthly_insurance_cost
        ? parseFloat(formData.monthly_insurance_cost)
        : null,
      monthly_lease_cost: formData.monthly_lease_cost
        ? parseFloat(formData.monthly_lease_cost)
        : null,
    };

    if (editingVehicle) {
      const { error } = await (supabase as any).from("vehicles")
        .update(vehicleData)
        .eq("id", editingVehicle.id);
      if (error) {
        toast({
          title: t("common.error"),
          description: t("vehicles.updateError"),
          variant: "destructive",
        });
      } else {
        await syncDriverAssignment(editingVehicle.id, editingVehicle.assigned_driver_id, nextDriverId);
        triggerAlertsRefresh();
        toast({ title: t("common.success"), description: t("vehicles.updatedSuccess") });
        await fetchVehicles();
        handleCloseDialog();
      }
    } else {
      const { data: inserted, error } = await (supabase as any).from("vehicles")
        .insert(vehicleData)
        .select("id")
        .single();
      if (error) {
        toast({
          title: t("common.error"),
          description: t("vehicles.addError"),
          variant: "destructive",
        });
      } else {
        if (inserted?.id) {
          await syncDriverAssignment(inserted.id, null, nextDriverId);
        }
        triggerAlertsRefresh();
        toast({ title: t("common.success"), description: t("vehicles.addedSuccess") });
        await fetchVehicles();
        handleCloseDialog();
      }
    }
  };

  const handleEdit = (vehicle: VehicleData) => {
    setEditingVehicle(vehicle);
    setErrors([]);
    setFormData({
      model: vehicle.model,
      plate_number: vehicle.plate_number,
      mileage: vehicle.mileage.toString(),
      next_oil_change: vehicle.next_oil_change?.toString() || "",
      insurance_expiry: vehicle.insurance_expiry || "",
      technical_inspection_expiry: vehicle.technical_inspection_expiry || "",
      assigned_driver_id: vehicle.assigned_driver_id || "",
      purchase_price: vehicle.purchase_price?.toString() || "",
      monthly_insurance_cost: vehicle.monthly_insurance_cost?.toString() || "",
      monthly_lease_cost: vehicle.monthly_lease_cost?.toString() || "",
    });
    setDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const target = vehicles.find((v) => v.id === deleteId);
    const { error } = await (supabase as any).from("vehicles").delete().eq("id", deleteId);
    if (error) {
      toast({
        title: t("common.error"),
        description: t("vehicles.deleteError"),
        variant: "destructive",
      });
    } else {
      if (target?.assigned_driver_id) {
        await (supabase as any).from("drivers")
          .update({ assigned_vehicle_id: null })
          .eq("id", target.assigned_driver_id);
      }
      triggerAlertsRefresh();
      toast({ title: t("common.success"), description: t("vehicles.deletedSuccess") });
      await fetchVehicles();
    }
    setDeleteId(null);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingVehicle(null);
    setErrors([]);
    setFormData({
      model: "",
      plate_number: "",
      mileage: "",
      next_oil_change: "",
      insurance_expiry: "",
      technical_inspection_expiry: "",
      assigned_driver_id: "",
      purchase_price: "",
      monthly_insurance_cost: "",
      monthly_lease_cost: "",
    });
  };

  const getDriverName = (driverId?: string | null) => {
    if (!driverId) return t("vehicles.noDriver");
    const driver = drivers.find((d) => d.id === driverId);
    return driver ? `${driver.first_name} ${driver.last_name}` : t("vehicles.noDriver");
  };

  const getAlertStatus = (date?: string | null, km?: number | null, vehicleMileage?: number) => {
    if (!date && !km) return null;
    if (km && vehicleMileage !== undefined) {
      const remaining = km - vehicleMileage;
      if (remaining <= 1000) return "error";
      if (remaining <= 3000) return "warning";
      return "ok";
    }
    if (date) {
      const targetDate = new Date(date);
      const today = new Date();
      const daysRemaining = Math.ceil(
        (targetDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysRemaining <= 7) return "error";
      if (daysRemaining <= 30) return "warning";
      return "ok";
    }
    return null;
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
        title={t("vehicles.title")}
        description={t("seo.vehicles")}
        path="/vehicle"
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">{t("vehicles.title")}</h1>
          <p className="text-muted-foreground text-sm sm:text-base">{t("vehicles.subtitle")}</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditingVehicle(null);
                setErrors([]);
              }}
              className="w-full sm:w-auto"
            >
              <Plus className="mr-2 h-4 w-4" />
              {t("vehicles.addVehicle")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingVehicle ? t("vehicles.editVehicle") : t("vehicles.newVehicle")}
              </DialogTitle>
            </DialogHeader>
            {errors.length > 0 && (
              <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                <ul className="list-inside list-disc space-y-1">
                  {errors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="model">{t("common.model")}</Label>
                  <Input
                    id="model"
                    placeholder={t("vehicles.modelPlaceholder")}
                    value={formData.model}
                    onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="plate">{t("vehicles.plateNumber")}</Label>
                  <Input
                    id="plate"
                    placeholder={t("vehicles.platePlaceholder")}
                    value={formData.plate_number}
                    onChange={(e) => setFormData({ ...formData, plate_number: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="driver">{t("vehicles.assignedDriver")}</Label>
                <Select
                  value={formData.assigned_driver_id || "none"}
                  onValueChange={(value) =>
                    setFormData({ ...formData, assigned_driver_id: value === "none" ? "" : value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("vehicles.noDriver")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("vehicles.noDriver")}</SelectItem>
                    {drivers.map((driver) => (
                      <SelectItem key={driver.id} value={driver.id}>
                        {driver.first_name} {driver.last_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="mileage">{t("vehicles.currentMileage")}</Label>
                  <Input
                    id="mileage"
                    type="number"
                    placeholder={t("vehicles.mileagePlaceholder")}
                    value={formData.mileage}
                    onChange={(e) => setFormData({ ...formData, mileage: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="oil">{t("vehicles.nextOilChange")}</Label>
                  <Input
                    id="oil"
                    type="number"
                    placeholder={t("vehicles.oilPlaceholder")}
                    value={formData.next_oil_change}
                    onChange={(e) => setFormData({ ...formData, next_oil_change: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="insurance">{t("vehicles.insuranceExpiry")}</Label>
                  <Input
                    id="insurance"
                    type="date"
                    value={formData.insurance_expiry}
                    onChange={(e) => setFormData({ ...formData, insurance_expiry: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="inspection">{t("vehicles.inspectionExpiry")}</Label>
                  <Input
                    id="inspection"
                    type="date"
                    value={formData.technical_inspection_expiry}
                    onChange={(e) =>
                      setFormData({ ...formData, technical_inspection_expiry: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="purchase_price">{t("vehicles.purchasePrice")}</Label>
                  <Input
                    id="purchase_price"
                    type="number"
                    min={0}
                    placeholder="0"
                    value={formData.purchase_price}
                    onChange={(e) => setFormData({ ...formData, purchase_price: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="monthly_insurance">{t("vehicles.monthlyInsurance")}</Label>
                  <Input
                    id="monthly_insurance"
                    type="number"
                    min={0}
                    placeholder="0"
                    value={formData.monthly_insurance_cost}
                    onChange={(e) =>
                      setFormData({ ...formData, monthly_insurance_cost: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="monthly_lease">{t("vehicles.monthlyLease")}</Label>
                  <Input
                    id="monthly_lease"
                    type="number"
                    min={0}
                    placeholder="0"
                    value={formData.monthly_lease_cost}
                    onChange={(e) =>
                      setFormData({ ...formData, monthly_lease_cost: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="submit" className="flex-1">
                  {editingVehicle ? t("common.edit") : t("common.add")}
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

      {vehicles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Car className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground text-center text-sm sm:text-base">
              {t("vehicles.noVehicles")}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:gap-6 grid-cols-1 md:grid-cols-2">
          {vehicles.map((vehicle) => (
            <Card key={vehicle.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <Car className="h-5 w-5" />
                    <CardTitle className="text-base sm:text-lg">{vehicle.model}</CardTitle>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" onClick={() => handleEdit(vehicle)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteId(vehicle.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("vehicles.plateNumber")}</span>
                    <span className="font-medium">{vehicle.plate_number}</span>
                  </div>
                  {vehicle.assigned_driver_id && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">{t("vehicles.assignedDriver")}</span>
                      <span className="font-medium">{getDriverName(vehicle.assigned_driver_id)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("common.mileage")}</span>
                    <span className="font-medium">{vehicle.mileage.toLocaleString()} km</span>
                  </div>
                </div>
                <div className="border-t pt-4 space-y-2 text-sm">
                  {(() => {
                    const oilMetrics = computeVehicleOilChangeMetrics(vehicle, maintenances);
                    const oilStatus =
                      oilMetrics.kmRemaining === null
                        ? null
                        : oilMetrics.kmRemaining <= 0
                          ? "error"
                          : oilMetrics.kmRemaining <= OIL_CHANGE_KM_THRESHOLD
                            ? "warning"
                            : "ok";
                    return (
                      <>
                        {oilMetrics.kmSinceLastOilChange !== null && (
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">
                              {t("vehicles.sinceLastOilChange")}
                            </span>
                            <span className="font-medium">
                              {oilMetrics.kmSinceLastOilChange.toLocaleString()} /{" "}
                              {oilMetrics.intervalKm.toLocaleString()} km
                            </span>
                          </div>
                        )}
                        {oilMetrics.kmRemaining !== null && (
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">{t("vehicles.oilChange")}</span>
                            <div className="flex items-center gap-2">
                              <span className="font-medium">
                                {oilMetrics.kmRemaining < 0
                                  ? `${t("alerts.oilExceeded")} (${Math.abs(oilMetrics.kmRemaining).toLocaleString()} km)`
                                  : `${oilMetrics.kmRemaining.toLocaleString()} ${t("vehicles.kmRemaining")}`}
                              </span>
                              {oilStatus === "error" && (
                                <AlertCircle className="h-4 w-4 text-destructive" />
                              )}
                              {oilStatus === "warning" && (
                                <AlertCircle className="h-4 w-4 text-warning" />
                              )}
                              {oilStatus === "ok" && (
                                <CheckCircle className="h-4 w-4 text-accent" />
                              )}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                  {vehicle.insurance_expiry && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">{t("vehicles.insurance")}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">
                          {format(new Date(vehicle.insurance_expiry), "dd/MM/yyyy")}
                        </span>
                        {getAlertStatus(vehicle.insurance_expiry) === "error" && (
                          <AlertCircle className="h-4 w-4 text-destructive" />
                        )}
                        {getAlertStatus(vehicle.insurance_expiry) === "warning" && (
                          <AlertCircle className="h-4 w-4 text-warning" />
                        )}
                        {getAlertStatus(vehicle.insurance_expiry) === "ok" && (
                          <CheckCircle className="h-4 w-4 text-accent" />
                        )}
                      </div>
                    </div>
                  )}
                  {vehicle.technical_inspection_expiry && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">{t("vehicles.inspection")}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">
                          {format(new Date(vehicle.technical_inspection_expiry), "dd/MM/yyyy")}
                        </span>
                        {getAlertStatus(vehicle.technical_inspection_expiry) === "error" && (
                          <AlertCircle className="h-4 w-4 text-destructive" />
                        )}
                        {getAlertStatus(vehicle.technical_inspection_expiry) === "warning" && (
                          <AlertCircle className="h-4 w-4 text-warning" />
                        )}
                        {getAlertStatus(vehicle.technical_inspection_expiry) === "ok" && (
                          <CheckCircle className="h-4 w-4 text-accent" />
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button
                    className="w-full"
                    variant="outline"
                    onClick={() => navigate(`/vehicle/${vehicle.id}/stats`)}
                  >
                    {t("vehicles.viewStats")}
                  </Button>
                  <Button
                    className="w-full"
                    variant="outline"
                    onClick={() => navigate(`/vehicle/${vehicle.id}/gps`)}
                  >
                    <MapPin className="mr-2 h-4 w-4" />
                    {t("vehicles.gpsHistory")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title={t("common.delete")}
        description={t("vehicles.deleteConfirm")}
        onConfirm={handleDelete}
        confirmText={t("common.delete")}
      />
    </div>
  );
};

export default Vehicle;