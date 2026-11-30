/**
 * Shift closure.
 *
 * The closure runs in ONE database transaction through the `close_shift`
 * function: the shift update, the income, the fuel expense and the vehicle
 * mileage are all saved, or none of them is. The function locks the shift
 * row and returns `already_closed` when the shift is no longer active, so a
 * double click, a second tab or a retry after a network error can never
 * create a second income or expense (incomes.shift_id / expenses.shift_id are
 * also unique in the database).
 */

export interface RpcError { message: string; code?: string }
export interface RpcResult { data: unknown; error: RpcError | null }
export interface ClosureClient {
  rpc(fn: "close_shift", args: Record<string, unknown>): PromiseLike<RpcResult>;
}

export interface ActiveShiftSnapshot {
  id: string;
  start_mileage: number;
}

export interface CloseShiftInput {
  shift: ActiveShiftSnapshot;
  endMileage: number;
  revenue: number;
  fuel: number;
  notes: string | null;
  /** yyyy-MM-dd of the closing day, local time */
  day: string;
}

export type CloseShiftValidation = "invalid_mileage" | "invalid_revenue" | "invalid_fuel" | "invalid_day";

export function validateClosure(input: Pick<CloseShiftInput, "shift" | "endMileage" | "revenue" | "fuel"> & { day?: string }): CloseShiftValidation | null {
  if (!Number.isInteger(input.endMileage) || input.endMileage < input.shift.start_mileage) return "invalid_mileage";
  if (!Number.isFinite(input.revenue) || input.revenue < 0) return "invalid_revenue";
  if (!Number.isFinite(input.fuel) || input.fuel < 0) return "invalid_fuel";
  if (input.day !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.day)) return "invalid_day";
  return null;
}

export type CloseShiftOutcome =
  | { status: "closed"; incomeId: string; expenseId: string | null; vehicleUpdated: boolean }
  | { status: "already_closed" }
  | { status: "failed"; step: "validation"; reason: CloseShiftValidation }
  /** Refused by the database: the transaction was rolled back, nothing was saved. */
  | { status: "failed"; step: "server"; reason: CloseShiftValidation | "not_found" | "not_authenticated" | "error"; message: string }
  /** No answer (network): the closure may or may not have been saved; retrying is safe. */
  | { status: "failed"; step: "network"; message: string };

const SERVER_REASONS: Record<string, CloseShiftValidation | "not_found" | "not_authenticated"> = {
  invalid_mileage: "invalid_mileage",
  invalid_revenue: "invalid_revenue",
  invalid_fuel: "invalid_fuel",
  invalid_day: "invalid_day",
  shift_not_found: "not_found",
  not_authenticated: "not_authenticated",
};

function serverReason(message: string) {
  const key = Object.keys(SERVER_REASONS).find((k) => message.includes(k));
  return key ? SERVER_REASONS[key] : "error";
}

export async function closeShift(client: ClosureClient, input: CloseShiftInput): Promise<CloseShiftOutcome> {
  const invalid = validateClosure(input);
  if (invalid) return { status: "failed", step: "validation", reason: invalid };

  let result: RpcResult;
  try {
    result = await client.rpc("close_shift", {
      p_shift_id: input.shift.id,
      p_end_mileage: input.endMileage,
      p_revenue: input.revenue,
      p_fuel: input.fuel,
      p_notes: input.notes,
      p_day: input.day,
    });
  } catch (e) {
    return { status: "failed", step: "network", message: e instanceof Error ? e.message : String(e) };
  }

  if (result.error) {
    // PostgREST reports an unreachable server as an error without code.
    if (!result.error.code && /fetch|network/i.test(result.error.message)) {
      return { status: "failed", step: "network", message: result.error.message };
    }
    return { status: "failed", step: "server", reason: serverReason(result.error.message), message: result.error.message };
  }

  const data = (result.data ?? {}) as { status?: string; income_id?: string; expense_id?: string | null; vehicle_updated?: boolean };
  if (data.status === "already_closed") return { status: "already_closed" };
  if (data.status === "closed" && typeof data.income_id === "string") {
    return { status: "closed", incomeId: data.income_id, expenseId: data.expense_id ?? null, vehicleUpdated: data.vehicle_updated === true };
  }
  return { status: "failed", step: "server", reason: "error", message: "Unexpected response from close_shift" };
}
