import { createClient } from "npm:@supabase/supabase-js@2";
import { PLAN_PRICES, corsHeaders, json } from "../_shared/plans.ts";

const TRUSTED_HOST_SUFFIXES = [".lovable.app", ".lovableproject.com", ".scf.usercontent.goog"];

function isAllowedReturnUrl(rawUrl: unknown, req: Request): boolean {
  if (typeof rawUrl !== "string" || rawUrl.length === 0 || rawUrl.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === "localhost" || host === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) return false;
  if (isLocal) return true;

  const extraOrigins = [
    Deno.env.get("APP_URL"),
    ...(Deno.env.get("ALLOWED_ORIGINS")?.split(",") ?? []),
    req.headers.get("origin"),
  ];
  for (const candidate of extraOrigins) {
    if (!candidate) continue;
    try {
      if (new URL(candidate.trim()).origin === parsed.origin) return true;
    } catch {
      // Ignore malformed origin values
    }
  }
  return TRUSTED_HOST_SUFFIXES.some((s) => host === s.slice(1) || host.endsWith(s));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  try {
    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > 8192) {
      return json({ error: "requête trop volumineuse" }, 413);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceRoleKey) return json({ error: "Service de paiement indisponible" }, 503);

    const auth = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Non authentifié" }, 401);

    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Requête invalide" }, 400);
    }
    const payload = body as Record<string, unknown>;
    const plan = payload.plan;
    const months = payload.months === undefined ? 1 : payload.months;
    const returnUrl = payload.returnUrl;
    if (typeof plan !== "string" || !Object.hasOwn(PLAN_PRICES, plan)
        || typeof months !== "number" || ![1, 3, 12].includes(months)) {
      return json({ error: "Forfait invalide" }, 400);
    }
    const m = months;
    const allowedReturnOrigins = [
      "https://vtcmanager.lovable.app",
      Deno.env.get("APP_URL") ?? "",
      ...(Deno.env.get("ALLOWED_ORIGINS")?.split(",") ?? []),
    ];
    if (!isAllowedReturnUrl(returnUrl, allowedReturnOrigins)) {
      return json({ error: "URL de retour non autorisée" }, 400);
    }

    const apikey = Deno.env.get("CINETPAY_API_KEY");
    const siteId = Deno.env.get("CINETPAY_SITE_ID");
    if (!apikey || !siteId) return json({ error: "Paiement pas encore configuré" }, 503);

    const amount = PLAN_PRICES[plan] * m;
    const transactionId = `VTC${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const admin = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: insErr } = await admin.from("subscription_payments").insert({
      user_id: user.id, transaction_id: transactionId, plan, months: m, amount,
    });
    if (insErr) throw insErr;

    const res = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey, site_id: siteId, transaction_id: transactionId, amount, currency: "XOF",
        description: `VTC Manager forfait ${plan} ${m} mois`,
        notify_url: `${url}/functions/v1/cinetpay-webhook`,
        return_url: returnUrl, channels: "ALL", lang: "fr",
        customer_email: user.email,
      }),
    });
    const data = await res.json();
    if (data.code !== "201" || !data.data?.payment_url) {
      console.error("CinetPay error", data);
      return json({ error: data.description || data.message || "Erreur CinetPay" }, 502);
    }
    return json({ payment_url: data.data.payment_url, transaction_id: transactionId });
  } catch (e) {
    console.error(e);
    return json({ error: "Erreur serveur" }, 500);
  }
});
