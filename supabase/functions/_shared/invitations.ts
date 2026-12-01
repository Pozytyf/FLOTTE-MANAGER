export const invitationCorsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export const VALID_INVITATION_ROLES = [
  "company",
  "owner",
  "manager",
  "supervisor",
  "accountant",
  "driver",
] as const;

export type InvitationRole = (typeof VALID_INVITATION_ROLES)[number];

export interface InvitationCandidate {
  id: string;
  company_id: string;
  email: string;
  role: string;
  token_hash: string;
  expires_at: string;
  status: string;
}

export type InvitationValidationResult =
  | { ok: true }
  | {
      ok: false;
      code:
        | "already_processed"
        | "expired"
        | "email_mismatch"
        | "token_mismatch"
        | "invalid_role";
      status: number;
    };

export function normalizeInviteEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function evaluateInvitation(
  invitation: InvitationCandidate,
  callerEmail: string | null | undefined,
  providedTokenHash?: string | null,
  now: Date = new Date()
): InvitationValidationResult {
  if (invitation.status !== "pending") {
    return { ok: false, code: "already_processed", status: 409 };
  }

  const expiresAtMs = new Date(invitation.expires_at).getTime();
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now.getTime()) {
    return { ok: false, code: "expired", status: 410 };
  }

  if (!(VALID_INVITATION_ROLES as readonly string[]).includes(invitation.role)) {
    return { ok: false, code: "invalid_role", status: 400 };
  }

  if (providedTokenHash) {
    if (!constantTimeEqual(invitation.token_hash.toLowerCase(), providedTokenHash.toLowerCase())) {
      return { ok: false, code: "token_mismatch", status: 403 };
    }
  }

  const normalizedCaller = normalizeInviteEmail(callerEmail);
  const normalizedTarget = normalizeInviteEmail(invitation.email);
  if (!normalizedCaller || normalizedCaller !== normalizedTarget) {
    return { ok: false, code: "email_mismatch", status: 403 };
  }

  return { ok: true };
}
