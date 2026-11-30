import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/plans.ts";
import { isExactCinetPayAmount, isValidCinetPayTransactionId } from "../_shared/payments.ts";

const MAX_BODY_BYTES = 16_384;

// CinetPay notifications are untrusted input. Payment status and amount are
// always re-read from CinetPay before the database is changed.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method === "GET") return new Response("OK");
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ error: "requête trop volumineuse" }, 413);
  }

  try {
    const apikey = Deno.env.get("CINETPAY_API_KEY");
    const siteId = Deno.env.get("CINETPAY_SITE_ID");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!apikey || !siteId || !supabaseUrl || !serviceRoleKey) {
      return json({ error: "Paiement non configuré" }, 503);
    }

    let transactionId = "";
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body: unknown = await req.json();
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ error: "notification invalide" }, 400);
      }
      const payload = body as Record<string, unknown>;
      transactionId = String(payload.transaction_id ?? payload.cpm_trans_id ?? "");
    } else if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      transactionId = String(form.get("cpm_trans_id") ?? "");
    } else {
      return json({ error: "type de contenu non accepté" }, 415);
    }

    if (!isValidCinetPayTransactionId(transactionId)) {
      return json({ error: "transaction invalide" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: payment, error: paymentError } = await admin
      .from("subscription_payments")
      .select("id, amount, status")
      .eq("transaction_id", transactionId)
      .maybeSingle();

    if (paymentError) {
      console.error("Payment lookup failed:", paymentError.message);
      return json({ error: "vérification du paiement impossible" }, 500);
    }
    if (!payment) return json({ error: "transaction inconnue" }, 404);
    if (payment.status === "paid") return json({ status: "paid" });

    const response = await fetch("https://api-checkout.cinetpay.com/v2/payment/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apikey, site_id: siteId, transaction_id: transactionId }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error("CinetPay status check failed:", response.status);
      return json({ error: "vérification CinetPay indisponible" }, 502);
    }

    const check: unknown = await response.json();
    if (!check || typeof check !== "object" || Array.isArray(check)) {
      return json({ error: "réponse CinetPay invalide" }, 502);
    }
    const provider = check as {
      data?: { status?: unknown; amount?: unknown };
    };
    const status = provider.data?.status;
    const paidAmount = Number(provider.data?.amount);

    // A payment must match the expected amount exactly; overpayments are not
    // silently converted into a successful subscription.
    if (status === "ACCEPTED" && isExactCinetPayAmount(payment.amount, paidAmount)) {
      const { data: result, error } = await admin.rpc("process_cinetpay_payment", {
        p_transaction_id: transactionId,
        p_provider_payload: provider.data,
      });
      if (error) {
        // Return a retryable error. The SQL function commits payment and
        // subscription activation atomically, so a retry cannot double-extend.
        console.error("Atomic payment processing failed:", error.message);
        return json({ error: "activation de l'abonnement impossible" }, 500);
      }
      return json(result ?? { status: "paid" });
    }

    if (status === "REFUSED" || status === "CANCELED" || status === "CANCELLED") {
      const { error } = await admin
        .from("subscription_payments")
        .update({ status: "failed", provider_payload: provider.data, updated_at: new Date().toISOString() })
        .eq("id", payment.id)
        .eq("status", "pending");
      if (error) {
        console.error("Payment failure update failed:", error.message);
        return json({ error: "mise à jour du paiement impossible" }, 500);
      }
      return json({ status: "failed" });
    }

    if (status === "ACCEPTED") {
      console.error("CinetPay amount mismatch:", { transactionId, expected: payment.amount, received: paidAmount });
      return json({ error: "montant du paiement incorrect" }, 409);
    }
    return json({ status: "pending" });
  } catch (error) {
    console.error("CinetPay webhook error:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Erreur serveur" }, 500);
  }
});
