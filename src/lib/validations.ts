import { z } from "zod";
import i18n from "./i18n";

// Auth validations
export const signInSchema = z.object({
  email: z.string().trim().email("validation.invalidEmail").max(255, "validation.emailTooLong"),
  password: z.string().min(8, "validation.min8Chars").max(128, "validation.max128Chars"),
});

export const signUpSchema = z.object({
  email: z.string().trim().email("validation.invalidEmail").max(255, "validation.emailTooLong"),
  password: z.string()
    .min(8, "validation.min8Chars")
    .max(128, "validation.max128Chars")
    .regex(/[A-Z]/, "validation.requireUppercase")
    .regex(/[0-9]/, "validation.requireDigit"),
  firstName: z.string().trim().max(100, "validation.max100Chars").optional(),
  lastName: z.string().trim().max(100, "validation.max100Chars").optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("validation.invalidEmail").max(255, "validation.emailTooLong"),
});

export const resetPasswordSchema = z
  .object({
    password: z.string()
      .min(8, "validation.min8Chars")
      .max(128, "validation.max128Chars")
      .regex(/[A-Z]/, "validation.requireUppercase")
      .regex(/[0-9]/, "validation.requireDigit"),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "validation.passwordMismatch",
    path: ["confirmPassword"],
  });

// Income validation
export const incomeSchema = z.object({
  date: z.string().min(1, "validation.dateRequired"),
  amount: z.string().min(1, "validation.amountRequired").refine(
    (val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0,
    "validation.invalidAmount"
  ),
  payment_method: z.string().min(1, "validation.paymentMethodRequired"),
  notes: z.string().max(500, "validation.max500Chars").optional(),
});

// Expense validation
export const expenseSchema = z.object({
  date: z.string().min(1, "validation.dateRequired"),
  category: z.string().min(1, "validation.categoryRequired"),
  amount: z.string().min(1, "validation.amountRequired").refine(
    (val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0,
    "validation.invalidAmount"
  ),
  description: z.string().max(500, "validation.max500Chars").optional(),
});

// Maintenance validation
export const maintenanceSchema = z.object({
  type: z.string().trim().min(1, "validation.typeRequired").max(200, "validation.max200Chars"),
  cost: z.string().min(1, "validation.costRequired").refine(
    (val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0,
    "validation.invalidCost"
  ),
  date: z.string().min(1, "validation.dateRequired"),
  status: z.enum(["pending", "scheduled", "completed"]),
  notes: z.string().max(1000, "validation.max1000Chars").optional(),
  vehicle_id: z.string().optional(),
  last_oil_change_km: z.string().optional(),
  oil_change_interval: z.string().optional(),
});

// Vehicle validation
export const vehicleSchema = z.object({
  model: z.string().trim().min(1, "validation.modelRequired").max(100, "validation.max100Chars"),
  plate_number: z.string().trim().min(1, "validation.plateRequired").max(20, "validation.max20Chars"),
  mileage: z.string().min(1, "validation.mileageRequired").refine(
    (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0,
    "validation.invalidMileage"
  ),
  next_oil_change: z.string().optional(),
  insurance_expiry: z.string().optional(),
  technical_inspection_expiry: z.string().optional(),
  assigned_driver_id: z.string().optional(),
  purchase_price: z.string().optional(),
  monthly_insurance_cost: z.string().optional(),
  monthly_lease_cost: z.string().optional(),
});

// Driver validation
export const driverSchema = z.object({
  first_name: z.string().trim().min(1, "validation.firstNameRequired").max(100, "validation.max100Chars"),
  last_name: z.string().trim().min(1, "validation.lastNameRequired").max(100, "validation.max100Chars"),
  phone: z.string().max(20, "validation.max20Chars").optional(),
  email: z.string().email("validation.invalidEmail").max(255, "validation.max255Chars").optional().or(z.literal("")),
  license_number: z.string().max(50, "validation.max50Chars").optional(),
  license_expiry: z.string().optional(),
  assigned_vehicle_id: z.string().optional(),
});

// Helper to get validation errors
export const getValidationErrors = (result: z.ZodSafeParseResult<unknown>): string[] => {
  if (result.success) return [];
  return result.error.issues.map((e) => i18n.t(e.message, { defaultValue: e.message }));
};

// Logger that only logs in development
export const devLog = {
  error: (...args: unknown[]) => {
    if (import.meta.env.DEV) {
      console.error(...args);
    }
  },
  log: (...args: unknown[]) => {
    if (import.meta.env.DEV) {
      console.log(...args);
    }
  },
};
