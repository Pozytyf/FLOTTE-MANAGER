import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "@/lib/i18n";
import { format } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Fuel,
  Gauge,
  Plus,
  Trash2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import ConfirmDialog from "@/components/ConfirmDialog";
import { PageSEO } from "@/components/PageSEO";
import {
  VehicleInspectionDialog,
  type InspectionDriverOption,
  type InspectionVehicleOption,
} from "@/components/VehicleInspectionDialog";
import {
  deleteInspectionRecord,
  readInspections,
  type CheckItemStatus,
  type VehicleInspection,
} from "@/lib/inspections";

const Inspections = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const dateFnsLocale = normalizeLanguage(i18n.language) === "fr" ? fr : enUS;

  const [inspections, setInspections] = useState<VehicleInspection[]>([]);
  const [vehicles, setVehicles] = useState<InspectionVehicleOption[]>([]);
  const [drivers, setDrivers] = useState<InspectionDriverOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [vehicleFilter, setVehicleFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setInspections(readInspections(user.id));

    const [{ data: vehs }, { data: drvs }] = await Promise.all([
      supabase
        .from("vehicles")
        .select("id, model, plate_number, mileage")
        .eq("user_id", user.id)
        .order("model", { ascending: true }),
      supabase
        .from("drivers")
        .select("id, first_name, last_name")
        .eq("user_id", user.id)
        .order("first_name", { ascending: true }),
    ]);

    setVehicles(vehs ?? []);
    setDrivers(drvs ?? []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const getVehicleLabel = (id: string) => {
    const v = vehicles.find((item) => item.id === id);
    return v ? `${v.model} (${v.plate_number})` : "-";
  };

  const getDriverLabel = (id?: string | null) => {
    if (!id) return null;
    const d = drivers.find((item) => item.id === id);
    return d ? `${d.first_name} ${d.last_name}` : null;
  };

  const getStatusBadge = (status: CheckItemStatus) => {
    if (status === "ok") {
      return (
        <Badge className="bg-accent text-accent-foreground">
          {t("inspections.statusOk")}
        </Badge>
      );
    }
    if (status === "attention") {
      return (
        <Badge className="bg-warning text-warning-foreground">
          {t("inspections.statusAttention")}
        </Badge>
      );
    }
    return <Badge variant="destructive">{t("inspections.statusIssue")}</Badge>;
  };

  const filteredInspections = inspections.filter((item) => {
    if (vehicleFilter !== "all" && item.vehicleId !== vehicleFilter) return false;
    if (typeFilter !== "all" && item.type !== typeFilter) return false;
    return true;
  });

  const okCount = inspections.filter((i) => i.overallStatus === "ok").length;
  const issueCount = inspections.filter((i) => i.overallStatus !== "ok").length;

  const handleDelete = () => {
    if (!user || !deleteId) return;
    const next = deleteInspectionRecord(user.id, deleteId);
    setInspections(next);
    setDeleteId(null);
    toast({ title: t("common.success") });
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
        title={t("inspections.title")}
        description={t("seo.inspections")}
        path="/inspections"
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            {t("inspections.title")}
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            {t("inspections.subtitle")}
          </p>
        </div>
        <Button
          onClick={() => setDialogOpen(true)}
          disabled={vehicles.length === 0}
          className="w-full sm:w-auto"
        >
          <Plus className="mr-2 h-4 w-4" />
          {t("inspections.newInspection")}
        </Button>
      </div>

      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("inspections.totalInspections")}
            </CardTitle>
            <ClipboardCheck className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{inspections.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("inspections.okCount")}
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-accent" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-accent">{okCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("inspections.issueCount")}
            </CardTitle>
            <AlertTriangle className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-warning">{issueCount}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>{t("inspections.filterVehicle")}</Label>
              <Select value={vehicleFilter} onValueChange={setVehicleFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("common.allVehicles")}</SelectItem>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.model} ({v.plate_number})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("inspections.filterType")}</Label>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("inspections.allTypes")}</SelectItem>
                  <SelectItem value="check_in">{t("inspections.checkinShort")}</SelectItem>
                  <SelectItem value="check_out">{t("inspections.checkoutShort")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {filteredInspections.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <ClipboardCheck className="h-12 w-12 text-muted-foreground mb-3" />
            <p className="text-muted-foreground">{t("inspections.noInspections")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredInspections.map((item) => {
            const driverName = getDriverLabel(item.driverId);
            const checklistBadges: { label: string; status: CheckItemStatus }[] = [
              { label: t("inspections.cleanlinessExterior"), status: item.checklist.exterior },
              { label: t("inspections.cleanlinessInterior"), status: item.checklist.interior },
              { label: t("inspections.tires"), status: item.checklist.tires },
              { label: t("inspections.lights"), status: item.checklist.lights },
              { label: t("inspections.brakesFluids"), status: item.checklist.brakesFluids },
              { label: t("inspections.documentsOnBoard"), status: item.checklist.documents },
            ];

            return (
              <Card key={item.id}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">
                          {item.type === "check_in"
                            ? t("inspections.checkinShort")
                            : t("inspections.checkoutShort")}
                        </Badge>
                        {getStatusBadge(item.overallStatus)}
                        <span className="font-semibold flex items-center gap-1.5 text-sm sm:text-base">
                          <Car className="h-4 w-4 text-muted-foreground" />
                          {getVehicleLabel(item.vehicleId)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {format(new Date(item.createdAt), "dd MMM yyyy HH:mm", { locale: dateFnsLocale })}
                        {driverName ? ` · ${driverName}` : ""}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteId(item.id)}
                      aria-label={t("common.delete")}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs sm:text-sm text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Gauge className="h-3.5 w-3.5" />
                      {item.mileage.toLocaleString()} km
                    </span>
                    <span className="flex items-center gap-1">
                      <Fuel className="h-3.5 w-3.5" />
                      {item.fuelLevel}%
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {checklistBadges.map((check) => (
                      <Badge
                        key={check.label}
                        variant="outline"
                        className={`text-[11px] ${
                          check.status === "issue"
                            ? "border-destructive text-destructive"
                            : check.status === "attention"
                              ? "border-warning text-warning"
                              : "border-accent/40 text-accent"
                        }`}
                      >
                        {check.label}
                      </Badge>
                    ))}
                  </div>

                  {item.notes && (
                    <p className="text-sm text-foreground bg-muted/40 rounded-md p-2.5">
                      {item.notes}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {user && (
        <VehicleInspectionDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          userId={user.id}
          vehicles={vehicles}
          drivers={drivers}
          onSaved={(record) => {
            setInspections((prev) => [record, ...prev]);
            toast({ title: t("common.success"), description: t("inspections.savedSuccess") });
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title={t("common.delete")}
        description={t("inspections.deleteConfirm")}
        onConfirm={handleDelete}
        confirmText={t("common.delete")}
      />
    </div>
  );
};

export default Inspections;
