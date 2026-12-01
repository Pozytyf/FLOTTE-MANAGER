import { createClient } from "npm:@supabase/supabase-js@2";
import {
  computeSubscriptionPeriodEnd,
  corsHeaders,
  json,
  verifyCinetPayAcceptance,
} from "../_shared/plans.ts";

// CinetPay notification (and client re-check). The status is always verified
// directly with CinetPay's API, so the incoming payload is never trusted.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method === "GET") return new Response("OK");
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  try {
    const apikey = Deno.env.get("CINETPAY_API_KEY");
    const siteId = Deno.env.get("CINETPAY_SITE_ID");
    if (!apikey || !siteId) return json({ error: "Paiement non configuré" }, 503);

    let transactionId = "";
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("application/json")) {
      const b = await req.json();
      transactionId = b.transaction_id ?? b.cpm_trans_id ?? "";
    } else {
      const f = await req.formData();
      transactionId = String(f.get("cpm_trans_id") ?? "");
    }
    if (!/^VTC\d+$/.test(transactionId)) return json({ error: "transaction invalide" }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: pay } = await admin.from("subscription_payments").select("*").eq("transaction_id", transactionId).maybeSingle();
    if (!pay) return json({ error: "inconnue" }, 404);
    if (pay.status === "paid") return json({ status: "paid" });

    const res = await fetch("https://api-checkout.cinetpay.com/v2/payment/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey,
        site_id: siteId,
        transaction_id: transactionId,
      }),
    });
    const check = await res.json();
    const status = check.data?.status;
    const expectedCurrency = String(pay.currency || "XOF").trim().toUpperCase();

    if (verifyCinetPayAcceptance(check.data, Number(pay.amount), expectedCurrency)) {
      const { data: updated } = await admin.from("subscription_payments")
        .update({ status: "paid", provider_payload: check.data, updated_at: new Date().toISOString() })
        .eq("id", pay.id).eq("status", "pending").select().maybeSingle();
      if (updated) {
        const { data: sub } = await admin.from("subscriptions").select("*").eq("user_id", pay.user_id).maybeSingle();
        const now = new Date();
        const nextPeriodEnd = computeSubscriptionPeriodEnd(sub, Number(pay.months), now);
        await admin.from("subscriptions").upsert({
          user_id: pay.user_id,
          plan: pay.plan,
          status: "active",
          current_period_end: nextPeriodEnd.toISOString(),
          updated_at: now.toISOString(),
        }, { onConflict: "user_id" });
      }
      return json({ status: "paid" });
    }
    if (status === "ACCEPTED") {
      // Amount or currency mismatch (e.g. non-XOF currency or underpayment)
      await admin
        .from("subscription_payments")
        .update({ status: "failed", provider_payload: check.data, updated_at: new Date().toISOString() })
        .eq("id", pay.id)
        .eq("status", "pending");
      return json({ status: "failed", error: "Montant ou devise invalide" }, 400);
    }
    if (status === "REFUSED" || status === "CANCELED") {
      await admin.from("subscription_payments").update({ status: "failed", provider_payload: check.data, updated_at: new Date().toISOString() }).eq("id", pay.id).eq("status", "pending");
      return json({ status: "failed" });
    }
    return json({ status: "pending" });
  } catch (e) {
    console.error(e);
    return json({ error: "Erreur serveur" }, 500);
  }
});
