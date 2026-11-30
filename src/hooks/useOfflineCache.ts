import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { visibleScopedCacheState } from "@/lib/scopedCache";
import {
  enqueueChange,
  migrateLegacyQueue,
  PENDING_CHANGED_EVENT,
  readQueue,
  syncQueue,
  type PendingOperation,
  type SyncableTable,
  type SyncClient,
  type SyncResult,
} from "@/lib/offlineQueue";

const CACHE_PREFIX = "vtc_cache_";
const CACHE_EXPIRY_MS = 30 * 60 * 1000; // 30 minutes

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

export function useOfflineCache<T>(
  key: string,
  fetchFn: () => Promise<T>,
  dependencies: ReadonlyArray<unknown> = []
) {
  const { user } = useAuth();
  const scopedKey = `${user?.id ?? "anon"}_${key}`;
  const [cacheState, setCacheState] = useState<{ key: string; data: T | null; loading: boolean }>({
    key: scopedKey,
    data: null,
    loading: true,
  });
  // Never render the previous account's cached data during the render that
  // observes an account switch; effects run only after that render.
  const visibleState = visibleScopedCacheState(cacheState, scopedKey);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const depKey = JSON.stringify(dependencies);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      setCacheState((previous) => ({
        key: scopedKey,
        data: previous.key === scopedKey ? previous.data : null,
        loading: true,
      }));

      const cached = getFromCache<T>(scopedKey);
      if (cached && active) {
        setCacheState({ key: scopedKey, data: cached, loading: true });
        if (isOffline) {
          setCacheState({ key: scopedKey, data: cached, loading: false });
          return;
        }
      }

      if (!isOffline) {
        try {
          const freshData = await fetchFn();
          if (active) {
            setCacheState({ key: scopedKey, data: freshData, loading: true });
            saveToCache(scopedKey, freshData);
          }
        } catch {
          if (cached && active) {
            console.log("Using cached data due to fetch error");
          }
        }
      }

      if (active) {
        setCacheState((previous) => previous.key === scopedKey
          ? { ...previous, loading: false }
          : previous);
      }
    };

    void loadData();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedKey, isOffline, depKey]);

  const refresh = useCallback(async () => {
    if (isOffline) return;
    setCacheState({ key: scopedKey, data: visibleState.data, loading: true });
    try {
      const freshData = await fetchFn();
      setCacheState({ key: scopedKey, data: freshData, loading: true });
      saveToCache(scopedKey, freshData);
    } catch (error) {
      console.error("Error refreshing data:", error);
    }
    setCacheState((previous) => previous.key === scopedKey
      ? { ...previous, loading: false }
      : previous);
  }, [fetchFn, isOffline, scopedKey, visibleState.data]);

  return { data: visibleState.data, loading: visibleState.loading, isOffline, refresh };
}

function getFromCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;

    const entry: CacheEntry<T> = JSON.parse(raw);
    const now = Date.now();

    if (now - entry.timestamp < CACHE_EXPIRY_MS) {
      return entry.data;
    }

    localStorage.removeItem(CACHE_PREFIX + key);
    return null;
  } catch {
    return null;
  }
}

function saveToCache<T>(key: string, data: T): void {
  try {
    const entry: CacheEntry<T> = {
      data,
      timestamp: Date.now(),
    };
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    clearOldCaches();
    try {
      const entry: CacheEntry<T> = {
        data,
        timestamp: Date.now(),
      };
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
    } catch (error) {
      console.error("Failed to save to cache:", error);
    }
  }
}

function clearOldCaches(): void {
  const keys = Object.keys(localStorage);
  const cacheKeys = keys.filter(k => k.startsWith(CACHE_PREFIX));

  const entries = cacheKeys.map(key => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const entry = JSON.parse(raw) as { timestamp: number };
      return { key, timestamp: entry.timestamp };
    } catch {
      return null;
    }
  }).filter(Boolean) as { key: string; timestamp: number }[];

  entries.sort((a, b) => a.timestamp - b.timestamp);

  const toRemove = entries.slice(0, Math.ceil(entries.length / 2));
  toRemove.forEach(entry => localStorage.removeItem(entry.key));
}

// Hook for syncing offline changes (see src/lib/offlineQueue.ts for the guarantees)
export function usePendingSync() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [pendingCount, setPendingCount] = useState(0);

  const refreshCount = useCallback(() => {
    setPendingCount(userId ? readQueue(window.localStorage, userId).length : 0);
  }, [userId]);

  useEffect(() => {
    if (userId) migrateLegacyQueue(window.localStorage, userId);
    refreshCount();
    const onChange = () => refreshCount();
    window.addEventListener(PENDING_CHANGED_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(PENDING_CHANGED_EVENT, onChange);
      window.removeEventListener("storage", onChange);
    };
  }, [userId, refreshCount]);

  const addPendingChange = useCallback(
    (table: SyncableTable, operation: PendingOperation, data: Record<string, unknown>) => {
      if (!userId) throw new Error("Not signed in");
      const entry = enqueueChange(window.localStorage, userId, { table, operation, data });
      window.dispatchEvent(new Event(PENDING_CHANGED_EVENT));
      return entry;
    },
    [userId],
  );

  const syncPendingChanges = useCallback(async (): Promise<SyncResult> => {
    const empty: SyncResult = { synced: 0, failed: 0, deferred: 0, remaining: 0, aborted: false };
    if (!userId) return { ...empty, aborted: true };
    if (!navigator.onLine) return { ...empty, remaining: readQueue(window.localStorage, userId).length, aborted: true };
    try {
      return await syncQueue({
        client: supabase as unknown as SyncClient,
        storage: window.localStorage,
        userId,
        getCurrentUserId: async () => (await supabase.auth.getSession()).data.session?.user.id ?? null,
        isOnline: () => navigator.onLine,
      });
    } finally {
      window.dispatchEvent(new Event(PENDING_CHANGED_EVENT));
    }
  }, [userId]);

  return { pendingCount, addPendingChange, syncPendingChanges };
}
