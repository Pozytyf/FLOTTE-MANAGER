export interface PlanFeatures {
  gps_tracking: boolean;
  profitability_reports: boolean;
  pdf_exports: boolean;
  email_alerts: boolean;
  whatsapp_alerts: boolean;
  multi_company: boolean;
  invoices: boolean;
  inspections: boolean;
  priority_support: boolean;
}

export type PlanFeatureKey = keyof PlanFeatures;

export interface ConfigurablePlan {
  code: string;
  name: string;
  description: string;
  monthly_price: number;
  annual_discount_percent: number;
  currency: string;
  max_vehicles: number | null;
  max_drivers: number | null;
  max_companies: number | null;
  max_users: number | null;
  features: PlanFeatures;
  badge_label: string | null;
  is_active: boolean;
  sort_order: number;
}

export const DEFAULT_PLAN_FEATURES: PlanFeatures = {
  gps_tracking: false,
  profitability_reports: true,
  pdf_exports: true,
  email_alerts: true,
  whatsapp_alerts: false,
  multi_company: false,
  invoices: true,
  inspections: true,
  priority_support: false,
};

export const PLAN_FEATURE_KEYS: readonly PlanFeatureKey[] = [
  "gps_tracking",
  "profitability_reports",
  "pdf_exports",
  "email_alerts",
  "whatsapp_alerts",
  "multi_company",
  "invoices",
  "inspections",
  "priority_support",
];

export const DEFAULT_SUBSCRIPTION_PLANS: ConfigurablePlan[] = [
  {
    code: "free",
    name: "Découverte",
    description: "Idéal pour démarrer avec 1 véhicule",
    monthly_price: 0,
    annual_discount_percent: 0,
    currency: "XOF",
    max_vehicles: 1,
    max_drivers: 2,
    max_companies: 1,
    max_users: 2,
    features: {
      gps_tracking: false,
      profitability_reports: false,
      pdf_exports: true,
      email_alerts: false,
      whatsapp_alerts: false,
      multi_company: false,
      invoices: true,
      inspections: true,
      priority_support: false,
    },
    badge_label: null,
    is_active: true,
    sort_order: 1,
  },
  {
    code: "essentiel",
    name: "Essentiel",
    description: "Pour conducteur indépendant ou petit propriétaire",
    monthly_price: 10000,
    annual_discount_percent: 15,
    currency: "XOF",
    max_vehicles: 2,
    max_drivers: 4,
    max_companies: 1,
    max_users: 5,
    features: {
      gps_tracking: true,
      profitability_reports: true,
      pdf_exports: true,
      email_alerts: true,
      whatsapp_alerts: false,
      multi_company: false,
      invoices: true,
      inspections: true,
      priority_support: false,
    },
    badge_label: null,
    is_active: true,
    sort_order: 2,
  },
  {
    code: "pro",
    name: "Pro",
    description: "Pour gestionnaire et multi-véhicules avec suivi GPS",
    monthly_price: 20000,
    annual_discount_percent: 20,
    currency: "XOF",
    max_vehicles: 5,
    max_drivers: 12,
    max_companies: 3,
    max_users: 15,
    features: {
      gps_tracking: true,
      profitability_reports: true,
      pdf_exports: true,
      email_alerts: true,
      whatsapp_alerts: true,
      multi_company: true,
      invoices: true,
      inspections: true,
      priority_support: false,
    },
    badge_label: "Populaire",
    is_active: true,
    sort_order: 3,
  },
  {
    code: "flotte",
    name: "Flotte & Multisociété",
    description: "Gestion illimitée multi-sociétés, équipes et télémétrie complète",
    monthly_price: 50000,
    annual_discount_percent: 25,
    currency: "XOF",
    max_vehicles: null,
    max_drivers: null,
    max_companies: null,
    max_users: null,
    features: {
      gps_tracking: true,
      profitability_reports: true,
      pdf_exports: true,
      email_alerts: true,
      whatsapp_alerts: true,
      multi_company: true,
      invoices: true,
      inspections: true,
      priority_support: true,
    },
    badge_label: "Entreprise",
    is_active: true,
    sort_order: 4,
  },
];

export function sanitizePlanCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

export function normalizePlanFeatures(raw: unknown): PlanFeatures {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PLAN_FEATURES };
  const record = raw as Record<string, unknown>;
  return {
    gps_tracking: Boolean(record.gps_tracking),
    profitability_reports: Boolean(record.profitability_reports),
    pdf_exports: Boolean(record.pdf_exports),
    email_alerts: Boolean(record.email_alerts),
    whatsapp_alerts: Boolean(record.whatsapp_alerts),
    multi_company: Boolean(record.multi_company),
    invoices: Boolean(record.invoices),
    inspections: Boolean(record.inspections),
    priority_support: Boolean(record.priority_support),
  };
}

function parseNullableLimit(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

export function normalizePlanRecord(raw: Partial<ConfigurablePlan> & { code: string }): ConfigurablePlan {
  const code = sanitizePlanCode(raw.code) || "custom";
  const monthly = Math.max(0, Math.round(Number(raw.monthly_price ?? 0) || 0));
  const discount = Math.max(0, Math.min(90, Math.round(Number(raw.annual_discount_percent ?? 0) || 0)));

  return {
    code,
    name: (raw.name ?? code).trim() || code,
    description: (raw.description ?? "").trim(),
    monthly_price: monthly,
    annual_discount_percent: discount,
    currency: (raw.currency ?? "XOF").trim().toUpperCase() || "XOF",
    max_vehicles: parseNullableLimit(raw.max_vehicles),
    max_drivers: parseNullableLimit(raw.max_drivers),
    max_companies: parseNullableLimit(raw.max_companies),
    max_users: parseNullableLimit(raw.max_users),
    features: normalizePlanFeatures(raw.features),
    badge_label: raw.badge_label ? String(raw.badge_label).trim() : null,
    is_active: raw.is_active !== false,
    sort_order: Number.isFinite(Number(raw.sort_order)) ? Number(raw.sort_order) : 99,
  };
}

export function calculatePlanPrice(plan: Pick<ConfigurablePlan, "monthly_price" | "annual_discount_percent">, months: 1 | 3 | 12): number {
  const base = Math.max(0, plan.monthly_price) * months;
  if (months === 12 && plan.annual_discount_percent > 0) {
    return Math.round(base * (1 - Math.min(90, plan.annual_discount_percent) / 100));
  }
  return Math.round(base);
}

export function isQuotaExceeded(limit: number | null | undefined, currentCount: number): boolean {
  if (limit === null || limit === undefined) return false;
  return currentCount >= limit;
}

export function computeUsagePercent(limit: number | null | undefined, currentCount: number): number {
  if (limit === null || limit === undefined || limit <= 0) return 0;
  return Math.min(100, Math.round((currentCount / limit) * 100));
}

export interface SubscriptionRowLike {
  plan?: string | null;
  status?: string | null;
  current_period_end?: string | null;
}

export function resolveEffectiveSubscriptionPlan(
  sub: SubscriptionRowLike | null | undefined,
  now: Date = new Date()
): string {
  if (!sub || sub.status !== "active") return "free";
  const plan = (sub.plan ?? "").trim() || "free";
  if (plan === "free") return "free";
  if (!sub.current_period_end) return "free";
  const periodEndMs = new Date(sub.current_period_end).getTime();
  if (!Number.isFinite(periodEndMs) || periodEndMs <= now.getTime()) {
    return "free";
  }
  return plan;
}

export function selectCurrentPlan(
  plans: readonly ConfigurablePlan[],
  subscriptionPlanCode: string | null | undefined
): ConfigurablePlan {
  const code = (subscriptionPlanCode ?? "").trim() || "free";
  return (
    plans.find((p) => p.code === code) ??
    plans.find((p) => p.code === "free") ??
    plans[0] ??
    DEFAULT_SUBSCRIPTION_PLANS[0]
  );
}
