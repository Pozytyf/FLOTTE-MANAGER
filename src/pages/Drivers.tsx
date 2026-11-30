/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Edit, Trash2, User, Calendar, Phone, Mail, CreditCard, Car } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { driverSchema, getValidationErrors, devLog } from "@/lib/validations";
import { useTranslation } from "react-i18next";
import { useTenant } from "@/lib/tenant";
import { PageSEO } from "@/components/PageSEO";

interface Driver {
  id: string;
  first_name: string;
  last_name: string;
  phone?: string;
  email?: string;
  license_number?: string;
  license_expiry?: string;
  assigned_vehicle_id?: string;
}

interface Vehicle {
  id: string;
  model: string;
  plate_number: string;
  fleet_id?: string | null;
}

const Drivers = () => {
  const { t } = useTranslation();
  const { companyId, fleetId } = useTenant();
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    email: "",
    license_number: "",
    license_expiry: "",
    assigned_vehicle_id: "",
  });

  const fetchDrivers = useCallback(async () => {
    try {
      setLoading(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !companyId) return;
      const { data, error } = await (supabase as any).from("drivers")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      setDrivers(data || []);
    } catch (error) {
      devLog.error("Error fetching drivers:", error);
      toast.error(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [t, companyId, fleetId]);

  const fetchVehicles = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !companyId) return;
      const { data, error } = await (supabase as any).from("vehicles")
        .select("id, model, plate_number, fleet_id")
        .eq("company_id", companyId);
      if (error) throw error;
      setVehicles(data || []);
    } catch (error) {
      devLog.error("Error fetching vehicles:", error);
    }
  }, [companyId, fleetId]);

  useEffect(() => {
    void fetchDrivers();
    void fetchVehicles();
  }, [fetchDrivers, fetchVehicles]);

  const syncVehicleAssignment = async (
    driverId: string,
    previousVehicleId: string | null | undefined,
    newVehicleId: string | null
  ) => {
    if (previousVehicleId && previousVehicleId !== newVehicleId) {
      await (supabase as any).from("vehicles")
        .update({ assigned_driver_id: null })
        .eq("id", previousVehicleId);
    }

    if (newVehicleId) {
      // Clear this vehicle from any other driver record holding it
      await (supabase as any).from("drivers")
        .update({ assigned_vehicle_id: null })
        .eq("assigned_vehicle_id", newVehicleId)
        .neq("id", driverId);

      const assignedVehicle = vehicles.find((vehicle) => vehicle.id === newVehicleId);
      if (assignedVehicle) {
        await (supabase as any).from("drivers")
          .update({ assigned_vehicle_id: newVehicleId, company_id: companyId, fleet_id: assignedVehicle.fleet_id ?? fleetId })
          .eq("id", driverId);
      }

      // Update the vehicle's assigned driver
      await (supabase as any).from("vehicles")
        .update({ assigned_driver_id: driverId })
        .eq("id", newVehicleId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors([]);
    const validation = driverSchema.safeParse(formData);
    if (!validation.success) {
      setErrors(getValidationErrors(validation));
      return;
    }

    const assignedVehicleId = formData.assigned_vehicle_id || null;

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      if (editingDriver) {
        const { error } = await (supabase as any).from("drivers")
          .update({
            ...formData,
            assigned_vehicle_id: assignedVehicleId,
            email: formData.email || null,
            license_expiry: formData.license_expiry || null,
          })
          .eq("id", editingDriver.id).eq("company_id", companyId);
        if (error) throw error;
        await syncVehicleAssignment(editingDriver.id, editingDriver.assigned_vehicle_id, assignedVehicleId);
        toast.success(t("common.success"));
      } else {
        const { data: inserted, error } = await (supabase as any).from("drivers")
          .insert([
            {
              ...formData,
              assigned_vehicle_id: assignedVehicleId,
              email: formData.email || null,
              license_expiry: formData.license_expiry || null,
              user_id: user.id,
              company_id: companyId,
              fleet_id: assignedVehicleId ? vehicles.find((vehicle) => vehicle.id === assignedVehicleId)?.fleet_id ?? fleetId : fleetId,
            },
          ])
          .select("id")
          .single();
        if (error) throw error;
        if (inserted?.id) {
          await syncVehicleAssignment(inserted.id, null, assignedVehicleId);
        }
        toast.success(t("common.success"));
      }
      handleCloseDialog();
      void fetchDrivers();
    } catch (error) {
      devLog.error("Error saving driver:", error);
      toast.error(t("common.error"));
    }
  };

  const handleEdit = (driver: Driver) => {
    setEditingDriver(driver);
    setFormData({
      first_name: driver.first_name,
      last_name: driver.last_name,
      phone: driver.phone || "",
      email: driver.email || "",
      license_number: driver.license_number || "",
      license_expiry: driver.license_expiry || "",
      assigned_vehicle_id: driver.assigned_vehicle_id || "",
    });
    setErrors([]);
    setIsDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await (supabase as any).from("vehicles")
        .update({ assigned_driver_id: null })
        .eq("assigned_driver_id", deleteId);

      const { error } = await (supabase as any).from("drivers").delete().eq("id", deleteId).eq("company_id", companyId);
      if (error) throw error;
      toast.success(t("common.success"));
      void fetchDrivers();
    } catch (error) {
      devLog.error("Error deleting driver:", error);
      toast.error(t("common.error"));
    }
    setDeleteId(null);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingDriver(null);
    setErrors([]);
    setFormData({
      first_name: "",
      last_name: "",
      phone: "",
      email: "",
      license_number: "",
      license_expiry: "",
      assigned_vehicle_id: "",
    });
  };

  const getVehicleInfo = (vehicleId?: string) => {
    if (!vehicleId) return t("drivers.noVehicle");
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    return vehicle ? `${vehicle.model} (${vehicle.plate_number})` : t("drivers.noVehicle");
  };

  const getLicenseStatus = (expiryDate?: string) => {
    if (!expiryDate) return { status: "unknown", message: t("drivers.licenseUnknown") };
    const today = new Date();
    const expiry = new Date(expiryDate);
    const daysUntilExpiry = Math.floor((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (daysUntilExpiry < 0) return { status: "expired", message: t("drivers.licenseExpired") };
    if (daysUntilExpiry <= 30) return { status: "warning", message: `${daysUntilExpiry} ${t("alerts.daysRemaining")}` };
    return { status: "valid", message: t("drivers.licenseValid") };
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("drivers.title")}
        description={t("seo.drivers")}
        path="/drivers"
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-bold">{t("drivers.title")}</h1>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => { setEditingDriver(null); setErrors([]); }} className="w-full sm:w-auto">
              <Plus className="mr-2 h-4 w-4" />
              {t("drivers.addDriver")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingDriver ? t("drivers.editDriver") : t("drivers.newDriver")}</DialogTitle>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="first_name">{t("drivers.firstName")} *</Label>
                  <Input
                    id="first_name"
                    value={formData.first_name}
                    onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                    required
                    maxLength={100}
                  />
                </div>
                <div>
                  <Label htmlFor="last_name">{t("drivers.lastName")} *</Label>
                  <Input
                    id="last_name"
                    value={formData.last_name}
                    onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                    required
                    maxLength={100}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="phone">{t("drivers.phone")}</Label>
                  <Input
                    id="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    maxLength={20}
                  />
                </div>
                <div>
                  <Label htmlFor="email">{t("drivers.email")}</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    maxLength={255}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="license_number">{t("drivers.licenseNumber")}</Label>
                  <Input
                    id="license_number"
                    value={formData.license_number}
                    onChange={(e) => setFormData({ ...formData, license_number: e.target.value })}
                    maxLength={50}
                  />
                </div>
                <div>
                  <Label htmlFor="license_expiry">{t("drivers.licenseExpiry")}</Label>
                  <Input
                    id="license_expiry"
                    type="date"
                    value={formData.license_expiry}
                    onChange={(e) => setFormData({ ...formData, license_expiry: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="assigned_vehicle_id">{t("drivers.assignedVehicle")}</Label>
                <Select
                  value={formData.assigned_vehicle_id || "none"}
                  onValueChange={(value) => setFormData({ ...formData, assigned_vehicle_id: value === "none" ? "" : value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("drivers.noVehicle")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("drivers.noVehicle")}</SelectItem>
                    {vehicles.map((vehicle) => (
                      <SelectItem key={vehicle.id} value={vehicle.id}>
                        {vehicle.model} ({vehicle.plate_number})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={handleCloseDialog}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit">{editingDriver ? t("common.edit") : t("common.add")}</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {drivers.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <User className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">{t("drivers.noDrivers")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {drivers.map((driver) => {
            const licenseStatus = getLicenseStatus(driver.license_expiry);
            return (
              <Card key={driver.id}>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-base sm:text-lg">
                      <User className="h-5 w-5" />
                      {driver.first_name} {driver.last_name}
                    </span>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" onClick={() => handleEdit(driver)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleteId(driver.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {driver.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <span>{driver.phone}</span>
                    </div>
                  )}
                  {driver.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <span className="truncate">{driver.email}</span>
                    </div>
                  )}
                  {driver.license_number && (
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-muted-foreground" />
                      <span>{driver.license_number}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span
                      className={
                        licenseStatus.status === "expired"
                          ? "text-destructive font-semibold"
                          : licenseStatus.status === "warning"
                          ? "text-warning font-semibold"
                          : ""
                      }
                    >
                      {licenseStatus.message}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Car className="h-4 w-4 text-muted-foreground" />
                    <span>{getVehicleInfo(driver.assigned_vehicle_id)}</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title={t("common.delete")}
        description={t("drivers.deleteConfirm")}
        onConfirm={handleDelete}
        confirmText={t("common.delete")}
      />
    </div>
  );
};

export default Drivers;