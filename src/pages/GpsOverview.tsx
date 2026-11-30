/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Car, Clock, MapPin, Navigation, Radio, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useTenant } from "@/lib/tenant";
import {
  computeVehicleOilChangeMetrics,
  OIL_CHANGE_KM_THRESHOLD,
  type AlertMaintenance,
} from "@/lib/alerts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageSEO } from "@/components/PageSEO";
import {
  GpsRouteMap,
  type FleetMarkerPosition,
  type MapGpsPoint,
} from "@/components/GpsRouteMap";

interface VehicleRow {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
  next_oil_change: number | null;
  fleet_id?: string | null;
}

interface DeviceRow {
  id: string;
  vehicle_id: string;
  imei: string;
  is_active: boolean;
  last_seen_at: string | null;
  last_latitude: number | null;
  last_longitude: number | null;
  fleet_id?: string | null;
}

interface ImportRow {
  id: string;
  vehicle_id: string;
  file_name: string;
  source: string;
  started_at: string;
  ended_at: string;
  point_count: number;
  distance_km: number;
  mileage_added: number;
  created_at: string;
  fleet_id?: string | null;
}

const GpsOverview = () => {
  const { user } = useAuth();
  const { companyId, fleetId } = useTenant();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [imports, setImports] = useState<ImportRow[]>([]);
  const [maintenances, setMaintenances] = useState<AlertMaintenance[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>("all");
  const [selectedTrackPoints, setSelectedTrackPoints] = useState<MapGpsPoint[]>([]);
  const [loading, setLoading] = useState(true);

  const numberFormat = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }),
    [i18n.language]
  );
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" }),
    [i18n.language]
  );

  const fetchOverview = useCallback(async () => {
    if (!user || !companyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [{ data: vehs }, { data: devs }, { data: imps }, { data: maints }] = await Promise.all([
      (supabase as any).from("vehicles")
        .select("id, model, plate_number, mileage, next_oil_change, fleet_id")
        .eq("company_id", companyId),
      (supabase as any).from("vehicle_gps_devices")
        .select("id, vehicle_id, imei, is_active, last_seen_at, last_latitude, last_longitude, fleet_id")
        .eq("company_id", companyId),
      (supabase as any).from("vehicle_gps_imports")
        .select(
          "id, vehicle_id, file_name, source, started_at, ended_at, point_count, distance_km, mileage_added, created_at, fleet_id"
        )
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(50),
      (supabase as any).from("maintenance")
        .select(
          "id, vehicle_id, type, status, date, created_at, last_oil_change_km, oil_change_interval, next_oil_change_km, fleet_id"
        )
        .eq("company_id", companyId),
    ]);

    const fleetScoped = (rows: any[] | null) => fleetId ? (rows ?? []).filter((row) => row.fleet_id === fleetId) : (rows ?? []);
    setVehicles(fleetScoped(vehs) as VehicleRow[]);
    setDevices(fleetScoped(devs) as DeviceRow[]);
    setImports(fleetScoped(imps) as ImportRow[]);
    setMaintenances(fleetScoped(maints) as AlertMaintenance[]);
    setLoading(false);
  }, [user, companyId, fleetId]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  // When filtering the map on a specific vehicle, load its latest GPS import points
  useEffect(() => {
    if (selectedVehicleId === "all") {
      setSelectedTrackPoints([]);
      return;
    }
    const latestImport = imports.find((imp) => imp.vehicle_id === selectedVehicleId);
    if (!latestImport) {
      setSelectedTrackPoints([]);
      return;
    }
    let active = true;
    const loadPoints = async () => {
      const { data } = await (supabase as any).from("vehicle_gps_points")
        .select("latitude, longitude, recorded_at")
        .eq("vehicle_id", selectedVehicleId)
        .eq("import_id", latestImport.id)
        .order("recorded_at", { ascending: true })
        .limit(2000);
      if (active) {
        setSelectedTrackPoints(data || []);
      }
    };
    void loadPoints();
    return () => {
      active = false;
    };
  }, [selectedVehicleId, imports, companyId, fleetId]);

  const vehicleMap = useMemo(() => {
    const map = new Map<string, VehicleRow>();
    vehicles.forEach((v) => map.set(v.id, v));
    return map;
  }, [vehicles]);

  const fleetMarkers: FleetMarkerPosition[] = useMemo(() => {
    return devices
      .filter((d) => d.last_latitude !== null && d.last_longitude !== null)
      .map((d) => {
        const veh = vehicleMap.get(d.vehicle_id);
        return {
          vehicleId: d.vehicle_id,
          vehicleLabel: veh ? `${veh.model} (${veh.plate_number})` : d.imei,
          latitude: Number(d.last_latitude),
          longitude: Number(d.last_longitude),
          imei: d.imei,
          lastSeenAt: d.last_seen_at,
          mileage: veh?.mileage,
        };
      });
  }, [devices, vehicleMap]);

  const totalDistanceKm = imports.reduce((sum, item) => sum + Number(item.distance_km || 0), 0);
  const activeDevices = devices.filter((d) => d.is_active);
  const latestSignal = useMemo(() => {
    const timestamps = [
      ...devices.map((d) => d.last_seen_at).filter((v): v is string => Boolean(v)),
      ...imports.map((i) => i.created_at),
    ].sort((a, b) => b.localeCompare(a));
    return timestamps[0] ?? null;
  }, [devices, imports]);

  const selectedVehicle =
    selectedVehicleId !== "all" ? vehicleMap.get(selectedVehicleId) ?? null : null;
  const selectedDevice =
    selectedVehicleId !== "all"
      ? devices.find((d) => d.vehicle_id === selectedVehicleId) ?? null
      : null;
  const selectedTrackerPosition =
    selectedDevice &&
    selectedDevice.last_latitude !== null &&
    selectedDevice.last_longitude !== null
      ? {
          latitude: Number(selectedDevice.last_latitude),
          longitude: Number(selectedDevice.last_longitude),
          lastSeenAt: selectedDevice.last_seen_at,
          imei: selectedDevice.imei,
        }
      : null;
  const selectedLatestImport =
    selectedVehicleId !== "all"
      ? imports.find((i) => i.vehicle_id === selectedVehicleId) ?? null
      : null;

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
        title={t("gps.overviewTitle")}
        description={t("gps.seoDescription")}
        path="/gps"
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            {t("gps.overviewTitle")}
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            {t("gps.overviewSubtitle")}
          </p>
        </div>

        {vehicles.length > 0 && (
          <div className="w-full sm:w-72">
            <Select value={selectedVehicleId} onValueChange={setSelectedVehicleId}>
              <SelectTrigger aria-label={t("gps.vehicleMapFilter")}>
                <SelectValue placeholder={t("gps.allVehiclesFleet")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("gps.allVehiclesFleet")}</SelectItem>
                {vehicles.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.model} ({v.plate_number})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("gps.activeTrackers")}
            </CardTitle>
            <Radio className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">
              {activeDevices.length} / {vehicles.length}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("gps.totalDistance")}
            </CardTitle>
            <Navigation className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{numberFormat.format(totalDistanceKm)} km</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {t("gps.lastSync")}
            </CardTitle>
            <Clock className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-base sm:text-lg font-bold">
              {latestSignal ? dateFormat.format(new Date(latestSignal)) : t("gps.noSyncYet")}
            </p>
          </CardContent>
        </Card>
      </div>

      <GpsRouteMap
        points={selectedVehicleId === "all" ? [] : selectedTrackPoints}
        sourceLabel={selectedLatestImport?.file_name}
        trackerPosition={selectedVehicleId === "all" ? null : selectedTrackerPosition}
        vehicleLabel={
          selectedVehicle ? `${selectedVehicle.model} (${selectedVehicle.plate_number})` : undefined
        }
        fleetMarkers={selectedVehicleId === "all" ? fleetMarkers : undefined}
        onSelectFleetVehicle={(vehId) => navigate(`/vehicle/${vehId}/gps`)}
      />

      {vehicles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Car className="mb-3 h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("vehicles.noVehicles")}</p>
            <Button className="mt-4" onClick={() => navigate("/vehicle")}>
              {t("vehicles.addVehicle")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {vehicles.map((veh) => {
            const dev = devices.find((d) => d.vehicle_id === veh.id);
            const vehImports = imports.filter((i) => i.vehicle_id === veh.id);
            const vehDistance = vehImports.reduce((s, i) => s + Number(i.distance_km || 0), 0);
            const oil = computeVehicleOilChangeMetrics(veh, maintenances);

            return (
              <Card key={veh.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
                  <div>
                    <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                      <Car className="h-4 w-4 text-primary" />
                      {veh.model}
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {veh.plate_number} · {veh.mileage.toLocaleString()} km
                    </p>
                  </div>
                  <Badge variant={dev?.is_active ? "default" : "secondary"}>
                    {dev?.is_active ? t("gps.trackerActiveBadge") : t("gps.trackerInactiveBadge")}
                  </Badge>
                </CardHeader>

                <CardContent className="space-y-3 text-sm">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-md bg-muted/40 p-2.5">
                      <p className="text-muted-foreground">{t("gps.totalDistance")}</p>
                      <p className="font-semibold text-sm mt-0.5">
                        {numberFormat.format(vehDistance)} km
                      </p>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2.5">
                      <p className="text-muted-foreground">{t("gps.lastSync")}</p>
                      <p className="font-semibold text-sm mt-0.5 truncate">
                        {dev?.last_seen_at
                          ? dateFormat.format(new Date(dev.last_seen_at))
                          : vehImports[0]
                            ? dateFormat.format(new Date(vehImports[0].created_at))
                            : t("gps.noSyncYet")}
                      </p>
                    </div>
                  </div>

                  {dev && (
                    <p className="text-xs text-muted-foreground">
                      IMEI : <span className="font-mono text-foreground">{dev.imei}</span>
                    </p>
                  )}

                  {oil.kmRemaining !== null && (
                    <div
                      className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs ${
                        oil.kmRemaining <= 0
                          ? "border-destructive/30 bg-destructive/10 text-destructive"
                          : oil.kmRemaining <= OIL_CHANGE_KM_THRESHOLD
                            ? "border-warning/30 bg-warning/10 text-warning"
                            : "border-border bg-muted/20 text-muted-foreground"
                      }`}
                    >
                      <Wrench className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {oil.kmSinceLastOilChange !== null
                          ? t("gps.oilSinceLastWithInterval", {
                              km: numberFormat.format(oil.kmSinceLastOilChange),
                              interval: numberFormat.format(oil.intervalKm),
                            })
                          : `${oil.kmRemaining} ${t("vehicles.kmRemaining")}`}
                      </span>
                    </div>
                  )}

                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => navigate(`/vehicle/${veh.id}/gps`)}
                  >
                    <MapPin className="mr-2 h-4 w-4" />
                    {t("gps.manageVehicleGps")}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t("gps.recentImportsTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0 sm:p-6 sm:pt-0">
          {imports.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{t("gps.noHistory")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("common.vehicle")}</TableHead>
                  <TableHead>{t("gps.file")}</TableHead>
                  <TableHead>{t("gps.period")}</TableHead>
                  <TableHead>{t("gps.positions")}</TableHead>
                  <TableHead className="text-right">{t("gps.distance")}</TableHead>
                  <TableHead className="text-right">{t("gps.mileageAdded")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {imports.slice(0, 15).map((item) => {
                  const veh = vehicleMap.get(item.vehicle_id);
                  return (
                    <TableRow
                      key={item.id}
                      onClick={() => navigate(`/vehicle/${item.vehicle_id}/gps`)}
                      className="cursor-pointer hover:bg-muted/50"
                    >
                      <TableCell className="font-medium">
                        {veh ? `${veh.model} (${veh.plate_number})` : "-"}
                      </TableCell>
                      <TableCell className="max-w-[160px]">
                        <span className="block truncate">{item.file_name}</span>
                        <span className="text-xs uppercase text-muted-foreground">
                          {item.source === "teltonika_fmb150" ? "FMB150" : item.source}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs min-w-[180px]">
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

export default GpsOverview;
