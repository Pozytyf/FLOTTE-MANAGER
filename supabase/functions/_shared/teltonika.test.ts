import { describe, expect, it } from "vitest";
import { hashTeltonikaBatch, MAX_TELTONIKA_RECORDS, parseTeltonikaPayload, TeltonikaPayloadError } from "./teltonika";

const validRecord = { lat: 5.34, lng: -4.0, timestamp: "2026-11-30T08:00:00Z" };

describe("Teltonika FMB150 payload validation", () => {
  it("accepts a 15-digit IMEI and normalizes a single AVL record", () => {
    const result = parseTeltonikaPayload({ device_imei: "864504062123456", records: [validRecord] });
    expect(result.imei).toBe("864504062123456");
    expect(result.points).toEqual([{ latitude: 5.34, longitude: -4, recorded_at: "2026-11-30T08:00:00.000Z" }]);
  });

  it("rejects an IMEI that is not exactly 15 digits", () => {
    expect(() => parseTeltonikaPayload({ imei: "12345", records: [validRecord] })).toThrowError(TeltonikaPayloadError);
  });

  it("rejects coordinates outside valid GPS bounds", () => {
    expect(() => parseTeltonikaPayload({ imei: "864504062123456", records: [{ ...validRecord, lat: 91 }] })).toThrow("invalid_coordinates");
  });

  it("rejects an empty batch and batches above 1000 records", () => {
    expect(() => parseTeltonikaPayload({ imei: "864504062123456", records: [] })).toThrow("invalid_record_count");
    expect(() => parseTeltonikaPayload({ imei: "864504062123456", records: Array(MAX_TELTONIKA_RECORDS + 1).fill(validRecord) })).toThrow("invalid_record_count");
  });

  it("produces the same batch hash regardless of incoming record order", async () => {
    const later = { ...validRecord, timestamp: "2026-11-30T08:10:00Z" };
    const first = parseTeltonikaPayload({ imei: "864504062123456", records: [validRecord, later] });
    const second = parseTeltonikaPayload({ imei: "864504062123456", records: [later, validRecord] });
    expect(await hashTeltonikaBatch(first)).toBe(await hashTeltonikaBatch(second));
  });
});
