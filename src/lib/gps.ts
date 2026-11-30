export const MAX_GPS_POINTS = 10_000;
export const MAX_GPS_SPEED_KMH = 250;

export interface GpsPoint {
  latitude: number;
  longitude: number;
  recorded_at: string;
}

export interface GpsAnalysis {
  distanceKm: number;
  ignoredSegments: number;
}

export type GpsParseErrorCode =
  | "unsupported_file"
  | "invalid_csv"
  | "missing_columns"
  | "invalid_gpx"
  | "not_enough_points"
  | "too_many_points"
  | "invalid_row"
  | "invalid_coordinates"
  | "invalid_date";

export class GpsParseError extends Error {
  constructor(public readonly code: GpsParseErrorCode) {
    super(code);
    this.name = "GpsParseError";
  }
}

export function haversineDistanceKm(a: Pick<GpsPoint, "latitude" | "longitude">, b: Pick<GpsPoint, "latitude" | "longitude">): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(b.latitude - a.latitude);
  const longitudeDelta = toRadians(b.longitude - a.longitude);
  const latitude1 = toRadians(a.latitude);
  const latitude2 = toRadians(b.latitude);
  const h = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** Matches the server rule: segments implying more than 250 km/h are GPS jumps. */
export function analyzeGpsPoints(points: GpsPoint[]): GpsAnalysis {
  const ordered = [...points].sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  let distanceKm = 0;
  let ignoredSegments = 0;

  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    const segmentKm = haversineDistanceKm(previous, current);
    const seconds = (Date.parse(current.recorded_at) - Date.parse(previous.recorded_at)) / 1000;
    const speedKmh = seconds > 0 ? segmentKm / (seconds / 3600) : Number.POSITIVE_INFINITY;

    if (speedKmh > MAX_GPS_SPEED_KMH && segmentKm > 0.1) {
      ignoredSegments += 1;
    } else {
      distanceKm += segmentKm;
    }
  }

  return { distanceKm, ignoredSegments };
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_");
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }

  if (quoted) throw new GpsParseError("invalid_csv");
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

function findHeader(headers: string[], aliases: string[]): number {
  return headers.findIndex((header) => aliases.includes(header));
}

function parseCoordinate(raw: string | undefined): number {
  const value = raw?.trim() ?? "";
  const normalized = value.includes(",") && !value.includes(".") ? value.replace(",", ".") : value;
  const coordinate = Number(normalized);
  if (!value || !Number.isFinite(coordinate)) throw new GpsParseError("invalid_row");
  return coordinate;
}

function parseDate(raw: string | undefined): string {
  const timestamp = Date.parse(raw?.trim() ?? "");
  if (!raw?.trim() || !Number.isFinite(timestamp)) throw new GpsParseError("invalid_date");
  return new Date(timestamp).toISOString();
}

function validatePoint(point: GpsPoint): GpsPoint {
  if (Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) {
    throw new GpsParseError("invalid_coordinates");
  }
  return point;
}

function validatePointCount(points: GpsPoint[]): GpsPoint[] {
  if (points.length < 2) throw new GpsParseError("not_enough_points");
  if (points.length > MAX_GPS_POINTS) throw new GpsParseError("too_many_points");
  return points.sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
}

export function parseCsvGps(text: string): GpsPoint[] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows = parseCsvRows(text.replace(/^\uFEFF/, ""), delimiter);
  if (rows.length < 2) throw new GpsParseError("invalid_csv");

  const headers = rows[0].map(normalizeHeader);
  const latitudeIndex = findHeader(headers, ["latitude", "lat"]);
  const longitudeIndex = findHeader(headers, ["longitude", "longitude_est", "lon", "lng", "long"]);
  const timestampIndex = findHeader(headers, ["timestamp", "recorded_at", "datetime", "date_time", "dateheure"]);
  const dateIndex = findHeader(headers, ["date"]);
  const timeIndex = findHeader(headers, ["time", "heure"]);

  if (latitudeIndex < 0 || longitudeIndex < 0 || (timestampIndex < 0 && dateIndex < 0)) {
    throw new GpsParseError("missing_columns");
  }

  const points = rows.slice(1).map((row) => {
    const rawDate = timestampIndex >= 0
      ? row[timestampIndex]
      : `${row[dateIndex] ?? ""}${timeIndex >= 0 && row[timeIndex] ? `T${row[timeIndex]}` : ""}`;
    return validatePoint({
      latitude: parseCoordinate(row[latitudeIndex]),
      longitude: parseCoordinate(row[longitudeIndex]),
      recorded_at: parseDate(rawDate),
    });
  });

  return validatePointCount(points);
}

export function parseGpxGps(text: string): GpsPoint[] {
  const document = new DOMParser().parseFromString(text, "application/xml");
  if (document.querySelector("parsererror")) throw new GpsParseError("invalid_gpx");

  const elements = Array.from(document.querySelectorAll("trkpt, rtept"));
  const points = elements.map((element) => {
    const time = element.getElementsByTagName("time")[0]?.textContent;
    return validatePoint({
      latitude: parseCoordinate(element.getAttribute("lat") ?? undefined),
      longitude: parseCoordinate(element.getAttribute("lon") ?? undefined),
      recorded_at: parseDate(time ?? undefined),
    });
  });

  if (points.length === 0) throw new GpsParseError("invalid_gpx");
  return validatePointCount(points);
}

export function parseGpsFile(fileName: string, text: string): GpsPoint[] {
  const extension = fileName.toLowerCase().split(".").pop();
  if (extension === "csv") return parseCsvGps(text);
  if (extension === "gpx") return parseGpxGps(text);
  throw new GpsParseError("unsupported_file");
}
