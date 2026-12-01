export const PLAN_PRICES: Record<string, number> = {
  essentiel: 10000,
  pro: 20000,
  flotte: 50000,
};

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

export function addMonthsClampedUtc(baseDate: Date, months: number): Date {
  const safeMonths = Number.isFinite(months) ? Math.trunc(months) : 0;
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth();
  const day = baseDate.getUTCDate();

  const totalMonths = month + safeMonths;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      baseDate.getUTCHours(),
      baseDate.getUTCMinutes(),
      baseDate.getUTCSeconds(),
      baseDate.getUTCMilliseconds()
    )
  );
}

export interface ExistingSubscriptionLike {
  plan?: string | null;
  status?: string | null;
  current_period_end?: string | null;
}

export function computeSubscriptionPeriodEnd(
  existingSub: ExistingSubscriptionLike | null | undefined,
  months: number,
  now: Date = new Date()
): Date {
  let base = now;
  if (
    existingSub &&
    existingSub.status === "active" &&
    existingSub.plan !== "free" &&
    existingSub.current_period_end
  ) {
    const existingEnd = new Date(existingSub.current_period_end);
    if (Number.isFinite(existingEnd.getTime()) && existingEnd.getTime() > now.getTime()) {
      base = existingEnd;
    }
  }
  return addMonthsClampedUtc(base, months);
}

export interface CinetPayCheckDataLike {
  status?: unknown;
  amount?: unknown;
  currency?: unknown;
}

export function verifyCinetPayAcceptance(
  data: CinetPayCheckDataLike | null | undefined,
  expectedAmount: number,
  expectedCurrency = "XOF"
): boolean {
  if (!data) return false;
  const status = String(data.status ?? "").trim().toUpperCase();
  const paidAmount = Number(data.amount);
  const paidCurrency = String(data.currency ?? "").trim().toUpperCase();
  const normalizedExpectedCurrency = String(expectedCurrency || "XOF").trim().toUpperCase();

  return (
    status === "ACCEPTED" &&
    Number.isFinite(paidAmount) &&
    paidAmount >= expectedAmount &&
    paidCurrency === "XOF" &&
    paidCurrency === normalizedExpectedCurrency
  );
}
