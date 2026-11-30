export type InspectionType = "check_in" | "check_out";
export type CheckItemStatus = "ok" | "attention" | "issue";

export interface InspectionChecklist {
  exterior: CheckItemStatus;
  interior: CheckItemStatus;
  tires: CheckItemStatus;
  lights: CheckItemStatus;
  brakesFluids: CheckItemStatus;
  documents: CheckItemStatus;
}

export interface VehicleInspection {
  id: string;
  userId: string;
  vehicleId: string;
  driverId?: string | null;
  shiftId?: string | null;
  type: InspectionType;
  mileage: number;
  fuelLevel: number;
  checklist: InspectionChecklist;
  overallStatus: CheckItemStatus;
  notes?: string;
  createdAt: string;
}

export const DEFAULT_CHECKLIST: InspectionChecklist = {
  exterior: "ok",
  interior: "ok",
  tires: "ok",
  lights: "ok",
  brakesFluids: "ok",
  documents: "ok",
};

const STORAGE_PREFIX = "vtc_vehicle_inspections_";

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

export function computeOverallStatus(checklist: InspectionChecklist): CheckItemStatus {
  const values = Object.values(checklist);
  if (values.includes("issue")) return "issue";
  if (values.includes("attention")) return "attention";
  return "ok";
}

export function readInspections(userId: string | undefined | null): VehicleInspection[] {
  if (!userId || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as VehicleInspection[];
  } catch {
    return [];
  }
}

export function createInspectionRecord(
  userId: string,
  input: {
    vehicleId: string;
    driverId?: string | null;
    shiftId?: string | null;
    type: InspectionType;
    mileage: number;
    fuelLevel: number;
    checklist: InspectionChecklist;
    notes?: string;
  }
): VehicleInspection {
  const cleanNotes = input.notes?.trim() || undefined;
  const record: VehicleInspection = {
    id:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    userId,
    vehicleId: input.vehicleId,
    driverId: input.driverId || null,
    shiftId: input.shiftId || null,
    type: input.type,
    mileage: Math.max(0, Math.round(input.mileage)),
    fuelLevel: Math.min(100, Math.max(0, Math.round(input.fuelLevel))),
    checklist: { ...input.checklist },
    overallStatus: computeOverallStatus(input.checklist),
    notes: cleanNotes,
    createdAt: new Date().toISOString(),
  };

  const existing = readInspections(userId);
  const next = [record, ...existing].slice(0, 200);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
  }
  return record;
}

export function deleteInspectionRecord(userId: string, id: string): VehicleInspection[] {
  const existing = readInspections(userId);
  const next = existing.filter((item) => item.id !== id);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
  }
  return next;
}

export function formatInspectionSummary(inspection: VehicleInspection): string {
  const typeLabel = inspection.type === "check_in" ? "Check-in" : "Check-out";
  const statusLabel =
    inspection.overallStatus === "ok"
      ? "Conforme"
      : inspection.overallStatus === "attention"
        ? "À surveiller"
        : "Anomalie";
  const notePart = inspection.notes ? ` — ${inspection.notes}` : "";
  return `[${typeLabel}: ${statusLabel}, ${inspection.mileage} km, carburant ${inspection.fuelLevel}%${notePart}]`;
}
