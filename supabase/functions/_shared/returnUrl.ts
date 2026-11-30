const DEFAULT_ALLOWED_ORIGINS = ["https://vtcmanager.lovable.app"];

export function isAllowedReturnUrl(rawUrl: unknown, allowedOrigins: string[] = []): boolean {
  if (typeof rawUrl !== "string" || rawUrl.length === 0 || rawUrl.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) return false;
  const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) return false;

  const trustedOrigins = [...DEFAULT_ALLOWED_ORIGINS, ...allowedOrigins];
  return trustedOrigins.some((candidate) => {
    if (!candidate.trim()) return false;
    try {
      const configured = new URL(candidate.trim());
      return configured.origin === parsed.origin;
    } catch {
      return false;
    }
  });
}
