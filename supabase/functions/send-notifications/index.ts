import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import {
  buildDailyNotifications,
  incomeNotification,
  type PendingNotification,
  type Prefs,
} from "./logic.ts";

const GMAIL_URL = "https://connector-gateway.lovable.dev/google_mail/gmail/v1/users/me/messages/send";
const WHATSAPP_URL = "https://connector-gateway.lovable.dev/whatsapp/messages";
const APP_URL = "https://vtcmanager.lovable.app";

type ChannelResult = "sent" | "failed" | "disabled" | "not_configured" | "already_sent";

interface FullPrefs extends Prefs {
  whatsapp_number: string | null;
  whatsapp_enabled: boolean;
  email_enabled: boolean;
  notification_email: string | null;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- Senders ----------

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const sanitizeHeader = (v: string) => {
  let out = "";
  let prevCtrl = false;
  for (let i = 0; i < v.length; i += 1) {
    const code = v.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      if (!prevCtrl) {
        out += " ";
        prevCtrl = true;
      }
    } else {
      out += v[i];
      prevCtrl = false;
    }
  }
  return out.trim();
};
const isValidEmail = (v: string) =>
  typeof v === "string" && !/[\r\n\0\s]/.test(v) && v.length >= 3 && v.length <= 254 && EMAIL_RE.test(v);
const isValidE164 = (v: string) => {
  const clean = v.replace(/[\s().-]+/g, "").trim();
  return /^\+[1-9]\d{6,14}$/.test(clean);
};

const b64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
const mimeHeader = (v: string) => {
  const clean = sanitizeHeader(v);
  return Array.from(clean).every((ch) => ch.charCodeAt(0) <= 0x7f) ? clean : `=?UTF-8?B?${b64(clean)}?=`;
};

async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const cleanTo = sanitizeHeader(to);
  if (!isValidEmail(cleanTo)) throw new Error("invalid_recipient_email");
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const gmailKey = Deno.env.get("GOOGLE_MAIL_API_KEY");
  if (!lovableKey || !gmailKey) throw new Error("not_configured");
  const raw = [
    `From: ${mimeHeader("VTC Manager")} <me>`,
    `To: ${cleanTo}`,
    `Subject: ${mimeHeader(`VTC Manager – ${subject}`)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(text),
  ].join("\r\n");
  const res = await fetch(GMAIL_URL, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": gmailKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: b64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") }),
  });
  if (!res.ok) throw new Error(`gmail ${res.status}: ${(await res.text()).slice(0, 500)}`);
}

async function sendWhatsApp(toE164: string, name: string, message: string): Promise<void> {
  const normalizedTo = toE164.replace(/[\s().-]+/g, "").trim();
  if (!isValidE164(normalizedTo)) throw new Error("invalid_whatsapp_number");
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const waKey = Deno.env.get("WHATSAPP_API_KEY");
  if (!lovableKey || !waKey) throw new Error("not_configured");
  const template = Deno.env.get("WHATSAPP_TEMPLATE_NAME") || "vtc_notification";
  const lang = Deno.env.get("WHATSAPP_TEMPLATE_LANG") || "fr";
  const res = await fetch(WHATSAPP_URL, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": waKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizedTo.replace(/^\+/, ""),
      type: "template",
      template: {
        name: template,
        language: { code: lang },
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: name.replace(/\s+/g, " ").slice(0, 60) },
            { type: "text", text: message.replace(/\s+/g, " ").slice(0, 900) },
          ],
        }],
      },
    }),
  });
  if (!res.ok) throw new Error(`whatsapp ${res.status}: ${(await res.text()).slice(0, 500)}`);
}

function whatsappConfigured() {
  return Boolean(Deno.env.get("LOVABLE_API_KEY") && Deno.env.get("WHATSAPP_API_KEY"));
}
function emailConfigured() {
  return Boolean(Deno.env.get("LOVABLE_API_KEY") && Deno.env.get("GOOGLE_MAIL_API_KEY"));
}

// ---------- Recipient helpers ----------

async function recipientInfo(admin: SupabaseClient, prefs: FullPrefs) {
  const { data: profile } = await admin.from("profiles").select("first_name").eq("user_id", prefs.user_id).maybeSingle();
  let email = prefs.notification_email;
  if (!email) {
    const { data } = await admin.auth.admin.getUserById(prefs.user_id);
    email = data?.user?.email ?? null;
  }
  return { name: profile?.first_name?.trim() || "conducteur", email };
}

function emailBody(name: string, message: string) {
  return `Bonjour ${name},\n\n${message}\n\nOuvrez VTC Manager pour plus de détails : ${APP_URL}\n\nVous recevez ce message car les notifications par e-mail sont activées dans vos paramètres.`;
}

/** Sends one notification on every enabled channel, at most once per channel (deduplicated by the log). */
async function deliver(
  admin: SupabaseClient,
  prefs: FullPrefs,
  who: { name: string; email: string | null },
  n: PendingNotification,
): Promise<Record<"whatsapp" | "email", ChannelResult>> {
  const result: Record<"whatsapp" | "email", ChannelResult> = { whatsapp: "disabled", email: "disabled" };

  const channels: Array<{ channel: "whatsapp" | "email"; ready: boolean; send: () => Promise<void> }> = [];
  if (prefs.whatsapp_enabled && prefs.whatsapp_number) {
    channels.push({
      channel: "whatsapp",
      ready: whatsappConfigured(),
      send: () => sendWhatsApp(prefs.whatsapp_number!, who.name, n.message),
    });
  }
  if (prefs.email_enabled && who.email) {
    channels.push({
      channel: "email",
      ready: emailConfigured(),
      send: () => sendEmail(who.email!, n.subject, emailBody(who.name, n.message)),
    });
  }

  for (const c of channels) {
    if (!c.ready) {
      result[c.channel] = "not_configured";
      continue;
    }
    // Atomically claim a new, failed, or expired delivery. A live pending
    // claim and a sent row are never claimed by a concurrent worker.
    const { data: claimId, error: claimError } = await admin.rpc("claim_notification_delivery", {
      p_user_id: prefs.user_id,
      p_channel: c.channel,
      p_kind: n.kind,
      p_ref_key: n.ref_key,
      p_lease_seconds: 300,
    });
    if (claimError) {
      console.error("notification claim failed", claimError.message);
      result[c.channel] = "failed";
      continue;
    }
    if (typeof claimId !== "string" || claimId.length === 0) {
      result[c.channel] = "already_sent";
      continue;
    }

    try {
      await c.send();
      const { error: sentError } = await admin
        .from("notification_log")
        .update({ status: "sent", error: null })
        .eq("id", claimId);
      if (sentError) {
        // The provider accepted the message. A lease expiry may otherwise
        // cause an at-least-once retry if this status write cannot be saved.
        console.error("notification sent but log update failed", sentError.message);
      }
      result[c.channel] = "sent";
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`${c.channel} send failed`, msg);
      const { error: failedError } = await admin
        .from("notification_log")
        .update({ status: "failed", error: msg.slice(0, 1000) })
        .eq("id", claimId);
      if (failedError) console.error("notification failure log update failed", failedError.message);
      result[c.channel] = "failed";
    }
  }
  return result;
}

const PREFS_COLUMNS =
  "user_id, whatsapp_number, whatsapp_enabled, email_enabled, notification_email, notify_income, notify_payment_reminder, notify_payment_late, notify_documents, notify_insurance, notify_inspection, notify_oil_change, notify_recurring, payment_frequency, payment_weekday, recurring_reminder_days";

// ---------- Modes ----------

async function handleIncome(admin: SupabaseClient, incomeId: string) {
  const { data: income } = await admin
    .from("incomes")
    .select("id, user_id, amount, date, created_at, vehicle_id")
    .eq("id", incomeId)
    .maybeSingle();
  if (!income) return { skipped: "income_not_found" };
  if (Date.now() - new Date(income.created_at).getTime() > 2 * 60 * 60 * 1000) return { skipped: "too_old" };

  const { data: prefs } = await admin.from("notification_preferences").select(PREFS_COLUMNS).eq("user_id", income.user_id).maybeSingle();
  if (!prefs || !prefs.notify_income || (!prefs.whatsapp_enabled && !prefs.email_enabled)) return { skipped: "disabled" };

  let vehicle: string | null = null;
  if (income.vehicle_id) {
    const { data: v } = await admin.from("vehicles").select("model, plate_number").eq("id", income.vehicle_id).maybeSingle();
    if (v) vehicle = `${v.model} (${v.plate_number})`;
  }
  const who = await recipientInfo(admin, prefs as FullPrefs);
  return deliver(admin, prefs as FullPrefs, who, incomeNotification(income, vehicle));
}

async function handleDaily(admin: SupabaseClient) {
  const today = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { data: all, error } = await admin
    .from("notification_preferences")
    .select(PREFS_COLUMNS)
    .or("whatsapp_enabled.eq.true,email_enabled.eq.true");
  if (error) throw error;

  let sent = 0;
  for (const p of (all ?? []) as FullPrefs[]) {
    const [vehicles, documents, recurring, incomes, maintenances] = await Promise.all([
      admin.from("vehicles").select("id, model, plate_number, mileage, next_oil_change, insurance_expiry, technical_inspection_expiry").eq("user_id", p.user_id),
      admin.from("documents").select("id, name, expiry_date, alert_days").eq("user_id", p.user_id).not("expiry_date", "is", null),
      admin.from("recurring_expenses").select("id, category, description, amount, next_due_date, end_date, active").eq("user_id", p.user_id).eq("active", true),
      admin.from("incomes").select("date").eq("user_id", p.user_id).gte("date", since),
      admin.from("maintenance").select("id, vehicle_id, type, status, date, created_at, last_oil_change_km, oil_change_interval, next_oil_change_km").eq("user_id", p.user_id),
    ]);
    const queryErrors = [vehicles.error, documents.error, recurring.error, incomes.error, maintenances.error]
      .filter((error): error is NonNullable<typeof error> => error !== null);
    if (queryErrors.length > 0) {
      console.error("Daily notification data lookup failed; skipping incomplete account snapshot", {
        userId: p.user_id,
        errors: queryErrors.map((error) => error.message),
      });
      continue;
    }
    const list = buildDailyNotifications({
      prefs: p,
      today,
      vehicles: vehicles.data ?? [],
      documents: documents.data ?? [],
      recurring: recurring.data ?? [],
      oilMaintenances: maintenances.data ?? [],
      incomeDates: (incomes.data ?? []).map((i) => i.date),
    });
    if (list.length === 0) continue;
    const who = await recipientInfo(admin, p);
    for (const n of list) {
      const r = await deliver(admin, p, who, n);
      sent += Number(r.whatsapp === "sent") + Number(r.email === "sent");
    }
  }
  return { users: all?.length ?? 0, sent };
}

async function handleTest(admin: SupabaseClient, req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: claims, error } = await userClient.auth.getClaims(authHeader.replace("Bearer ", ""));
  if (error || !claims?.claims?.sub) return json({ error: "Unauthorized" }, 401);
  const userId = claims.claims.sub as string;

  const { data: prefs } = await admin.from("notification_preferences").select(PREFS_COLUMNS).eq("user_id", userId).maybeSingle();
  if (!prefs) return json({ whatsapp: "disabled", email: "disabled" });

  // One test per minute and per user.
  const minute = new Date().toISOString().slice(0, 16);
  const who = await recipientInfo(admin, prefs as FullPrefs);
  const result = await deliver(admin, prefs as FullPrefs, who, {
    kind: "test",
    ref_key: `test-${minute}`,
    subject: "Notifications activées",
    message: "Vos notifications VTC Manager sont bien activées. Vous recevrez ici les recettes, rappels de versement et alertes de vos véhicules.",
  });
  return json(result);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: { mode?: unknown; income_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const mode = body.mode;
  if (mode !== "test" && mode !== "income" && mode !== "daily") return json({ error: "Invalid mode" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    if (mode === "test") return await handleTest(admin, req);

    // Internal modes: only the database (which holds the shared secret) may call them.
    const provided = req.headers.get("x-notify-secret") ?? "";
    const { data: secretRow } = await admin.from("app_runtime_config").select("value").eq("key", "notify_secret").maybeSingle();
    if (!secretRow?.value || !safeEqual(provided, secretRow.value)) return json({ error: "Unauthorized" }, 401);

    if (mode === "income") {
      const id = typeof body.income_id === "string" ? body.income_id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid income_id" }, 400);
      return json(await handleIncome(admin, id));
    }
    return json(await handleDaily(admin));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("send-notifications failed", msg);
    return json({ error: msg }, 500);
  }
});
