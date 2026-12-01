import { describe, expect, it } from "vitest";
import {
  evaluateInvitation,
  normalizeInviteEmail,
  sha256Hex,
  type InvitationCandidate,
} from "./invitations";

describe("company invitation helpers", () => {
  const baseInvitation: InvitationCandidate = {
    id: "inv-1",
    company_id: "comp-1",
    email: "Manager.Demo@vtcmanager.demo",
    role: "manager",
    token_hash: "",
    expires_at: "2026-12-10T00:00:00.000Z",
    status: "pending",
  };

  it("hashes invitation tokens deterministically with SHA-256", async () => {
    const hashA = await sha256Hex("secret-token-123");
    const hashB = await sha256Hex("secret-token-123");
    const hashC = await sha256Hex("secret-token-456");

    expect(hashA).toHaveLength(64);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashC);
  });

  it("accepts a valid pending invitation matching verified email and token hash", async () => {
    const tokenHash = await sha256Hex("token-valid");
    const result = evaluateInvitation(
      { ...baseInvitation, token_hash: tokenHash },
      "manager.demo@vtcmanager.demo",
      tokenHash,
      new Date("2026-12-01T12:00:00.000Z")
    );
    expect(result).toEqual({ ok: true });
  });

  it("rejects mismatched email, expired invitation, revoked status, or wrong token", async () => {
    const tokenHash = await sha256Hex("token-valid");
    const candidate = { ...baseInvitation, token_hash: tokenHash };
    const now = new Date("2026-12-01T12:00:00.000Z");

    expect(evaluateInvitation(candidate, "other@vtcmanager.demo", tokenHash, now)).toEqual({
      ok: false,
      code: "email_mismatch",
      status: 403,
    });

    expect(
      evaluateInvitation(candidate, "manager.demo@vtcmanager.demo", await sha256Hex("wrong"), now)
    ).toEqual({
      ok: false,
      code: "token_mismatch",
      status: 403,
    });

    expect(
      evaluateInvitation(
        candidate,
        "manager.demo@vtcmanager.demo",
        tokenHash,
        new Date("2026-12-11T00:00:00.000Z")
      )
    ).toEqual({
      ok: false,
      code: "expired",
      status: 410,
    });

    expect(
      evaluateInvitation({ ...candidate, status: "revoked" }, "manager.demo@vtcmanager.demo", tokenHash, now)
    ).toEqual({
      ok: false,
      code: "already_processed",
      status: 409,
    });

    expect(normalizeInviteEmail("  USER@Example.COM ")).toBe("user@example.com");
  });
});
