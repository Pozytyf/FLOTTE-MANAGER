import { describe, expect, it } from "vitest";
import { analyzeGpsPoints, GpsParseError, haversineDistanceKm, parseCsvGps, parseGpsFile } from "./gps";

const point = (latitude: number, longitude: number, recorded_at: string) => ({ latitude, longitude, recorded_at });

describe("GPS distance", () => {
  it("calculates about 111.195 km for one degree of longitude at the equator", () => {
    const distance = haversineDistanceKm(
      point(0, 0, "2026-11-30T08:00:00Z"),
      point(0, 1, "2026-11-30T09:00:00Z"),
    );
    expect(distance).toBeCloseTo(111.195, 2);
  });

  it("excludes a segment implying more than 250 km/h", () => {
    const result = analyzeGpsPoints([
      point(5.34, -4.0, "2026-11-30T08:00:00Z"),
      point(5.35, -4.01, "2026-11-30T08:10:00Z"),
      point(6.0, -3.0, "2026-11-30T08:11:00Z"),
    ]);
    expect(result.ignoredSegments).toBe(1);
    expect(result.distanceKm).toBeLessThan(2);
  });
});

describe("GPS file parsing", () => {
  it("parses semicolon CSV with decimal commas and sorts positions", () => {
    const points = parseCsvGps("latitude;longitude;date;heure\n5,35;-4,01;2026-11-30;09:00:00Z\n5,34;-4,00;2026-11-30;08:00:00Z");
    expect(points).toHaveLength(2);
    expect(points[0].latitude).toBe(5.34);
    expect(points[0].recorded_at).toBe("2026-11-30T08:00:00.000Z");
  });

  it("rejects coordinates outside the GPS bounds", () => {
    expect(() => parseCsvGps("lat,lng,timestamp\n91,-4,2026-11-30T08:00:00Z\n5,-4,2026-11-30T09:00:00Z"))
      .toThrowError(GpsParseError);
  });

  it("rejects unsupported file formats", () => {
    expect(() => parseGpsFile("positions.xlsx", "")).toThrowError(GpsParseError);
  });
});
