// Pure notification rules. No Deno or network code here so the rules can be unit-tested.

export type NotificationKind =
  | "income"
  | "payment_reminder"
  | "payment_late"
  | "document"
  | "insurance"
  | "inspection"
  | "oil_change"
  | "recurring"
  | "test";

export interface Prefs {
  user_id: string;
  notify_income: boolean;
  notify_payment_reminder: boolean;
  notify_payment_late: boolean;
  notify_documents: boolean;
  notify_insurance: boolean;
  notify_inspection: boolean;
  notify_oil_change: boolean;
  notify_recurring: boolean;
  payment_frequency: "daily" | "weekly" | string;
  /** ISO weekday: 1 = Monday ... 7 = Sunday */
  payment_weekday: number;
  recurring_reminder_days: number;
}

export interface VehicleRow {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
  next_oil_change: number | null;
  insurance_expiry: string | null;
  technical_inspection_expiry: string | null;
}

export interface DocumentRow {
  id: string;
  name: string;
  expiry_date: string | null;
  alert_days: number | null;
}

export interface RecurringRow {
  id: string;
  category: string;
  description: string | null;
  amount: number;
  next_due_date: string;
  end_date: string | null;
  active: boolean;
}

export interface MaintenanceOilRow {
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

export interface PendingNotification {
  kind: NotificationKind;
  ref_key: string;
  subject: string;
  message: string;
}

/** Days before an insurance or inspection deadline when the driver is warned. */
export const EXPIRY_WARNING_DAYS = 7;
/** Default warning window for uploaded documents without their own setting. */
export const DOCUMENT_DEFAULT_DAYS = 7;
/** Oil change warning when fewer kilometres than this remain. */
export const OIL_CHANGE_KM_THRESHOLD = 1000;
export const DEFAULT_OIL_CHANGE_INTERVAL_KM = 5000;

function isOilChangeMaintenanceType(type: string | null | undefined): boolean {
  if (!type) return false;
  const lower = type.toLowerCase();
  return lower.includes("vidange") || lower.includes("oil");
}

function selectLatestOilMaintenance(
  vehicleId: string,
  oilMaintenances: MaintenanceOilRow[] | undefined,
): MaintenanceOilRow | null {
  if (!oilMaintenances || oilMaintenances.length === 0) return null;
  const candidates = oilMaintenances.filter(
    (m) =>
      m.vehicle_id === vehicleId &&
      isOilChangeMaintenanceType(m.type) &&
      (m.last_oil_change_km != null || m.next_oil_change_km != null),
  );
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    const aDone = a.status === "completed" ? 1 : 0;
    const bDone = b.status === "completed" ? 1 : 0;
    if (aDone !== bDone) return bDone - aDone;
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return (b.created_at ?? "").localeCompare(a.created_at ?? "");
  })[0] ?? null;
}

function computeVehicleOilNotificationMetrics(
  v: VehicleRow,
  oilMaintenances: MaintenanceOilRow[] | undefined,
) {
  const latest = selectLatestOilMaintenance(v.id, oilMaintenances);
  const intervalKm =
    latest?.oil_change_interval && latest.oil_change_interval > 0
      ? latest.oil_change_interval
      : DEFAULT_OIL_CHANGE_INTERVAL_KM;
  const recordNext =
    latest?.next_oil_change_km ??
    (latest?.last_oil_change_km != null ? latest.last_oil_change_km + intervalKm : null);

  let lastOilChangeKm: number | null = latest?.last_oil_change_km ?? null;
  let nextOilChangeKm: number | null = v.next_oil_change ?? recordNext;

  if (lastOilChangeKm !== null && recordNext !== null && v.next_oil_change != null) {
    if (v.next_oil_change !== recordNext) {
      nextOilChangeKm = v.next_oil_change;
      if (v.next_oil_change > recordNext) {
        lastOilChangeKm = Math.max(0, v.next_oil_change - intervalKm);
      }
    } else {
      nextOilChangeKm = recordNext;
    }
  } else if (lastOilChangeKm === null && v.next_oil_change != null) {
    lastOilChangeKm = Math.max(0, v.next_oil_change - intervalKm);
  }

  const kmSinceLastOilChange =
    lastOilChangeKm !== null ? Math.max(0, v.mileage - lastOilChangeKm) : null;
  const kmRemaining =
    nextOilChangeKm !== null
      ? nextOilChangeKm - v.mileage
      : kmSinceLastOilChange !== null
        ? intervalKm - kmSinceLastOilChange
        : null;

  return { kmSinceLastOilChange, intervalKm, nextOilChangeKm, kmRemaining };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtc(dateStr: string): number {
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(dateStr: string, days: number): string {
  return new Date(toUtc(dateStr) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (both yyyy-MM-dd). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** ISO weekday of a yyyy-MM-dd date: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(dateStr: string): number {
  const d = new Date(toUtc(dateStr)).getUTCDay();
  return d === 0 ? 7 : d;
}

export function formatCfa(amount: number): string {
  const rounded = Math.round(Number(amount) || 0);
  return `${rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} FCFA`;
}

export function formatDateFr(dateStr: string): string {
  const [y, m, d] = dateStr.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** True when a versement is expected on `today`. */
export function isPaymentDay(prefs: Pick<Prefs, "payment_frequency" | "payment_weekday">, today: string): boolean {
  if (prefs.payment_frequency === "weekly") return isoWeekday(today) === prefs.payment_weekday;
  return true;
}

/** The most recent versement day strictly before `today`. */
export function previousPaymentDay(prefs: Pick<Prefs, "payment_frequency" | "payment_weekday">, today: string): string {
  if (prefs.payment_frequency !== "weekly") return addDays(today, -1);
  for (let i = 1; i <= 7; i++) {
    const day = addDays(today, -i);
    if (isoWeekday(day) === prefs.payment_weekday) return day;
  }
  return addDays(today, -7);
}

/** Dates covered by the versement due on `dueDay`: that day (daily) or the 7 days ending on it (weekly). */
export function paymentPeriod(prefs: Pick<Prefs, "payment_frequency">, dueDay: string): { start: string; end: string } {
  return prefs.payment_frequency === "weekly"
    ? { start: addDays(dueDay, -6), end: dueDay }
    : { start: dueDay, end: dueDay };
}

function vehicleLabel(v: VehicleRow): string {
  return `${v.model} (${v.plate_number})`;
}

function dayWord(n: number): string {
  return n <= 1 ? `${n} jour` : `${n} jours`;
}

export function incomeNotification(income: { id: string; amount: number; date: string }, vehicle?: string | null): PendingNotification {
  const on = vehicle ? ` pour ${vehicle}` : "";
  return {
    kind: "income",
    ref_key: `income-${income.id}`,
    subject: "Recette enregistrée",
    message: `Recette de ${formatCfa(income.amount)} enregistrée le ${formatDateFr(income.date)}${on}.`,
  };
}

export function buildDailyNotifications(input: {
  prefs: Prefs;
  today: string;
  vehicles: VehicleRow[];
  documents: DocumentRow[];
  recurring: RecurringRow[];
  oilMaintenances?: MaintenanceOilRow[];
  /** Dates (yyyy-MM-dd) on which at least one recette was recorded, covering at least the last 14 days. */
  incomeDates: string[];
}): PendingNotification[] {
  const { prefs, today } = input;
  const out: PendingNotification[] = [];
  const incomeDates = new Set(input.incomeDates.map((d) => d.slice(0, 10)));

  if (prefs.notify_payment_reminder && isPaymentDay(prefs, today)) {
    out.push({
      kind: "payment_reminder",
      ref_key: `payment-reminder-${today}`,
      subject: "Rappel de versement",
      message: `Rappel : votre versement est attendu aujourd'hui (${formatDateFr(today)}). Pensez à l'enregistrer dans VTC Manager.`,
    });
  }

  if (prefs.notify_payment_late) {
    const due = previousPaymentDay(prefs, today);
    const { start, end } = paymentPeriod(prefs, due);
    let paid = false;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      if (incomeDates.has(d)) {
        paid = true;
        break;
      }
    }
    if (!paid) {
      out.push({
        kind: "payment_late",
        ref_key: `payment-late-${due}`,
        subject: "Versement en retard",
        message: `Aucun versement n'a été enregistré pour le ${formatDateFr(due)}. Merci de régulariser au plus vite.`,
      });
    }
  }

  for (const v of input.vehicles) {
    if (prefs.notify_insurance && v.insurance_expiry) {
      const d = daysBetween(today, v.insurance_expiry);
      if (d <= EXPIRY_WARNING_DAYS) {
        out.push({
          kind: "insurance",
          ref_key: `insurance-${v.id}-${v.insurance_expiry}`,
          subject: d < 0 ? "Assurance expirée" : "Assurance bientôt expirée",
          message: d < 0
            ? `L'assurance de ${vehicleLabel(v)} a expiré le ${formatDateFr(v.insurance_expiry)}.`
            : `L'assurance de ${vehicleLabel(v)} expire dans ${dayWord(d)}, le ${formatDateFr(v.insurance_expiry)}.`,
        });
      }
    }
    if (prefs.notify_inspection && v.technical_inspection_expiry) {
      const d = daysBetween(today, v.technical_inspection_expiry);
      if (d <= EXPIRY_WARNING_DAYS) {
        out.push({
          kind: "inspection",
          ref_key: `inspection-${v.id}-${v.technical_inspection_expiry}`,
          subject: d < 0 ? "Visite technique expirée" : "Visite technique bientôt expirée",
          message: d < 0
            ? `La visite technique de ${vehicleLabel(v)} a expiré le ${formatDateFr(v.technical_inspection_expiry)}.`
            : `La visite technique de ${vehicleLabel(v)} expire dans ${dayWord(d)}, le ${formatDateFr(v.technical_inspection_expiry)}.`,
        });
      }
    }
    if (prefs.notify_oil_change) {
      const oil = computeVehicleOilNotificationMetrics(v, input.oilMaintenances);
      if (oil.kmRemaining !== null && oil.kmRemaining <= OIL_CHANGE_KM_THRESHOLD) {
        const refTarget = oil.nextOilChangeKm ?? oil.intervalKm;
        const sincePart =
          oil.kmSinceLastOilChange !== null
            ? ` (${oil.kmSinceLastOilChange} km parcourus depuis la dernière vidange)`
            : "";
        if (oil.kmRemaining <= 0) {
          out.push({
            kind: "oil_change",
            ref_key: `oil-overdue-${v.id}-${refTarget}`,
            subject: "Vidange dépassée",
            message: `La vidange de ${vehicleLabel(v)} est dépassée de ${Math.abs(oil.kmRemaining)} km${sincePart}. Prévoyez-la rapidement.`,
          });
        } else {
          out.push({
            kind: "oil_change",
            ref_key: `oil-${v.id}-${refTarget}`,
            subject: "Vidange à prévoir",
            message: `Vidange à prévoir pour ${vehicleLabel(v)} : il reste ${oil.kmRemaining} km${sincePart}.`,
          });
        }
      }
    }
  }

  if (prefs.notify_documents) {
    for (const doc of input.documents) {
      if (!doc.expiry_date) continue;
      const window = doc.alert_days ?? DOCUMENT_DEFAULT_DAYS;
      const d = daysBetween(today, doc.expiry_date);
      if (d <= window) {
        out.push({
          kind: "document",
          ref_key: `document-${doc.id}-${doc.expiry_date}`,
          subject: d < 0 ? "Document expiré" : "Document bientôt expiré",
          message: d < 0
            ? `Le document « ${doc.name} » a expiré le ${formatDateFr(doc.expiry_date)}.`
            : `Le document « ${doc.name} » expire dans ${dayWord(d)}, le ${formatDateFr(doc.expiry_date)}.`,
        });
      }
    }
  }

  if (prefs.notify_recurring) {
    for (const r of input.recurring) {
      if (!r.active) continue;
      if (r.end_date && r.next_due_date > r.end_date) continue;
      const d = daysBetween(today, r.next_due_date);
      if (d >= 0 && d <= prefs.recurring_reminder_days) {
        const label = r.description?.trim() || r.category;
        out.push({
          kind: "recurring",
          ref_key: `recurring-${r.id}-${r.next_due_date}`,
          subject: "Dépense récurrente à venir",
          message: d === 0
            ? `Dépense récurrente aujourd'hui : ${label}, ${formatCfa(r.amount)}.`
            : `Dépense récurrente dans ${dayWord(d)} (${formatDateFr(r.next_due_date)}) : ${label}, ${formatCfa(r.amount)}.`,
        });
      }
    }
  }

  return out;
}
