import { describe, expect, it } from "vitest";
import {
  isSafeReturnUrl,
  isValidE164Phone,
  isValidEmailAddress,
  normalizePhoneNumber,
  sanitizeMimeHeaderValue,
} from "./security";
import { validateAvatarUpload, validateDocumentUpload } from "./uploadSecurity";
import { buildSafeChartCss } from "@/components/ui/chart";
import { toCsv } from "./csv";

describe("security audit PoC & regression tests", () => {
  it("blocks untrusted external, credential-bearing, or non-https return URLs (open redirect)", () => {
    // Attack payloads
    expect(isSafeReturnUrl("https://evil.example/phish")).toBe(false);
    expect(isSafeReturnUrl("https://another-app.lovable.app/phish")).toBe(false);
    expect(isSafeReturnUrl("https://vtcmanager.lovable.app.evil.example/")).toBe(false);
    expect(isSafeReturnUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeReturnUrl("https://attacker@vtcmanager.lovable.app/settings")).toBe(false);
    expect(isSafeReturnUrl("http://vtcmanager.lovable.app/settings")).toBe(false);

    // Valid app return URLs
    expect(isSafeReturnUrl("https://vtcmanager.lovable.app/settings?paid=1")).toBe(true);
    expect(isSafeReturnUrl("http://localhost:3000/settings")).toBe(true);
    expect(isSafeReturnUrl("https://custom.vtc-fleet.ci/billing", ["https://custom.vtc-fleet.ci"])).toBe(true);
  });

  it("blocks SVG and scriptable uploads while forcing canonical extensions for avatars and documents", () => {
    // XSS-capable SVG avatar upload attempt
    expect(
      validateAvatarUpload({
        name: "avatar.svg",
        type: "image/svg+xml",
        size: 1024,
      })
    ).toEqual({ ok: false, reason: "invalid_type" });

    // Polyglot / double extension disguised as image
    expect(
      validateAvatarUpload({
        name: "payload.html",
        type: "",
        size: 512,
      })
    ).toEqual({ ok: false, reason: "invalid_type" });

    // SVG document upload blocked
    expect(
      validateDocumentUpload({
        name: "doc.svg",
        type: "image/svg+xml",
        size: 2048,
      })
    ).toEqual({ ok: false, reason: "invalid_type" });

    // Valid PNG avatar ignores crafted filename suffix and derives canonical ext from MIME
    expect(
      validateAvatarUpload({
        name: "photo.weird.PNG",
        type: "image/png",
        size: 10240,
      })
    ).toEqual({ ok: true, ext: "png" });

    // Valid PDF document passes
    expect(
      validateDocumentUpload({
        name: "carte_grise.pdf",
        type: "application/pdf",
        size: 250_000,
      })
    ).toEqual({ ok: true, ext: "pdf" });
  });

  it("neutralizes CSS injection payloads in ChartStyle CSS generation", () => {
    const css = buildSafeChartCss('evil"] {} body { background: url(https://evil.example) } [data-chart="x', {
      malicious: {
        color: "red; } body { background: url(https://evil.example); } /*",
      },
      safeSeries: {
        color: "hsl(var(--accent))",
      },
    });

    expect(css).not.toContain("evil.example");
    expect(css).not.toContain("url(");
    expect(css).not.toContain("background:");
    expect(css).toContain("--color-safeSeries: hsl(var(--accent));");
  });

  it("blocks CR/LF MIME header injection and validates recipient email & WhatsApp phone numbers", () => {
    const crlfEmail = "driver@example.com\r\nBcc: attacker@evil.example";
    expect(isValidEmailAddress(crlfEmail)).toBe(false);
    expect(sanitizeMimeHeaderValue("VTC\r\nBcc: evil@example.com")).toBe("VTC Bcc: evil@example.com");

    expect(isValidEmailAddress("manager@vtc-fleet.ci")).toBe(true);
    expect(isValidE164Phone("+225 07 00 00 00 00")).toBe(true);
    expect(normalizePhoneNumber("+225 07-00-00")).toBe("+225070000");
    expect(isValidE164Phone("0700000000")).toBe(false);
    expect(isValidE164Phone("+2250700000\r\nX-Injected: 1")).toBe(false);
  });

  it("escapes CSV spreadsheet formula injection payloads", () => {
    const csv = toCsv([
      ["=CMD|' /C calc'!A0", "+1+1", "-2+3", "@SUM(A1:A2)", "Normal text"],
    ]);
    expect(csv).toBe(
      `"'=CMD|' /C calc'!A0","'+1+1","'-2+3","'@SUM(A1:A2)","Normal text"`
    );
  });
});
