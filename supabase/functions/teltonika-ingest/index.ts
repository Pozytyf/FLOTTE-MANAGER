import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/plans.ts";
import {
  hashTeltonikaBatch,
  parseTeltonikaPayload,
  TELTONIKA_PROVIDER,
  TeltonikaPayloadError,
} from "../_shared/teltonika.ts";

const MAX_BODY_BYTES = 1_000_000;

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

// Receives normalized JSON from the TCP/UDP adapter or an existing GPS platform.
// Raw Teltonika AVL packets must be decoded by that adapter before reaching HTTPS.
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const expectedSecret = Deno.env.get("TELTONIKA_WEBHOOK_SECRET");
  if (!expectedSecret) return json({ error: "not_configured" }, 503);
  const authorization = request.headers.get("authorization") ?? "";
  const suppliedSecret = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!safeEqual(suppliedSecret, expectedSecret)) return json({ error: "unauthorized" }, 401);

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413);

  try {
    const payload = parseTeltonikaPayload(await request.json());
    const url = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceRoleKey) return json({ error: "not_configured" }, 503);
    const admin = createClient(url, serviceRoleKey);

    const { data: device, error: deviceError } = await admin
      .from("vehicle_gps_devices")
      .select("vehicle_id")
      .eq("imei", payload.imei)
      .eq("provider", TELTONIKA_PROVIDER)
      .eq("is_active", true)
      .maybeSingle();
    if (deviceError) {
      console.error("FMB150 device lookup failed:", deviceError.message);
      return json({ error: "device_lookup_failed" }, 500);
    }
    if (!device) return json({ error: "unknown_imei" }, 404);

    const contentHash = await hashTeltonikaBatch(payload);
    const { data, error } = await admin.rpc("import_vehicle_gps_history", {
      p_vehicle_id: device.vehicle_id,
      p_points: payload.points,
      p_file_name: `FMB150 ${payload.imei} ${payload.points[0].recorded_at}`,
      p_source: TELTONIKA_PROVIDER,
      p_content_hash: contentHash,
      p_update_mileage: true,
    });

    if (error) {
      if (/gps_import_duplicate|gps_points_already_imported|duplicate key/i.test(error.message)) {
        return json({ status: "duplicate", message: "Batch already imported" });
      }
      console.error("FMB150 GPS import failed:", error.message);
      return json({ error: "import_failed" }, 500);
    }

    return json(data);
  } catch (error) {
    if (error instanceof TeltonikaPayloadError || error instanceof SyntaxError) {
      return json({ error: error instanceof TeltonikaPayloadError ? error.message : "invalid_json" }, 400);
    }
    console.error("FMB150 ingestion failed:", error instanceof Error ? error.message : "unknown_error");
    return json({ error: "internal_error" }, 500);
  }
});
