export const TELTONIKA_PROVIDER = "teltonika_fmb150";
export const MAX_TELTONIKA_RECORDS = 1000;

export interface TeltonikaPoint {
  latitude: number;
  longitude: number;
  recorded_at: string;
}

export interface TeltonikaPayload {
  imei: string;
  points: TeltonikaPoint[];
}

export class TeltonikaPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TeltonikaPayloadError";
  }
}

function field(record: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    if (record[name] !== undefined) return record[name];
  }
  return undefined;
}

function coordinate(value: unknown, minimum: number, maximum: number): number {
  if (value === "" || value === null || value === undefined) throw new TeltonikaPayloadError("invalid_coordinates");
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < minimum || parsed > maximum) throw new TeltonikaPayloadError("invalid_coordinates");
  return parsed;
}

function timestamp(value: unknown): string {
  if (value === "" || value === null || value === undefined) throw new TeltonikaPayloadError("invalid_timestamp");
  const numeric = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)) ? Number(value) : null;
  const milliseconds = numeric === null ? Date.parse(String(value)) : numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
  if (!Number.isFinite(milliseconds)) throw new TeltonikaPayloadError("invalid_timestamp");
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) throw new TeltonikaPayloadError("invalid_timestamp");
  return date.toISOString();
}

/** Accepts normalized JSON from a Teltonika Codec 8/8E/JSON adapter. */
export function parseTeltonikaPayload(input: unknown): TeltonikaPayload {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TeltonikaPayloadError("invalid_payload");
  const body = input as Record<string, unknown>;
  const imei = String(field(body, ["imei", "device_imei"]) ?? "").trim();
  if (!/^\d{15}$/.test(imei)) throw new TeltonikaPayloadError("invalid_imei");

  const records = field(body, ["records", "points"]);
  if (!Array.isArray(records) || records.length === 0 || records.length > MAX_TELTONIKA_RECORDS) {
    throw new TeltonikaPayloadError("invalid_record_count");
  }

  const points = records.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new TeltonikaPayloadError("invalid_record");
    const record = entry as Record<string, unknown>;
    return {
      latitude: coordinate(field(record, ["latitude", "lat"]), -90, 90),
      longitude: coordinate(field(record, ["longitude", "longitude_est", "longitude", "lon", "lng"]), -180, 180),
      recorded_at: timestamp(field(record, ["recorded_at", "timestamp", "datetime"])),
    };
  }).sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));

  return { imei, points };
}

export async function hashTeltonikaBatch(payload: TeltonikaPayload): Promise<string> {
  const contents = JSON.stringify(payload);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(contents));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
