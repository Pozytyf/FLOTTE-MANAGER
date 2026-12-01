import { createClient } from "npm:@supabase/supabase-js@2";
import {
  evaluateInvitation,
  invitationCorsHeaders,
  normalizeInviteEmail,
  sha256Hex,
  type InvitationCandidate,
} from "../_shared/invitations.ts";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...invitationCorsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: invitationCorsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Méthode non autorisée" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user || !user.email) {
      return json({ error: "Authentification requise" }, 401);
    }

    let providedToken = "";
    try {
      const payload = await req.json();
      if (payload && typeof payload.token === "string") {
        providedToken = payload.token.trim();
      }
    } catch {
      // Optional JSON body; empty body triggers auto-claim by verified account email
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const callerEmail = normalizeInviteEmail(user.email);
    const now = new Date();

    let candidates: InvitationCandidate[] = [];
    let providedTokenHash: string | null = null;

    if (providedToken) {
      providedTokenHash = await sha256Hex(providedToken);
      const { data: inv, error: invErr } = await admin
        .from("company_invitations")
        .select("id, company_id, email, role, token_hash, expires_at, status")
        .eq("token_hash", providedTokenHash)
        .maybeSingle();

      if (invErr) throw invErr;
      if (!inv) {
        return json({ error: "Invitation introuvable" }, 404);
      }

      const check = evaluateInvitation(inv, callerEmail, providedTokenHash, now);
      if (!check.ok) {
        if (check.code === "expired" && inv.status === "pending") {
          await admin
            .from("company_invitations")
            .update({ status: "expired", updated_at: now.toISOString() })
            .eq("id", inv.id)
            .eq("status", "pending");
        }
        const messages: Record<typeof check.code, string> = {
          already_processed: "Cette invitation a déjà été utilisée ou révoquée.",
          expired: "Cette invitation a expiré.",
          email_mismatch: "Cette invitation est destinée à une autre adresse e-mail.",
          token_mismatch: "Jeton d’invitation invalide.",
          invalid_role: "Rôle d’invitation invalide.",
        };
        return json({ error: messages[check.code], code: check.code }, check.status);
      }
      candidates = [inv];
    } else {
      const { data: pendingRows, error: listErr } = await admin
        .from("company_invitations")
        .select("id, company_id, email, role, token_hash, expires_at, status")
        .eq("status", "pending")
        .ilike("email", callerEmail);

      if (listErr) throw listErr;
      candidates = (pendingRows ?? []).filter((row) => {
        const res = evaluateInvitation(row, callerEmail, null, now);
        return res.ok;
      });
    }

    const accepted: Array<{ invitation_id: string; company_id: string; role: string }> = [];

    for (const inv of candidates) {
      // Enforce company plan user quota unless caller is already a member or owner is admin
      const { data: existingMember } = await admin
        .from("company_members")
        .select("id")
        .eq("company_id", inv.company_id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (!existingMember) {
        const { data: companyRow } = await admin
          .from("companies")
          .select("owner_user_id")
          .eq("id", inv.company_id)
          .maybeSingle();

        const planOwnerId = companyRow?.owner_user_id ?? user.id;
        const [{ data: ownerAdminRole }, { data: effPlan }] = await Promise.all([
          admin
            .from("user_roles")
            .select("role")
            .eq("user_id", planOwnerId)
            .eq("role", "admin")
            .maybeSingle(),
          admin.rpc("effective_plan", { _user_id: planOwnerId }),
        ]);

        if (!ownerAdminRole) {
          const { data: limitVal } = await admin.rpc("plan_user_limit", {
            _plan: typeof effPlan === "string" && effPlan ? effPlan : "free",
          });
          if (typeof limitVal === "number") {
            const { count: currentMembers } = await admin
              .from("company_members")
              .select("id", { count: "exact", head: true })
              .eq("company_id", inv.company_id)
              .in("status", ["active", "invited"]);

            if ((currentMembers ?? 0) >= limitVal) {
              if (providedToken) {
                return json(
                  { error: `PLAN_LIMIT_USERS: la société a atteint sa limite de ${limitVal} utilisateur(s)` },
                  403
                );
              }
              continue;
            }
          }
        }
      }

      const { data: claimed, error: claimErr } = await admin
        .from("company_invitations")
        .update({
          status: "accepted",
          accepted_at: now.toISOString(),
          accepted_by: user.id,
          updated_at: now.toISOString(),
        })
        .eq("id", inv.id)
        .eq("status", "pending")
        .select("id, company_id, role")
        .maybeSingle();

      if (claimErr || !claimed) continue;

      const { error: memberErr } = await admin.from("company_members").upsert(
        {
          company_id: inv.company_id,
          user_id: user.id,
          role: inv.role,
          status: "active",
          invited_email: callerEmail,
          updated_at: now.toISOString(),
        },
        { onConflict: "company_id,user_id" }
      );

      if (memberErr) {
        throw memberErr;
      }

      accepted.push({
        invitation_id: claimed.id,
        company_id: claimed.company_id,
        role: claimed.role,
      });
    }

    return json({ accepted });
  } catch (error) {
    console.error("accept-company-invitation error:", error);
    return json({ error: "Erreur lors de la validation de l’invitation" }, 500);
  }
});
