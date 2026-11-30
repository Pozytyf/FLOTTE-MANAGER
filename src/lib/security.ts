const DEFAULT_ALLOWED_HOST_SUFFIXES = [
  ".lovable.app",
  ".lovableproject.com",
  ".scf.usercontent.goog",
];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * Validates that a post-checkout / redirect URL points only to an approved origin
 * and uses https (or http exclusively for local loopback development).
 */
export function isSafeReturnUrl(rawUrl: string, allowedOrigins: string[] = []): boolean {
  if (typeof rawUrl !== "string" || rawUrl.length === 0 || rawUrl.length > 2048) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  const isLocal = LOCAL_HOSTS.has(host);

  if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) {
    return false;
  }

  if (isLocal) {
    return true;
  }

  for (const candidate of allowedOrigins) {
    if (!candidate) continue;
    try {
      const allowedUrl = new URL(candidate);
      if (allowedUrl.origin === parsed.origin) {
        return true;
      }
    } catch {
      // Ignore malformed env origins
    }
  }

  return DEFAULT_ALLOWED_HOST_SUFFIXES.some(
    (suffix) => host === suffix.slice(1) || host.endsWith(suffix)
  );
}

/**
 * Strips CR, LF, NUL and other ASCII control characters to prevent MIME / HTTP header injection.
 */
export function sanitizeMimeHeaderValue(value: string): string {
  let out = "";
  let prevCtrl = false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      if (!prevCtrl) {
        out += " ";
        prevCtrl = true;
      }
    } else {
      out += value[i];
      prevCtrl = false;
    }
  }
  return out.trim();
}

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

export function isValidEmailAddress(email: string): boolean {
  if (typeof email !== "string") return false;
  if (/[\r\n\0\s]/.test(email)) return false;
  if (email.length < 3 || email.length > 254) return false;
  return EMAIL_RE.test(email);
}

export function normalizePhoneNumber(phone: string): string {
  return phone.replace(/[\s().-]+/g, "").trim();
}

export function isValidE164Phone(phone: string): boolean {
  if (typeof phone !== "string") return false;
  if (/[\r\n\0]/.test(phone)) return false;
  const normalized = normalizePhoneNumber(phone);
  return /^\+[1-9]\d{6,14}$/.test(normalized);
}
