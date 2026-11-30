import { describe, expect, it } from "vitest";
import {
  enqueueChange,
  queueKey,
  readQueue,
  syncQueue,
  type KeyValueStorage,
  type SyncClient,
} from "./offlineQueue";

function createStorage(): KeyValueStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
  };
}

function createIdGenerator() {
  let next = 0;
  return () => `generated-${++next}`;
}

describe("offline write queue account isolation and replay", () => {
  it("scopes queued inserts to their owner and assigns stable record ids", () => {
    const storage = createStorage();
    const first = enqueueChange(storage, "user-a", {
      table: "incomes",
      operation: "insert",
      data: { amount: 25000, user_id: "attacker" },
    }, { generateId: createIdGenerator(), now: 100 });

    enqueueChange(storage, "user-b", {
      table: "expenses",
      operation: "insert",
      data: { amount: 5000 },
    }, { generateId: createIdGenerator(), now: 101 });

    expect(first.data.user_id).toBe("user-a");
    expect(first.data.id).toBe("generated-1");
    expect(readQueue(storage, "user-a")).toHaveLength(1);
    expect(readQueue(storage, "user-b")).toHaveLength(1);
    expect(storage.getItem(queueKey("user-a"))).not.toBe(storage.getItem(queueKey("user-b")));
  });

  it("never replays another account's pending writes after an account switch", async () => {
    const storage = createStorage();
    enqueueChange(storage, "user-a", {
      table: "incomes", operation: "insert", data: { amount: 1000 },
    }, { generateId: createIdGenerator(), now: 100 });

    let calls = 0;
    const client: SyncClient = {
      from: () => ({
        insert: async () => { calls += 1; return { error: null }; },
        update: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ error: null, data: [{ id: "x" }] }) }) }) }),
        delete: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ error: null, data: [] }) }) }) }),
      }),
    };

    const result = await syncQueue({
      client,
      storage,
      userId: "user-a",
      getCurrentUserId: () => "user-b",
      now: () => 200,
    });

    expect(result.aborted).toBe(true);
    expect(calls).toBe(0);
    expect(result.remaining).toBe(1);
  });

  it("keeps failed writes queued and applies exponential retry backoff", async () => {
    const storage = createStorage();
    enqueueChange(storage, "user-a", {
      table: "incomes", operation: "insert", data: { amount: 1000 },
    }, { generateId: createIdGenerator(), now: 100 });

    const client: SyncClient = {
      from: () => ({
        insert: async () => ({ error: { message: "temporary failure", code: "503" } }),
        update: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ error: null, data: [] }) }) }) }),
        delete: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ error: null, data: [] }) }) }) }),
      }),
    };

    const result = await syncQueue({
      client,
      storage,
      userId: "user-a",
      getCurrentUserId: () => "user-a",
      now: () => 1_000,
    });

    const [pending] = readQueue(storage, "user-a");
    expect(result.failed).toBe(1);
    expect(result.remaining).toBe(1);
    expect(pending.attempts).toBe(1);
    expect(pending.nextAttemptAt).toBe(31_000);
    expect(pending.lastError).toBe("temporary failure");
  });

  it("treats an already-inserted record as a successful idempotent replay", async () => {
    const storage = createStorage();
    enqueueChange(storage, "user-a", {
      table: "incomes", operation: "insert", data: { amount: 1000 },
    }, { generateId: createIdGenerator(), now: 100 });

    const client: SyncClient = {
      from: () => ({
        insert: async () => ({ error: { message: "duplicate key", code: "23505" } }),
        update: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ error: null, data: [] }) }) }) }),
        delete: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ error: null, data: [] }) }) }) }),
      }),
    };

    const result = await syncQueue({
      client,
      storage,
      userId: "user-a",
      getCurrentUserId: () => "user-a",
      now: () => 1_000,
    });

    expect(result.synced).toBe(1);
    expect(result.remaining).toBe(0);
    expect(readQueue(storage, "user-a")).toHaveLength(0);
  });

  it("does not allow offline updates to rewrite the record owner", async () => {
    const storage = createStorage();
    enqueueChange(storage, "user-a", {
      table: "vehicles",
      operation: "update",
      data: { id: "vehicle-1", user_id: "user-b", mileage: 90000 },
    }, { generateId: createIdGenerator(), now: 100 });

    let updatedValues: Record<string, unknown> | null = null;
    const filters: Array<{ column: string; value: unknown }> = [];
    const client: SyncClient = {
      from: () => ({
        insert: async () => ({ error: null }),
        update: (values) => {
          updatedValues = values;
          return { eq: (column, value) => {
            filters.push({ column, value });
            return { eq: (nextColumn, nextValue) => {
              filters.push({ column: nextColumn, value: nextValue });
              return { select: async () => ({ error: null, data: [{ id: "vehicle-1" }] }) };
            }, select: async () => ({ error: null, data: [{ id: "vehicle-1" }] }) };
          } };
        },
        delete: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ error: null, data: [] }) }) }) }),
      }),
    };

    const result = await syncQueue({
      client,
      storage,
      userId: "user-a",
      getCurrentUserId: () => "user-a",
      now: () => 1_000,
    });

    expect(result.synced).toBe(1);
    expect(updatedValues).toEqual({ mileage: 90000 });
    expect(filters).toEqual([
      { column: "id", value: "vehicle-1" },
      { column: "user_id", value: "user-a" },
    ]);
  });
});
