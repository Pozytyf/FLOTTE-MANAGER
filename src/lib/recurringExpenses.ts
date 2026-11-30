import { z } from "zod";

export const RECURRING_FREQUENCIES = ["weekly", "monthly", "quarterly", "yearly"] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];

export interface RecurringExpenseRule {
  amount: number;
  frequency: RecurringFrequency | string;
  active: boolean;
  end_date: string | null;
}

/** How many times per month a charge of this frequency occurs on average. */
const MONTHLY_FACTOR: Record<RecurringFrequency, number> = {
  weekly: 52 / 12,
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
};

export function monthlyEquivalent(amount: number, frequency: string): number {
  const factor = MONTHLY_FACTOR[frequency as RecurringFrequency];
  if (factor === undefined || !Number.isFinite(amount)) return 0;
  return amount * factor;
}

/** A rule counts in the forecast when it is active and not finished on `today` (yyyy-MM-dd). */
export function isRuleRunning(rule: RecurringExpenseRule, today: string): boolean {
  return rule.active && (!rule.end_date || rule.end_date >= today);
}

/** Planned monthly cost of the running rules, rounded to the whole FCFA. */
export function projectedMonthlyCost(rules: RecurringExpenseRule[], today: string): number {
  const total = rules
    .filter((r) => isRuleRunning(r, today))
    .reduce((sum, r) => sum + monthlyEquivalent(Number(r.amount), r.frequency), 0);
  return Math.round(total);
}

export const recurringExpenseSchema = z
  .object({
    category: z.string().trim().min(1, "Catégorie requise"),
    amount: z.coerce.number().finite().positive("Le montant doit être supérieur à 0").max(1_000_000_000),
    frequency: z.enum(RECURRING_FREQUENCIES),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date de début requise"),
    end_date: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
    description: z.string().max(500),
    vehicle_id: z.string(),
  })
  .refine((v) => !v.end_date || v.end_date >= v.start_date, {
    message: "La date de fin doit être après la date de début",
    path: ["end_date"],
  });

export type RecurringExpenseForm = z.input<typeof recurringExpenseSchema>;
