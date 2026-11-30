import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import { MapPin, Navigation, Radio } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface MapGpsPoint {
  latitude: number;
  longitude: number;
  recorded_at?: string;
}

export interface MapTrackerPosition {
  latitude: number;
  longitude: number;
  lastSeenAt?: string | null;
  imei?: string;
}

export interface FleetMarkerPosition {
  vehicleId: string;
  vehicleLabel: string;
  latitude: number;
  longitude: number;
  imei?: string;
  lastSeenAt?: string | null;
  mileage?: number;
}

interface GpsRouteMapProps {
  points: MapGpsPoint[];
  sourceLabel?: string;
  isPreview?: boolean;
  trackerPosition?: MapTrackerPosition | null;
  vehicleLabel?: string;
  fleetMarkers?: FleetMarkerPosition[];
  onSelectFleetVehicle?: (vehicleId: string) => void;
}

const DEFAULT_CENTER = { lat: 5.36, lng: -4.0083 }; // Abidjan fallback when no points exist

interface RouteOverlayProps {
  points: MapGpsPoint[];
  trackerPosition?: MapTrackerPosition | null;
  fleetMarkers?: FleetMarkerPosition[];
}

const RouteOverlay = ({ points, trackerPosition, fleetMarkers }: RouteOverlayProps) => {
  const map = useMap();
  const mapsLib = useMapsLibrary("maps");
  const coreLib = useMapsLibrary("core");

  useEffect(() => {
    if (!map || !mapsLib || points.length < 2) return;

    const path = points.map((pt) => ({ lat: pt.latitude, lng: pt.longitude }));
    const polyline = new mapsLib.Polyline({
      path,
      geodesic: true,
      strokeColor: "#2563eb",
      strokeOpacity: 0.9,
      strokeWeight: 4,
    });
    polyline.setMap(map);

    return () => {
      polyline.setMap(null);
    };
  }, [map, mapsLib, points]);

  useEffect(() => {
    if (!map || !coreLib) return;
    const fleetCount = fleetMarkers?.length ?? 0;
    const totalMarkers = points.length + (trackerPosition ? 1 : 0) + fleetCount;
    if (totalMarkers === 0) return;

    if (totalMarkers === 1) {
      const single = points[0] ?? trackerPosition ?? fleetMarkers![0];
      map.setCenter({ lat: single.latitude, lng: single.longitude });
      map.setZoom(14);
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    points.forEach((pt) => bounds.extend({ lat: pt.latitude, lng: pt.longitude }));
    if (trackerPosition) {
      bounds.extend({ lat: trackerPosition.latitude, lng: trackerPosition.longitude });
    }
    fleetMarkers?.forEach((m) => bounds.extend({ lat: m.latitude, lng: m.longitude }));
    map.fitBounds(bounds, 48);
  }, [map, coreLib, points, trackerPosition, fleetMarkers]);

  return null;
};

interface InteractiveMarkersProps {
  points: MapGpsPoint[];
  trackerPosition?: MapTrackerPosition | null;
  vehicleLabel?: string;
  fleetMarkers?: FleetMarkerPosition[];
  onSelectFleetVehicle?: (vehicleId: string) => void;
  dateFormat: Intl.DateTimeFormat;
}

const InteractiveMarkers = ({
  points,
  trackerPosition,
  vehicleLabel,
  fleetMarkers,
  onSelectFleetVehicle,
  dateFormat,
}: InteractiveMarkersProps) => {
  const { t } = useTranslation();
  const [selectedMarker, setSelectedMarker] = useState<string | null>(null);

  const startPoint = points[0] ?? null;
  const endPoint = points.length > 1 ? points[points.length - 1] : null;
  const selectedFleet =
    selectedMarker && selectedMarker.startsWith("fleet:")
      ? fleetMarkers?.find((m) => `fleet:${m.vehicleId}` === selectedMarker) ?? null
      : null;

  return (
    <>
      {startPoint && (
        <AdvancedMarker
          position={{ lat: startPoint.latitude, lng: startPoint.longitude }}
          title={t("gps.mapStartMarker")}
          onClick={() => setSelectedMarker("start")}
        >
          <Pin background="#16a34a" glyphColor="#ffffff" borderColor="#14532d" />
        </AdvancedMarker>
      )}

      {endPoint && (
        <AdvancedMarker
          position={{ lat: endPoint.latitude, lng: endPoint.longitude }}
          title={t("gps.mapEndMarker")}
          onClick={() => setSelectedMarker("end")}
        >
          <Pin background="#dc2626" glyphColor="#ffffff" borderColor="#7f1d1d" />
        </AdvancedMarker>
      )}

      {trackerPosition && (
        <AdvancedMarker
          position={{ lat: trackerPosition.latitude, lng: trackerPosition.longitude }}
          title={t("gps.mapTrackerMarker")}
          onClick={() => setSelectedMarker("tracker")}
        >
          <Pin background="#2563eb" glyphColor="#ffffff" borderColor="#1e3a8a" />
        </AdvancedMarker>
      )}

      {fleetMarkers?.map((marker) => (
        <AdvancedMarker
          key={marker.vehicleId}
          position={{ lat: marker.latitude, lng: marker.longitude }}
          title={marker.vehicleLabel}
          onClick={() => setSelectedMarker(`fleet:${marker.vehicleId}`)}
        >
          <Pin background="#2563eb" glyphColor="#ffffff" borderColor="#1e3a8a" />
        </AdvancedMarker>
      ))}

      {selectedMarker === "start" && startPoint && (
        <InfoWindow
          position={{ lat: startPoint.latitude, lng: startPoint.longitude }}
          onCloseClick={() => setSelectedMarker(null)}
        >
          <div className="space-y-1 text-xs text-slate-900">
            <p className="font-semibold">{t("gps.mapStartMarker")}</p>
            <p>
              {startPoint.latitude.toFixed(5)}, {startPoint.longitude.toFixed(5)}
            </p>
            {startPoint.recorded_at && (
              <p className="text-slate-600">{dateFormat.format(new Date(startPoint.recorded_at))}</p>
            )}
          </div>
        </InfoWindow>
      )}

      {selectedMarker === "end" && endPoint && (
        <InfoWindow
          position={{ lat: endPoint.latitude, lng: endPoint.longitude }}
          onCloseClick={() => setSelectedMarker(null)}
        >
          <div className="space-y-1 text-xs text-slate-900">
            <p className="font-semibold">{t("gps.mapEndMarker")}</p>
            <p>
              {endPoint.latitude.toFixed(5)}, {endPoint.longitude.toFixed(5)}
            </p>
            {endPoint.recorded_at && (
              <p className="text-slate-600">{dateFormat.format(new Date(endPoint.recorded_at))}</p>
            )}
          </div>
        </InfoWindow>
      )}

      {selectedMarker === "tracker" && trackerPosition && (
        <InfoWindow
          position={{ lat: trackerPosition.latitude, lng: trackerPosition.longitude }}
          onCloseClick={() => setSelectedMarker(null)}
        >
          <div className="space-y-1 text-xs text-slate-900">
            <p className="font-semibold">
              {vehicleLabel ? `${vehicleLabel} · ` : ""}
              {t("gps.mapTrackerMarker")}
            </p>
            {trackerPosition.imei && <p>IMEI: {trackerPosition.imei}</p>}
            <p>
              {trackerPosition.latitude.toFixed(5)}, {trackerPosition.longitude.toFixed(5)}
            </p>
            {trackerPosition.lastSeenAt && (
              <p className="text-slate-600">
                {dateFormat.format(new Date(trackerPosition.lastSeenAt))}
              </p>
            )}
          </div>
        </InfoWindow>
      )}

      {selectedFleet && (
        <InfoWindow
          position={{ lat: selectedFleet.latitude, lng: selectedFleet.longitude }}
          onCloseClick={() => setSelectedMarker(null)}
        >
          <div className="space-y-1.5 text-xs text-slate-900">
            <p className="font-semibold">{selectedFleet.vehicleLabel}</p>
            {selectedFleet.imei && <p>IMEI: {selectedFleet.imei}</p>}
            {selectedFleet.mileage !== undefined && (
              <p>{selectedFleet.mileage.toLocaleString()} km</p>
            )}
            <p>
              {selectedFleet.latitude.toFixed(5)}, {selectedFleet.longitude.toFixed(5)}
            </p>
            {selectedFleet.lastSeenAt && (
              <p className="text-slate-600">
                {dateFormat.format(new Date(selectedFleet.lastSeenAt))}
              </p>
            )}
            {onSelectFleetVehicle && (
              <Button
                type="button"
                size="sm"
                className="mt-1 h-7 w-full text-xs"
                onClick={() => onSelectFleetVehicle(selectedFleet.vehicleId)}
              >
                {t("gps.manageVehicleGps")}
              </Button>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

function buildSvgPolylinePoints(points: MapGpsPoint[]): string {
  if (points.length === 0) return "";
  let minLat = points[0].latitude;
  let maxLat = points[0].latitude;
  let minLng = points[0].longitude;
  let maxLng = points[0].longitude;

  for (const pt of points) {
    if (pt.latitude < minLat) minLat = pt.latitude;
    if (pt.latitude > maxLat) maxLat = pt.latitude;
    if (pt.longitude < minLng) minLng = pt.longitude;
    if (pt.longitude > maxLng) maxLng = pt.longitude;
  }

  const latSpan = Math.max(0.0001, maxLat - minLat);
  const lngSpan = Math.max(0.0001, maxLng - minLng);

  return points
    .map((pt) => {
      const x = 16 + ((pt.longitude - minLng) / lngSpan) * 288;
      const y = 124 - ((pt.latitude - minLat) / latSpan) * 108;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export const GpsRouteMap = ({
  points,
  sourceLabel,
  isPreview = false,
  trackerPosition,
  vehicleLabel,
  fleetMarkers,
  onSelectFleetVehicle,
}: GpsRouteMapProps) => {
  const { t, i18n } = useTranslation();
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  useEffect(() => {
    const onQuota = () => setQuotaBlocked(true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener("gmp-quota-exceeded", onQuota);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.removeEventListener("gmp-quota-exceeded", onQuota);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" }),
    [i18n.language]
  );

  // Sample down very large client-side track arrays cleanly for crisp polyline rendering
  const sampledPoints = useMemo(() => {
    if (points.length <= 800) return points;
    const step = Math.ceil(points.length / 800);
    const sampled: MapGpsPoint[] = [];
    for (let i = 0; i < points.length; i += step) {
      sampled.push(points[i]);
    }
    const last = points[points.length - 1];
    if (sampled[sampled.length - 1] !== last) {
      sampled.push(last);
    }
    return sampled;
  }, [points]);

  const hasContent =
    sampledPoints.length > 0 || Boolean(trackerPosition) || (fleetMarkers?.length ?? 0) > 0;
  const initialCenter = useMemo(() => {
    if (sampledPoints.length > 0) {
      return { lat: sampledPoints[0].latitude, lng: sampledPoints[0].longitude };
    }
    if (trackerPosition) {
      return { lat: trackerPosition.latitude, lng: trackerPosition.longitude };
    }
    if (fleetMarkers && fleetMarkers.length > 0) {
      return { lat: fleetMarkers[0].latitude, lng: fleetMarkers[0].longitude };
    }
    return DEFAULT_CENTER;
  }, [sampledPoints, trackerPosition, fleetMarkers]);

  const canRenderInteractiveMap = Boolean(apiKey) && isOnline && !quotaBlocked;

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3">
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
          <MapPin className="h-5 w-5 text-primary" />
          {t("gps.mapTitle")}
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {sourceLabel && (
            <Badge variant={isPreview ? "default" : "secondary"}>
              {isPreview ? t("gps.mapPreviewBadge") : t("gps.mapSavedBadge")} · {sourceLabel}
            </Badge>
          )}
          {(trackerPosition || (fleetMarkers?.length ?? 0) > 0) && (
            <Badge variant="outline" className="gap-1 border-primary/40 text-primary">
              <Radio className="h-3 w-3" />
              {t("gps.mapLiveBadge")}
            </Badge>
          )}
          {sampledPoints.length > 0 && (
            <Badge variant="outline">
              {t("gps.mapPointsCount", { count: points.length })}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {!hasContent ? (
          <div className="flex h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 p-6 text-center">
            <Navigation className="mb-3 h-10 w-10 text-muted-foreground" />
            <p className="max-w-md text-sm text-muted-foreground">{t("gps.mapNoPoints")}</p>
          </div>
        ) : canRenderInteractiveMap ? (
          <div className="h-[400px] w-full overflow-hidden rounded-lg border border-border sm:h-[460px]">
            <APIProvider apiKey={apiKey!}>
              <GoogleMap
                defaultCenter={initialCenter}
                defaultZoom={12}
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                gestureHandling="greedy"
                className="h-full w-full"
              >
                <RouteOverlay
                  points={sampledPoints}
                  trackerPosition={trackerPosition}
                  fleetMarkers={fleetMarkers}
                />
                <InteractiveMarkers
                  points={sampledPoints}
                  trackerPosition={trackerPosition}
                  vehicleLabel={vehicleLabel}
                  fleetMarkers={fleetMarkers}
                  onSelectFleetVehicle={onSelectFleetVehicle}
                  dateFormat={dateFormat}
                />
              </GoogleMap>
            </APIProvider>
          </div>
        ) : (
          <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
            <p className="text-xs sm:text-sm text-muted-foreground">
              {t("gps.mapNoKeyOrOffline")}
            </p>
            {sampledPoints.length >= 2 && (
              <svg
                viewBox="0 0 320 140"
                className="h-44 w-full rounded-md border border-border bg-background"
                role="img"
                aria-label={t("gps.mapTitle")}
              >
                <polyline
                  fill="none"
                  stroke="hsl(var(--primary))"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={buildSvgPolylinePoints(sampledPoints)}
                />
              </svg>
            )}
            <div className="grid gap-2 text-xs sm:grid-cols-3">
              {sampledPoints[0] && (
                <div className="rounded-md bg-background p-2.5 border border-border">
                  <span className="font-semibold text-accent">{t("gps.mapStartMarker")}: </span>
                  <span>
                    {sampledPoints[0].latitude.toFixed(5)}, {sampledPoints[0].longitude.toFixed(5)}
                  </span>
                </div>
              )}
              {sampledPoints.length > 1 && (
                <div className="rounded-md bg-background p-2.5 border border-border">
                  <span className="font-semibold text-destructive">{t("gps.mapEndMarker")}: </span>
                  <span>
                    {sampledPoints[sampledPoints.length - 1].latitude.toFixed(5)},{" "}
                    {sampledPoints[sampledPoints.length - 1].longitude.toFixed(5)}
                  </span>
                </div>
              )}
              {trackerPosition && (
                <div className="rounded-md bg-background p-2.5 border border-border">
                  <span className="font-semibold text-primary">{t("gps.mapTrackerMarker")}: </span>
                  <span>
                    {trackerPosition.latitude.toFixed(5)}, {trackerPosition.longitude.toFixed(5)}
                  </span>
                </div>
              )}
              {fleetMarkers?.map((m) => (
                <div key={m.vehicleId} className="rounded-md bg-background p-2.5 border border-border">
                  <span className="font-semibold text-primary">{m.vehicleLabel}: </span>
                  <span>
                    {m.latitude.toFixed(5)}, {m.longitude.toFixed(5)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
