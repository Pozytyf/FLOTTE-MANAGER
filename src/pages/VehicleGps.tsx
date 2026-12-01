/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  FileUp,
  Gauge,
  MapPin,
  Navigation,
  Radio,
  Trash2,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/lib/tenant";
import type { Json } from "@/integrations/supabase/types";
import {
  analyzeGpsPoints,
  GpsParseError,
  parseGpsFile,
  type GpsAnalysis,
  type GpsPoint,
} from "@/lib/gps";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useToast } from "@/hooks/use-toast";
import { triggerAlertsRefresh } from "@/hooks/useAlerts";
import {
  computeVehicleOilChangeMetrics,
  OIL_CHANGE_KM_THRESHOLD,
  type AlertMaintenance,
} from "@/lib/alerts";
import { PageSEO } from "@/components/PageSEO";
import { GpsRouteMap, type MapGpsPoint } from "@/components/GpsRouteMap";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

interface VehicleSummary {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
  next_oil_change: number | null;
}

interface GpsImport {
  id: string;
  file_name: string;
  source: string;
  started_at: string;
  ended_at: string;
  point_count: number;
  distance_km: number;
  ignored_segments: number;
  mileage_added: number;
  created_at: string;
}

interface GpsDevice {
  id: string;
  imei: string;
  is_active: boolean;
  last_seen_at: string | null;
  last_latitude: number | null;
  last_longitude: number | null;
}

interface PendingImport {
  fileName: string;
  source: "csv" | "gpx";
  contentHash: string;
  points: GpsPoint[];
  analysis: GpsAnalysis;
}

async function hashFile(contents: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(contents));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const VehicleGps = () => {
  const { vehicleId } = useParams<{ vehicleId: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { companyId, fleetId } = useTenant();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [vehicle, setVehicle] = useState<VehicleSummary | null>(null);
  const [maintenances, setMaintenances] = useState<AlertMaintenance[]>([]);
  const [imports, setImports] = useState<GpsImport[]>([]);
  const [selectedImportId, setSelectedImportId] = useState<string | null>(null);
  const [savedPoints, setSavedPoints] = useState<MapGpsPoint[]>([]);
  const [device, setDevice] = useState<GpsDevice | null>(null);
  const [imei, setImei] = useState("");
  const [savingDevice, setSavingDevice] = useState(false);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [updateMileage, setUpdateMileage] = useState(true);
  const [loading, setLoading] = useState(true);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);

  const numberFormat = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }),
    [i18n.language]
  );
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" }),
    [i18n.language]
  );

  const fetchVehicle = useCallback(async () => {
    if (!vehicleId || !companyId) return;
    let query = (supabase as any).from("vehicles").select("id, model, plate_number, mileage, next_oil_change").eq("id", vehicleId).eq("company_id", companyId);
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data, error } = await query.single();
    if (error) {
      toast({ title: t("common.error"), description: t("gps.loadError"), variant: "destructive" });
      navigate("/vehicle");
      return;
    }
    setVehicle(data);
  }, [vehicleId, companyId, fleetId, navigate, t, toast]);

  const fetchImports = useCallback(async () => {
    if (!vehicleId || !companyId) return;
    let query = (supabase as any).from("vehicle_gps_imports").select("id, file_name, source, started_at, ended_at, point_count, distance_km, ignored_segments, mileage_added, created_at").eq("vehicle_id", vehicleId).eq("company_id", companyId).order("created_at", { ascending: false }).limit(100);
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data, error } = await query;
    if (error) {
      toast({ title: t("common.error"), description: t("gps.loadError"), variant: "destructive" });
      return;
    }
    const list = data || [];
    setImports(list);
    setSelectedImportId((prev) => {
      if (prev && list.some((item) => item.id === prev)) return prev;
      return list[0]?.id ?? null;
    });
  }, [vehicleId, companyId, fleetId, t, toast]);

  const fetchDevice = useCallback(async () => {
    if (!vehicleId || !companyId) return;
    let query = (supabase as any).from("vehicle_gps_devices").select("id, imei, is_active, last_seen_at, last_latitude, last_longitude").eq("vehicle_id", vehicleId).eq("company_id", companyId);
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data, error } = await query.maybeSingle();
    if (error) {
      toast({ title: t("common.error"), description: t("gps.loadError"), variant: "destructive" });
      return;
    }
    setDevice(data);
  }, [vehicleId, companyId, fleetId, t, toast]);

  const fetchMaintenances = useCallback(async () => {
    if (!vehicleId || !companyId) return;
    let query = (supabase as any).from("maintenance").select("id, vehicle_id, type, status, date, created_at, last_oil_change_km, oil_change_interval, next_oil_change_km").eq("vehicle_id", vehicleId).eq("company_id", companyId);
    if (fleetId) query = query.eq("fleet_id", fleetId);
    const { data } = await query;
    setMaintenances(data || []);
  }, [vehicleId, companyId, fleetId]);

  useEffect(() => {
    if (!selectedImportId || !vehicleId || !companyId) {
      setSavedPoints([]);
      return;
    }
    let active = true;
    const loadPoints = async () => {
      let query = (supabase as any).from("vehicle_gps_points").select("latitude, longitude, recorded_at").eq("vehicle_id", vehicleId).eq("company_id", companyId).eq("import_id", selectedImportId).order("recorded_at", { ascending: true }).limit(2000);
      if (fleetId) query = query.eq("fleet_id", fleetId);
      const { data, error } = await query;
      if (!error && active) {
        setSavedPoints(data || []);
      }
    };
    void loadPoints();
    return () => {
      active = false;
    };
  }, [selectedImportId, vehicleId, companyId, fleetId]);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchVehicle(), fetchImports(), fetchDevice(), fetchMaintenances()]).finally(() =>
      setLoading(false)
    );
  }, [fetchVehicle, fetchImports, fetchDevice, fetchMaintenances]);

  const parseErrorMessage = (error: unknown) => {
    if (error instanceof GpsParseError) return t(`gps.errors.${error.code}`);
    return t("gps.errors.invalid_csv");
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPending(null);
    if (file.size > MAX_FILE_SIZE) {
      toast({
        title: t("common.error"),
        description: t("gps.errors.file_too_large"),
        variant: "destructive",
      });
      event.target.value = "";
      return;
    }

    setReading(true);
    try {
      const contents = await file.text();
      const points = parseGpsFile(file.name, contents);
      const [analysis, contentHash] = await Promise.all([
        Promise.resolve(analyzeGpsPoints(points)),
        hashFile(contents),
      ]);
      setPending({
        fileName: file.name,
        source: file.name.toLowerCase().endsWith(".gpx") ? "gpx" : "csv",
        contentHash,
        points,
        analysis,
      });
    } catch (error) {
      toast({
        title: t("common.error"),
        description: parseErrorMessage(error),
        variant: "destructive",
      });
      event.target.value = "";
    } finally {
      setReading(false);
    }
  };

  const handleImport = async () => {
    if (!pending || !vehicleId) return;
    setImporting(true);
    try {
      const { data, error } = await (supabase as any).rpc("import_vehicle_gps_history", {
        p_vehicle_id: vehicleId,
        p_points: pending.points as unknown as Json,
        p_file_name: pending.fileName,
        p_source: pending.source,
        p_content_hash: pending.contentHash,
        p_update_mileage: updateMileage,
      });
      if (error) {
        const duplicate =
          /gps_import_duplicate|gps_points_already_imported|duplicate key/i.test(error.message);
        throw new Error(duplicate ? t("gps.errors.duplicate") : t("gps.errors.import_failed"));
      }
      const result = data as { status?: string; distance_km?: number; mileage_added?: number };
      if (result.status !== "imported") throw new Error(t("gps.errors.import_failed"));

      toast({
        title: t("gps.importSuccess"),
        description: t("gps.importSuccessDescription", {
          distance: numberFormat.format(Number(result.distance_km || 0)),
          added: numberFormat.format(Number(result.mileage_added || 0)),
        }),
      });
      setPending(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await Promise.all([fetchVehicle(), fetchImports(), fetchMaintenances()]);
      triggerAlertsRefresh();
    } catch (error) {
      toast({
        title: t("common.error"),
        description: error instanceof Error ? error.message : t("gps.errors.import_failed"),
        variant: "destructive",
      });
    } finally {
      setImporting(false);
    }
  };

  const handleRegisterDevice = async () => {
    if (!vehicleId || !companyId) return;
    const normalizedImei = imei.trim();
    if (!/^\d{15}$/.test(normalizedImei)) {
      toast({ title: t("common.error"), description: t("gps.invalidImei"), variant: "destructive" });
      return;
    }

    setSavingDevice(true);
    try {
      const { error } = await (supabase as any).rpc("register_teltonika_device", {
        p_vehicle_id: vehicleId,
        p_imei: normalizedImei,
      });
      if (error) {
        const assigned = /imei_already_assigned|duplicate key/i.test(error.message);
        throw new Error(assigned ? t("gps.imeiAssigned") : t("gps.trackerError"));
      }
      toast({ title: t("gps.trackerConnected"), description: t("gps.trackerConnectedSuccess") });
      setImei("");
      await fetchDevice();
    } catch (error) {
      toast({
        title: t("common.error"),
        description: error instanceof Error ? error.message : t("gps.trackerError"),
        variant: "destructive",
      });
    } finally {
      setSavingDevice(false);
    }
  };

  const handleUnregisterDevice = async () => {
    if (!vehicleId || !companyId) return;
    setSavingDevice(true);
    try {
      const { error } = await (supabase as any).rpc("unregister_teltonika_device", {
        p_vehicle_id: vehicleId,
      });
      if (error) throw new Error(t("gps.trackerError"));
      toast({ title: t("gps.trackerDisconnected") });
      setDevice(null);
    } catch (error) {
      toast({
        title: t("common.error"),
        description: error instanceof Error ? error.message : t("gps.trackerError"),
        variant: "destructive",
      });
    } finally {
      setSavingDevice(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!vehicle) return null;

  const totalDistance = imports.reduce((sum, item) => sum + Number(item.distance_km), 0);
  const oilMetrics = computeVehicleOilChangeMetrics(vehicle, maintenances);
  const oilRemaining = oilMetrics.kmRemaining;

  const selectedImport = imports.find((item) => item.id === selectedImportId) ?? null;
  const activeMapPoints: MapGpsPoint[] = pending
    ? pending.points.map((p) => ({
        latitude: p.latitude,
        longitude: p.longitude,
        recorded_at: p.recorded_at,
      }))
    : savedPoints;

  const trackerPosition =
    device && device.last_latitude !== null && device.last_longitude !== null
      ? {
          latitude: Number(device.last_latitude),
          longitude: Number(device.last_longitude),
          lastSeenAt: device.last_seen_at,
          imei: device.imei,
        }
      : null;

  return (
    <div className="space-y-6">
      <PageSEO title={t("gps.title")} description={t("gps.seoDescription")} />
      <Button variant="ghost" onClick={() => navigate("/vehicle")} className="px-0">
        <ArrowLeft className="mr-2 h-4 w-4" />
        {t("gps.back")}
      </Button>

      <div>
        <h1 className="text-2xl font-bold text-foreground sm:text-3xl">{t("gps.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground sm:text-base">
          {vehicle.model} · {vehicle.plate_number}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">{t("gps.subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("gps.totalDistance")}
            </CardTitle>
            <Navigation className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{numberFormat.format(totalDistance)} km</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("gps.currentMileage")}
            </CardTitle>
            <Gauge className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{numberFormat.format(vehicle.mileage)} km</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("gps.oilStatus")}
            </CardTitle>
            <Wrench className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            {oilRemaining === null ? (
              <p className="text-sm text-muted-foreground">{t("gps.noOilChange")}</p>
            ) : (
              <>
                <p
                  className={`text-2xl font-bold ${
                    oilRemaining <= 0
                      ? "text-destructive"
                      : oilRemaining <= OIL_CHANGE_KM_THRESHOLD
                        ? "text-warning"
                        : "text-foreground"
                  }`}
                >
                  {numberFormat.format(Math.abs(oilRemaining))} km
                </p>
                <p className="text-xs text-muted-foreground">
                  {oilRemaining <= 0 ? t("gps.oilOverdue") : t("gps.kmRemaining")}
                </p>
                {oilMetrics.kmSinceLastOilChange !== null && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("gps.oilSinceLastWithInterval", {
                      km: numberFormat.format(oilMetrics.kmSinceLastOilChange),
                      interval: numberFormat.format(oilMetrics.intervalKm),
                    })}
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {oilRemaining !== null && oilRemaining <= OIL_CHANGE_KM_THRESHOLD && (
        <div
          className={`flex items-start gap-3 rounded-lg border p-4 ${
            oilRemaining <= 0
              ? "border-destructive/30 bg-destructive/10"
              : "border-warning/30 bg-warning/10"
          }`}
        >
          <TriangleAlert
            className={`mt-0.5 h-5 w-5 shrink-0 ${
              oilRemaining <= 0 ? "text-destructive" : "text-warning"
            }`}
          />
          <div className="flex-1">
            <p className="font-medium">
              {oilRemaining <= 0
                ? t("gps.oilOverdueAlert")
                : t("gps.oilSoonAlert", { km: numberFormat.format(oilRemaining) })}
            </p>
            {oilMetrics.kmSinceLastOilChange !== null && (
              <p className="text-sm text-muted-foreground">
                {t("gps.oilSinceLastWithInterval", {
                  km: numberFormat.format(oilMetrics.kmSinceLastOilChange),
                  interval: numberFormat.format(oilMetrics.intervalKm),
                })}
              </p>
            )}
            <Button
              variant="link"
              className="h-auto px-0"
              onClick={() => navigate("/maintenance")}
            >
              {t("gps.maintenanceLink")}
            </Button>
          </div>
        </div>
      )}

      {/* Interactive GPS Map Visualization */}
      <GpsRouteMap
        points={activeMapPoints}
        sourceLabel={pending ? pending.fileName : selectedImport?.file_name}
        isPreview={Boolean(pending)}
        trackerPosition={trackerPosition}
        vehicleLabel={`${vehicle.model} (${vehicle.plate_number})`}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-primary" />
            {t("gps.trackerTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("gps.trackerDescription")}</p>
          {device ? (
            <div className="flex flex-col justify-between gap-4 rounded-lg border bg-muted/40 p-4 sm:flex-row sm:items-center">
              <div>
                <p className="font-medium">{t("gps.trackerConnected")}</p>
                <p className="text-sm text-muted-foreground">IMEI : {device.imei}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {device.last_seen_at
                    ? t("gps.lastSeen", { date: dateFormat.format(new Date(device.last_seen_at)) })
                    : t("gps.trackerWaiting")}
                </p>
              </div>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" disabled={savingDevice}>
                    <Trash2 className="mr-2 h-4 w-4" />
                    {t("gps.disconnectTracker")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("gps.disconnectTitle")}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t("gps.disconnectDescription")}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("gps.cancel")}</AlertDialogCancel>
                    <AlertDialogAction onClick={handleUnregisterDevice}>
                      {t("gps.confirmDisconnect")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="tracker-imei">{t("gps.imeiLabel")}</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="tracker-imei"
                    value={imei}
                    onChange={(event) =>
                      setImei(event.target.value.replace(/\D/g, "").slice(0, 15))
                    }
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={15}
                    placeholder="864504062123456"
                    aria-describedby="tracker-imei-help"
                    disabled={savingDevice}
                  />
                  <Button
                    onClick={handleRegisterDevice}
                    disabled={savingDevice}
                    className="shrink-0"
                  >
                    <Radio className="mr-2 h-4 w-4" />
                    {savingDevice ? t("gps.connectingTracker") : t("gps.connectTracker")}
                  </Button>
                </div>
                <p id="tracker-imei-help" className="text-xs text-muted-foreground">
                  {t("gps.imeiHelp")}
                </p>
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("gps.trackerSetup")}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileUp className="h-5 w-5" />
            {t("gps.importTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("gps.importDescription")}</p>
          <div className="space-y-2">
            <Label htmlFor="gps-file">{t("gps.chooseFile")}</Label>
            <Input
              ref={fileInputRef}
              id="gps-file"
              type="file"
              accept=".csv,.gpx,text/csv,text/gpx,application/gpx+xml"
              onChange={handleFile}
              disabled={reading || importing}
            />
            <p className="text-xs text-muted-foreground">{t("gps.fileRequirements")}</p>
          </div>

          {pending && (
            <div className="space-y-4 rounded-lg border bg-muted/40 p-4">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <p className="font-medium">{pending.fileName}</p>
                  <p className="text-sm text-muted-foreground">
                    {t("gps.points", { count: pending.points.length })}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xl font-bold">
                    {numberFormat.format(pending.analysis.distanceKm)} km
                  </p>
                  <p className="text-xs text-muted-foreground">{t("gps.estimatedDistance")}</p>
                </div>
              </div>
              {pending.analysis.ignoredSegments > 0 && (
                <p className="text-sm text-warning">
                  {t("gps.ignoredSegments", { count: pending.analysis.ignoredSegments })}
                </p>
              )}
              <div className="flex items-start space-x-3">
                <Checkbox
                  id="update-mileage"
                  checked={updateMileage}
                  onCheckedChange={(checked) => setUpdateMileage(checked === true)}
                />
                <div className="space-y-1">
                  <Label htmlFor="update-mileage">{t("gps.updateMileage")}</Label>
                  <p className="text-xs text-muted-foreground">{t("gps.updateMileageHelp")}</p>
                </div>
              </div>
              <Button onClick={handleImport} disabled={importing} className="w-full sm:w-auto">
                <MapPin className="mr-2 h-4 w-4" />
                {importing ? t("gps.importing") : t("gps.importButton")}
              </Button>
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("gps.privacy")}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("gps.historyTitle")}</CardTitle>
          {imports.length > 0 && (
            <p className="text-xs text-muted-foreground">{t("gps.mapClickRowHint")}</p>
          )}
        </CardHeader>
        <CardContent className="overflow-x-auto p-0 sm:p-6 sm:pt-0">
          {imports.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{t("gps.noHistory")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("gps.file")}</TableHead>
                  <TableHead>{t("gps.period")}</TableHead>
                  <TableHead>{t("gps.positions")}</TableHead>
                  <TableHead className="text-right">{t("gps.distance")}</TableHead>
                  <TableHead className="text-right">{t("gps.mileageAdded")}</TableHead>
                  <TableHead className="text-right">{t("gps.anomalies")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {imports.map((item) => {
                  const isSelected = !pending && selectedImportId === item.id;
                  return (
                    <TableRow
                      key={item.id}
                      onClick={() => {
                        setPending(null);
                        setSelectedImportId(item.id);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-primary/10 hover:bg-primary/15" : "hover:bg-muted/50"
                      }`}
                    >
                      <TableCell className="max-w-[180px]">
                        <span className="block truncate font-medium">{item.file_name}</span>
                        <span className="text-xs uppercase text-muted-foreground">
                          {item.source === "teltonika_fmb150" ? "FMB150" : item.source}
                        </span>
                      </TableCell>
                      <TableCell className="min-w-[220px] text-xs">
                        {dateFormat.format(new Date(item.started_at))}
                        <br />
                        <span className="text-muted-foreground">
                          {dateFormat.format(new Date(item.ended_at))}
                        </span>
                      </TableCell>
                      <TableCell>{item.point_count}</TableCell>
                      <TableCell className="text-right font-medium">
                        {numberFormat.format(Number(item.distance_km))} km
                      </TableCell>
                      <TableCell className="text-right">
                        {item.mileage_added > 0
                          ? `+${numberFormat.format(item.mileage_added)} km`
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right">{item.ignored_segments}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default VehicleGps;
