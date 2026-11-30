/**
 * Offline write queue.
 *
 * Guarantees:
 * - one queue per user (storage key contains the user id); an operation is
 *   only replayed when its userId matches the signed-in user;
 * - an operation is removed only after the backend confirmed it
 *   (`{ error: null }`); returned errors and thrown exceptions keep it in the
 *   queue with an exponential back-off;
 * - inserts carry a client-generated id, so replaying an insert that already
 *   reached the server hits a unique violation (23505) instead of creating a
 *   duplicate;
 * - the queue is persisted after every operation and a sync never runs twice
 *   in parallel for the same user.
 */

export type PendingOperation = "insert" | "update" | "delete";

export interface PendingChange {
  id: string;
  table: SyncableTable;
  operation: PendingOperation;
  data: Record<string, unknown>;
  timestamp: number;
  userId: string;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SYNCABLE_TABLES = [
  "incomes",
  "expenses",
  "maintenance",
  "shifts",
  "vehicles",
  "drivers",
  "documents",
  "invoices",
] as const;
export type SyncableTable = (typeof SYNCABLE_TABLES)[number];

export const QUEUE_PREFIX = "vtc_cache_pending_changes_";
export const LEGACY_QUEUE_KEY = "vtc_cache_pending_changes";
export const PENDING_CHANGED_EVENT = "vtc-pending-changed";

const BASE_RETRY_MS = 30_000;
const MAX_RETRY_MS = 60 * 60 * 1000;

export const queueKey = (userId: string) => `${QUEUE_PREFIX}${userId}`;

export function retryDelay(attempts: number): number {
  return Math.min(BASE_RETRY_MS * 2 ** Math.max(0, attempts - 1), MAX_RETRY_MS);
}

function isSyncableTable(value: unknown): value is SyncableTable {
  return typeof value === "string" && (SYNCABLE_TABLES as readonly string[]).includes(value);
}

function isValidChange(value: unknown): value is PendingChange {
  if (!value || typeof value !== "object") return false;
  const c = value as Partial<PendingChange>;
  return (
    typeof c.id === "string" &&
    isSyncableTable(c.table) &&
    (c.operation === "insert" || c.operation === "update" || c.operation === "delete") &&
    !!c.data && typeof c.data === "object" &&
    typeof c.userId === "string" && c.userId.length > 0
  );
}

function parseList(raw: string | null): unknown[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Returns the queue of `userId`; entries belonging to anyone else are ignored. */
export function readQueue(storage: KeyValueStorage, userId: string): PendingChange[] {
  return parseList(storage.getItem(queueKey(userId)))
    .filter(isValidChange)
    .filter((c) => c.userId === userId)
    .map((c) => ({
      ...c,
      attempts: typeof c.attempts === "number" ? c.attempts : 0,
      nextAttemptAt: typeof c.nextAttemptAt === "number" ? c.nextAttemptAt : 0,
    }));
}

export function writeQueue(storage: KeyValueStorage, userId: string, queue: PendingChange[]): void {
  if (queue.length === 0) storage.removeItem(queueKey(userId));
  else storage.setItem(queueKey(userId), JSON.stringify(queue));
}

/**
 * Moves the legacy shared queue entries that belong to `userId` into that
 * user's own queue. Entries of other users stay in the legacy key (never
 * replayed by this account); entries with no owner are dropped because they
 * cannot be attributed safely.
 */
export function migrateLegacyQueue(storage: KeyValueStorage, userId: string): number {
  const legacy = parseList(storage.getItem(LEGACY_QUEUE_KEY));
  if (legacy.length === 0) return 0;
  const mine: PendingChange[] = [];
  const others: unknown[] = [];
  for (const entry of legacy) {
    const owner = (entry as { userId?: unknown })?.userId;
    if (typeof owner !== "string" || owner.length === 0) continue;
    if (owner !== userId) { others.push(entry); continue; }
    const candidate = { attempts: 0, nextAttemptAt: 0, ...(entry as object) };
    if (isValidChange(candidate)) mine.push(candidate);
  }
  if (mine.length > 0) {
    const existing = readQueue(storage, userId);
    const known = new Set(existing.map((c) => c.id));
    writeQueue(storage, userId, [...existing, ...mine.filter((c) => !known.has(c.id))]);
  }
  if (others.length > 0) storage.setItem(LEGACY_QUEUE_KEY, JSON.stringify(others));
  else storage.removeItem(LEGACY_QUEUE_KEY);
  return mine.length;
}

export function enqueueChange(
  storage: KeyValueStorage,
  userId: string,
  change: { table: SyncableTable; operation: PendingOperation; data: Record<string, unknown> },
  options: { now?: number; generateId?: () => string } = {},
): PendingChange {
  if (!userId) throw new Error("Cannot queue an offline change without a signed-in user");
  if (!isSyncableTable(change.table)) throw new Error(`Table not allowed for offline sync: ${change.table}`);
  const now = options.now ?? Date.now();
  const generateId = options.generateId ?? (() => crypto.randomUUID());
  const data = { ...change.data };
  if (change.operation === "insert") {
    if (typeof data.id !== "string") data.id = generateId();
    data.user_id = userId;
  } else if (typeof data.id !== "string") {
    throw new Error(`An ${change.operation} needs the record id`);
  }
  const entry: PendingChange = {
    id: generateId(),
    table: change.table,
    operation: change.operation,
    data,
    timestamp: now,
    userId,
    attempts: 0,
    nextAttemptAt: 0,
  };
  writeQueue(storage, userId, [...readQueue(storage, userId), entry]);
  return entry;
}

// ---------------------------------------------------------------------------
// Replay

export interface BackendError { message: string; code?: string }
export interface BackendResult { error: BackendError | null; data?: unknown }

type Awaitable<T> = PromiseLike<T>;
interface SelectableResult {
  select(columns: string): Awaitable<BackendResult>;
}
interface OwnerFilter extends SelectableResult {
  eq(column: string, value: unknown): SelectableResult;
}
export interface SyncClient {
  from(table: string): {
    insert(values: Record<string, unknown>): Awaitable<BackendResult>;
    update(values: Record<string, unknown>): { eq(column: string, value: unknown): OwnerFilter };
    delete(): { eq(column: string, value: unknown): OwnerFilter };
  };
}

export interface SyncOptions {
  client: SyncClient;
  storage: KeyValueStorage;
  userId: string;
  /** Re-read before every operation; the sync stops if the account changed or signed out. */
  getCurrentUserId: () => string | null | Promise<string | null>;
  isOnline?: () => boolean;
  now?: () => number;
}

export interface SyncResult {
  synced: number;
  failed: number;
  deferred: number;
  remaining: number;
  aborted: boolean;
}

const UNIQUE_VIOLATION = "23505";

async function applyChange(client: SyncClient, change: PendingChange): Promise<BackendError | null> {
  const table = client.from(change.table);
  const id = change.data.id;
  if (change.operation === "insert") {
    const { error } = await table.insert({ ...change.data, user_id: change.userId });
    if (error && error.code === UNIQUE_VIOLATION) return null; // already applied by a previous replay
    return error;
  }
  if (change.operation === "update") {
    const { id: _id, user_id: _owner, ...values } = change.data;
    const { error, data } = await table.update(values).eq("id", id).eq("user_id", change.userId).select("id");
    if (error) return error;
    if (!Array.isArray(data) || data.length === 0) {
      return { message: "No row updated (record missing or not permitted)" };
    }
    return null;
  }
  const { error } = await table.delete().eq("id", id).eq("user_id", change.userId).select("id");
  return error; // 0 rows deleted means it is already gone: success
}

const running = new Map<string, Promise<SyncResult>>();

export function syncQueue(options: SyncOptions): Promise<SyncResult> {
  const current = running.get(options.userId);
  if (current) return current;
  const promise = runSync(options).finally(() => running.delete(options.userId));
  running.set(options.userId, promise);
  return promise;
}

async function runSync({ client, storage, userId, getCurrentUserId, isOnline, now = Date.now }: SyncOptions): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, failed: 0, deferred: 0, remaining: 0, aborted: false };
  if (!userId) return { ...result, aborted: true };

  const snapshot = readQueue(storage, userId);
  const blockedRecords = new Set<string>();

  const persist = (mutate: (queue: PendingChange[]) => PendingChange[]) => {
    // Re-read so changes queued while the sync runs are not lost.
    writeQueue(storage, userId, mutate(readQueue(storage, userId)));
  };

  for (const change of snapshot) {
    if (isOnline && !isOnline()) { result.aborted = true; break; }
    if ((await getCurrentUserId()) !== userId) { result.aborted = true; break; }
    if (change.userId !== userId) continue;

    const recordKey = `${change.table}:${String(change.data.id)}`;
    if (blockedRecords.has(recordKey) || change.nextAttemptAt > now()) {
      blockedRecords.add(recordKey); // keep per-record ordering
      result.deferred++;
      continue;
    }

    let error: BackendError | null;
    try {
      error = await applyChange(client, change);
    } catch (e) {
      error = { message: e instanceof Error ? e.message : "Network error" };
    }

    if (!error) {
      result.synced++;
      persist((queue) => queue.filter((c) => c.id !== change.id));
    } else {
      result.failed++;
      blockedRecords.add(recordKey);
      const attempts = change.attempts + 1;
      persist((queue) =>
        queue.map((c) =>
          c.id === change.id
            ? { ...c, attempts, nextAttemptAt: now() + retryDelay(attempts), lastError: error!.message }
            : c,
        ),
      );
    }
  }

  result.remaining = readQueue(storage, userId).length;
  return result;
}
