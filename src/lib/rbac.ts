export type AppRole =
  | "admin"
  | "company"
  | "owner"
  | "manager"
  | "supervisor"
  | "accountant"
  | "driver";

export type CompanyMemberRole = Exclude<AppRole, "admin">;

export type PermissionKey =
  | "admin.global"
  | "plans.configure"
  | "company.manage"
  | "company.members"
  | "company.billing"
  | "fleet.view"
  | "fleet.manage"
  | "drivers.view"
  | "drivers.manage"
  | "finance.view"
  | "finance.manage"
  | "profitability.view"
  | "maintenance.manage"
  | "inspections.manage"
  | "gps.view"
  | "gps.manage"
  | "shifts.view"
  | "shifts.manage"
  | "invoices.manage"
  | "documents.manage"
  | "reports.export";

export interface RoleDefinition {
  role: AppRole;
  level: number;
  labelKey: string;
  descKey: string;
  badgeTone: "default" | "secondary" | "outline" | "destructive";
  permissions: readonly PermissionKey[];
}

export const ALL_APP_ROLES: readonly AppRole[] = [
  "admin",
  "company",
  "owner",
  "manager",
  "supervisor",
  "accountant",
  "driver",
];

export const COMPANY_MEMBER_ROLES: readonly CompanyMemberRole[] = [
  "company",
  "owner",
  "manager",
  "supervisor",
  "accountant",
  "driver",
];

const ALL_PERMISSIONS: readonly PermissionKey[] = [
  "admin.global",
  "plans.configure",
  "company.manage",
  "company.members",
  "company.billing",
  "fleet.view",
  "fleet.manage",
  "drivers.view",
  "drivers.manage",
  "finance.view",
  "finance.manage",
  "profitability.view",
  "maintenance.manage",
  "inspections.manage",
  "gps.view",
  "gps.manage",
  "shifts.view",
  "shifts.manage",
  "invoices.manage",
  "documents.manage",
  "reports.export",
];

export const ROLE_DEFINITIONS: Record<AppRole, RoleDefinition> = {
  admin: {
    role: "admin",
    level: 100,
    labelKey: "roles.admin",
    descKey: "roles.adminDesc",
    badgeTone: "destructive",
    permissions: ALL_PERMISSIONS,
  },
  company: {
    role: "company",
    level: 85,
    labelKey: "roles.company",
    descKey: "roles.companyDesc",
    badgeTone: "default",
    permissions: [
      "company.manage",
      "company.members",
      "company.billing",
      "fleet.view",
      "fleet.manage",
      "drivers.view",
      "drivers.manage",
      "finance.view",
      "finance.manage",
      "profitability.view",
      "maintenance.manage",
      "inspections.manage",
      "gps.view",
      "gps.manage",
      "shifts.view",
      "shifts.manage",
      "invoices.manage",
      "documents.manage",
      "reports.export",
    ],
  },
  owner: {
    role: "owner",
    level: 80,
    labelKey: "roles.owner",
    descKey: "roles.ownerDesc",
    badgeTone: "default",
    permissions: [
      "company.manage",
      "company.members",
      "company.billing",
      "fleet.view",
      "fleet.manage",
      "drivers.view",
      "drivers.manage",
      "finance.view",
      "finance.manage",
      "profitability.view",
      "maintenance.manage",
      "inspections.manage",
      "gps.view",
      "gps.manage",
      "shifts.view",
      "shifts.manage",
      "invoices.manage",
      "documents.manage",
      "reports.export",
    ],
  },
  manager: {
    role: "manager",
    level: 60,
    labelKey: "roles.manager",
    descKey: "roles.managerDesc",
    badgeTone: "secondary",
    permissions: [
      "company.members",
      "fleet.view",
      "fleet.manage",
      "drivers.view",
      "drivers.manage",
      "finance.view",
      "finance.manage",
      "profitability.view",
      "maintenance.manage",
      "inspections.manage",
      "gps.view",
      "gps.manage",
      "shifts.view",
      "shifts.manage",
      "invoices.manage",
      "documents.manage",
      "reports.export",
    ],
  },
  supervisor: {
    role: "supervisor",
    level: 45,
    labelKey: "roles.supervisor",
    descKey: "roles.supervisorDesc",
    badgeTone: "secondary",
    permissions: [
      "fleet.view",
      "drivers.view",
      "maintenance.manage",
      "inspections.manage",
      "gps.view",
      "gps.manage",
      "shifts.view",
      "shifts.manage",
      "documents.manage",
    ],
  },
  accountant: {
    role: "accountant",
    level: 40,
    labelKey: "roles.accountant",
    descKey: "roles.accountantDesc",
    badgeTone: "outline",
    permissions: [
      "fleet.view",
      "drivers.view",
      "finance.view",
      "finance.manage",
      "profitability.view",
      "invoices.manage",
      "documents.manage",
      "reports.export",
    ],
  },
  driver: {
    role: "driver",
    level: 20,
    labelKey: "roles.driver",
    descKey: "roles.driverDesc",
    badgeTone: "outline",
    permissions: [
      "fleet.view",
      "gps.view",
      "inspections.manage",
      "shifts.view",
      "shifts.manage",
      "documents.manage",
    ],
  },
};

export function normalizeAppRole(value: unknown, fallback: AppRole = "driver"): AppRole {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().toLowerCase();
  if ((ALL_APP_ROLES as readonly string[]).includes(trimmed)) {
    return trimmed as AppRole;
  }
  return fallback;
}

export function hasPermission(role: AppRole | null | undefined, permission: PermissionKey): boolean {
  if (!role) return false;
  return ROLE_DEFINITIONS[role]?.permissions.includes(permission) ?? false;
}

export function isRoleAtLeast(role: AppRole | null | undefined, minimum: AppRole): boolean {
  if (!role) return false;
  return ROLE_DEFINITIONS[role].level >= ROLE_DEFINITIONS[minimum].level;
}

export function canManageRole(actorRole: AppRole | null | undefined, targetRole: AppRole): boolean {
  if (!actorRole) return false;
  if (actorRole === "admin") return true;
  if (targetRole === "admin") return false;
  if (actorRole === "company" || actorRole === "owner") return true;
  if (actorRole === "manager") {
    return ROLE_DEFINITIONS[targetRole].level < ROLE_DEFINITIONS.manager.level;
  }
  return false;
}

export function canAccessPath(role: AppRole | null | undefined, path: string, isPersonalSolo = false): boolean {
  if (path === "/admin") {
    return role === "admin";
  }
  if (path === "/profitability") {
    return hasPermission(role, "profitability.view") || isPersonalSolo;
  }
  if (path === "/companies" || path === "/plans" || path === "/settings") {
    return Boolean(role);
  }
  if (isPersonalSolo) {
    return true;
  }
  if (path === "/invoices") {
    return hasPermission(role, "invoices.manage");
  }
  if (path === "/incomes" || path === "/expenses") {
    return hasPermission(role, "finance.view");
  }
  if (path === "/drivers") {
    return hasPermission(role, "drivers.view");
  }
  if (path === "/maintenance") {
    return hasPermission(role, "maintenance.manage");
  }
  if (path === "/vehicle") {
    return hasPermission(role, "fleet.view");
  }
  return true;
}
