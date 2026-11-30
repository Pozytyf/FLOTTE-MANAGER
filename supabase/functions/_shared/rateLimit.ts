export function getClientAddress(headers: Headers): string {
  const direct = headers.get("cf-connecting-ip") || headers.get("x-real-ip");
  if (direct?.trim()) return direct.trim();
  const hops = (headers.get("x-forwarded-for") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  return hops[hops.length - 1] ?? "unknown";
}

export async function hashClientAddress(address: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
