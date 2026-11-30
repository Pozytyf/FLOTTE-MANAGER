export interface Alert {
  id: string;
  type: "oil_change" | "insurance" | "inspection" | "license" | "document";
  title: string;
  message: string;
  severity: "warning" | "error";
  vehicleId?: string;
  driverId?: string;
  daysRemaining: number;
}

export interface AlertVehicle {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
  next_oil_change?: number | null;
  insurance_expiry?: string | null;
  technical_inspection_expiry?: string | null;
}

export interface AlertMaintenance {
  id: string;
  vehicle_id: string | null;
  type: string;
  status: string;
  date: string;
  created_at?: string;
  last_oil_change_km?: number | null;
  oil_change_interval?: number | null;
  next_oil_change_km?: number | null;
}

export interface AlertDriver {
  id: string;
  first_name: string;
  last_name: string;
  license_expiry?: string | null;
}

export interface AlertDocument {
  id: string;
  name: string;
  doc_type: string;
  expiry_date?: string | null;
  alert_days?: number | null;
}

/** Thresholds saved by the user in Settings (days before the deadline). */
export interface AlertThresholds {
  insurance_alert_days: number;
  inspection_alert_days: number;
  license_alert_days: number;
  push_enabled: boolean;
}

export const DEFAULT_ALERT_THRESHOLDS: AlertThresholds = {
  insurance_alert_days: 30,
  inspection_alert_days: 30,
  license_alert_days: 30,
  push_enabled: false,
};

/** Oil change is mileage-based: trigger alert within 1,000 km of the interval target. */
export const OIL_CHANGE_KM_THRESHOLD = 1000;
export const DEFAULT_OIL_CHANGE_INTERVAL_KM = 5000;
const ERROR_DAYS = 7;

export interface VehicleOilChangeMetrics {
  lastOilChangeKm: number | null;
  intervalKm: number;
  nextOilChangeKm: number | null;
  kmSinceLastOilChange: number | null;
  kmRemaining: number | null;
}

export function isOilChangeMaintenanceType(type: string | null | undefined): boolean {
  if (!type) return false;
  const lower = type.toLowerCase();
  return lower.includes("vidange") || lower.includes("oil");
}

function selectLatestOilMaintenance(
  vehicleId: string,
  oilMaintenances: AlertMaintenance[] | undefined
): AlertMaintenance | null {
  if (!oilMaintenances || oilMaintenances.length === 0) return null;
  const candidates = oilMaintenances.filter(
    (m) =>
      m.vehicle_id === vehicleId &&
      isOilChangeMaintenanceType(m.type) &&
      (m.last_oil_change_km !== null && m.last_oil_change_km !== undefined ||
        (m.next_oil_change_km !== null && m.next_oil_change_km !== undefined))
  );
  if (candidates.length === 0) return null;

  // Prefer completed records with a recorded odometer baseline; sort newest first
  const sorted = [...candidates].sort((a, b) => {
    const aCompleted = a.status === "completed" ? 1 : 0;
    const bCompleted = b.status === "completed" ? 1 : 0;
    if (aCompleted !== bCompleted) return bCompleted - aCompleted;
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return (b.created_at ?? "").localeCompare(a.created_at ?? "");
  });
  return sorted[0] ?? null;
}

export function computeVehicleOilChangeMetrics(
  vehicle: Pick<AlertVehicle, "id" | "mileage" | "next_oil_change">,
  oilMaintenances?: AlertMaintenance[]
): VehicleOilChangeMetrics {
  const latestRecord = selectLatestOilMaintenance(vehicle.id, oilMaintenances);
  const intervalKm =
    latestRecord?.oil_change_interval && latestRecord.oil_change_interval > 0
      ? latestRecord.oil_change_interval
      : DEFAULT_OIL_CHANGE_INTERVAL_KM;

  const recordNext =
    latestRecord?.next_oil_change_km ??
    (latestRecord?.last_oil_change_km != null
      ? latestRecord.last_oil_change_km + intervalKm
      : null);

  let lastOilChangeKm: number | null = latestRecord?.last_oil_change_km ?? null;
  let nextOilChangeKm: number | null = vehicle.next_oil_change ?? recordNext;

  // If maintenance recorded an oil change target higher/newer or vehicle target is unset, align cleanly
  if (lastOilChangeKm !== null && recordNext !== null && vehicle.next_oil_change != null) {
    if (vehicle.next_oil_change !== recordNext) {
      // User updated next_oil_change directly on the vehicle card
      nextOilChangeKm = vehicle.next_oil_change;
      if (vehicle.next_oil_change > recordNext) {
        lastOilChangeKm = Math.max(0, vehicle.next_oil_change - intervalKm);
      }
    } else {
      nextOilChangeKm = recordNext;
    }
  } else if (lastOilChangeKm === null && vehicle.next_oil_change != null) {
    lastOilChangeKm = Math.max(0, vehicle.next_oil_change - intervalKm);
  }

  const kmSinceLastOilChange =
    lastOilChangeKm !== null ? Math.max(0, vehicle.mileage - lastOilChangeKm) : null;

  const kmRemaining =
    nextOilChangeKm !== null
      ? nextOilChangeKm - vehicle.mileage
      : kmSinceLastOilChange !== null
        ? intervalKm - kmSinceLastOilChange
        : null;

  return {
    lastOilChangeKm,
    intervalKm,
    nextOilChangeKm,
    kmSinceLastOilChange,
    kmRemaining,
  };
}

function validDays(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 365 ? value : fallback;
}

export function normalizeThresholds(row: Partial<Record<keyof AlertThresholds, unknown>> | null | undefined): AlertThresholds {
  if (!row) return { ...DEFAULT_ALERT_THRESHOLDS };
  return {
    insurance_alert_days: validDays(row.insurance_alert_days, DEFAULT_ALERT_THRESHOLDS.insurance_alert_days),
    inspection_alert_days: validDays(row.inspection_alert_days, DEFAULT_ALERT_THRESHOLDS.inspection_alert_days),
    license_alert_days: validDays(row.license_alert_days, DEFAULT_ALERT_THRESHOLDS.license_alert_days),
    push_enabled: row.push_enabled === true,
  };
}

export function daysUntil(dateStr: string, today: Date): number {
  return Math.ceil((new Date(dateStr).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function computeAlerts(
  input: {
    vehicles: AlertVehicle[];
    drivers: AlertDriver[];
    documents: AlertDocument[];
    oilMaintenances?: AlertMaintenance[];
  },
  thresholds: AlertThresholds,
  today: Date,
  lang: "fr" | "en" = "fr",
): Alert[] {
  const isEn = lang === "en";
  const numLocale = isEn ? "en-US" : "fr-FR";
  const list: Alert[] = [];

  for (const vehicle of input.vehicles) {
    const label = `${vehicle.model} (${vehicle.plate_number})`;
    const oil = computeVehicleOilChangeMetrics(vehicle, input.oilMaintenances);

    if (oil.kmRemaining !== null && oil.kmRemaining <= OIL_CHANGE_KM_THRESHOLD) {
      const kmSinceText =
        oil.kmSinceLastOilChange !== null
          ? isEn
            ? `${oil.kmSinceLastOilChange.toLocaleString(numLocale)} km driven since last oil change`
            : `${oil.kmSinceLastOilChange.toLocaleString(numLocale)} km parcourus depuis la dernière vidange`
          : "";
      const detail =
        oil.kmRemaining <= 0
          ? kmSinceText
            ? isEn
              ? `${kmSinceText} — Overdue by ${Math.abs(oil.kmRemaining).toLocaleString(numLocale)} km`
              : `${kmSinceText} — Dépassée de ${Math.abs(oil.kmRemaining).toLocaleString(numLocale)} km`
            : isEn
              ? `Overdue by ${Math.abs(oil.kmRemaining).toLocaleString(numLocale)} km`
              : `Dépassée de ${Math.abs(oil.kmRemaining).toLocaleString(numLocale)} km`
          : kmSinceText
            ? isEn
              ? `${kmSinceText} — ${oil.kmRemaining.toLocaleString(numLocale)} km remaining (interval ${oil.intervalKm.toLocaleString(numLocale)} km)`
              : `${kmSinceText} — ${oil.kmRemaining.toLocaleString(numLocale)} km restants (seuil ${oil.intervalKm.toLocaleString(numLocale)} km)`
            : isEn
              ? `${oil.kmRemaining.toLocaleString(numLocale)} km remaining`
              : `${oil.kmRemaining.toLocaleString(numLocale)} km restants`;

      list.push({
        id: `oil-${vehicle.id}`,
        type: "oil_change",
        title:
          oil.kmRemaining <= 0
            ? isEn
              ? "Oil change overdue"
              : "Vidange dépassée"
            : isEn
              ? "Urgent oil change"
              : "Vidange urgente",
        message: `${label} - ${detail}`,
        severity: oil.kmRemaining <= 0 ? "error" : "warning",
        vehicleId: vehicle.id,
        daysRemaining: oil.kmRemaining,
      });
    }

    if (vehicle.insurance_expiry) {
      const d = daysUntil(vehicle.insurance_expiry, today);
      if (d <= thresholds.insurance_alert_days) {
        list.push({
          id: `insurance-${vehicle.id}`,
          type: "insurance",
          title:
            d <= 0
              ? isEn
                ? "Insurance expired"
                : "Assurance expirée"
              : isEn
                ? "Insurance expiring soon"
                : "Assurance bientôt expirée",
          message: `${label} - ${d <= 0 ? (isEn ? "Expired" : "Expirée") : isEn ? `${d} days remaining` : `${d} jours restants`}`,
          severity: d <= ERROR_DAYS ? "error" : "warning",
          vehicleId: vehicle.id,
          daysRemaining: d,
        });
      }
    }
    if (vehicle.technical_inspection_expiry) {
      const d = daysUntil(vehicle.technical_inspection_expiry, today);
      if (d <= thresholds.inspection_alert_days) {
        list.push({
          id: `inspection-${vehicle.id}`,
          type: "inspection",
          title:
            d <= 0
              ? isEn
                ? "Technical inspection expired"
                : "Contrôle technique expiré"
              : isEn
                ? "Technical inspection due soon"
                : "Contrôle technique bientôt",
          message: `${label} - ${d <= 0 ? (isEn ? "Expired" : "Expiré") : isEn ? `${d} days remaining` : `${d} jours restants`}`,
          severity: d <= ERROR_DAYS ? "error" : "warning",
          vehicleId: vehicle.id,
          daysRemaining: d,
        });
      }
    }
  }

  for (const driver of input.drivers) {
    if (!driver.license_expiry) continue;
    const d = daysUntil(driver.license_expiry, today);
    if (d <= thresholds.license_alert_days) {
      list.push({
        id: `license-${driver.id}`,
        type: "license",
        title:
          d <= 0
            ? isEn
              ? "License expired"
              : "Permis expiré"
            : isEn
              ? "License expiring soon"
              : "Permis bientôt expiré",
        message: `${driver.first_name} ${driver.last_name} - ${d <= 0 ? (isEn ? "Expired" : "Expiré") : isEn ? `${d} days remaining` : `${d} jours restants`}`,
        severity: d <= ERROR_DAYS ? "error" : "warning",
        driverId: driver.id,
        daysRemaining: d,
      });
    }
  }

  for (const doc of input.documents) {
    if (!doc.expiry_date) continue;
    const d = daysUntil(doc.expiry_date, today);
    if (d <= validDays(doc.alert_days, 30)) {
      list.push({
        id: `doc-${doc.id}`,
        type: "document",
        title:
          d <= 0
            ? isEn
              ? "Document expired"
              : "Document expiré"
            : isEn
              ? "Document expiring soon"
              : "Document bientôt expiré",
        message: `${doc.name} (${doc.doc_type}) - ${d <= 0 ? (isEn ? "Expired" : "Expiré") : isEn ? `${d} days remaining` : `${d} jours restants`}`,
        severity: d <= ERROR_DAYS ? "error" : "warning",
        daysRemaining: d,
      });
    }
  }

  return list.sort((a, b) => {
    if (a.severity === "error" && b.severity !== "error") return -1;
    if (a.severity !== "error" && b.severity === "error") return 1;
    return a.daysRemaining - b.daysRemaining;
  });
}
