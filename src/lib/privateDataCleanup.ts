import { LEGACY_PRIVATE_CACHES } from "./pwaRuntimeCaching";
import { LEGACY_QUEUE_KEY, QUEUE_PREFIX } from "./offlineQueue";

/** Prefix of the read cache written by useOfflineCache (private data). */
export const READ_CACHE_PREFIX = "vtc_cache_";

interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
}
interface CacheStorageLike { delete(name: string): Promise<boolean> }

/**
 * Removes private data cached on the device. Pending offline writes are kept:
 * they are stored per user and are only replayed for their owner.
 */
export function clearPrivateReadCache(storage: StorageLike): string[] {
  const removed: string[] = [];
  for (let i = storage.length - 1; i >= 0; i--) {
    const key = storage.key(i);
    if (!key || !key.startsWith(READ_CACHE_PREFIX)) continue;
    if (key.startsWith(QUEUE_PREFIX) || key === LEGACY_QUEUE_KEY) continue;
    removed.push(key);
  }
  removed.forEach((k) => storage.removeItem(k));
  return removed;
}

export async function deleteLegacyPrivateCaches(caches: CacheStorageLike | undefined): Promise<void> {
  if (!caches) return;
  await Promise.all(LEGACY_PRIVATE_CACHES.map((name) => caches.delete(name).catch(() => false)));
}

export async function clearPrivateDataOnSignOut(): Promise<void> {
  try { clearPrivateReadCache(window.localStorage); } catch { /* storage unavailable */ }
  try { await deleteLegacyPrivateCaches(typeof caches !== "undefined" ? caches : undefined); } catch { /* ignore */ }
}
