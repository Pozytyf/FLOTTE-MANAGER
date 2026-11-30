export function getClientAddress(headers: Headers): string {
  const direct = headers.get("cf-connecting-ip") || headers.get("x-real-ip");
  if (direct?.trim()) return direct.trim();
  const hops = (headers.get("x-forwarded-for") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  return hops[hops.length - 1] ?? "unknown";
}

/** HMAC prevents straightforward enumeration of stored IP-address hashes. */
export async function hashClientAddress(address: string, secret: string): Promise<string> {
  if (!secret) throw new Error("A server-side rate-limit secret is required");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(address));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
