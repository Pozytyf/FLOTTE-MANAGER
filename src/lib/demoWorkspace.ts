import type { CompanyMemberRecord, CompanyRecord } from "@/contexts/WorkspaceContext";
import type { CompanyMemberRole } from "@/lib/rbac";

const DEMO_COMPANY_ID = "00000000-0000-4000-8000-00000000d301";
const DEMO_SOCIETE_USER_ID = "adf5b31a-c99d-4b4f-bb0c-42219a29a4dd";

const DEMO_COMPANY_ROLE_BY_EMAIL: Readonly<Record<string, CompanyMemberRole>> = {
  "societe.demo@vtcmanager.demo": "company",
  "proprietaire.demo@vtcmanager.demo": "owner",
  "manager.demo@vtcmanager.demo": "manager",
  "superviseur.demo@vtcmanager.demo": "supervisor",
  "comptable.demo@vtcmanager.demo": "accountant",
  "conducteur.demo@vtcmanager.demo": "driver",
};

const DEMO_ROSTER: ReadonlyArray<{ email: string; role: CompanyMemberRole }> = [
  { email: "societe.demo@vtcmanager.demo", role: "company" },
  { email: "proprietaire.demo@vtcmanager.demo", role: "owner" },
  { email: "manager.demo@vtcmanager.demo", role: "manager" },
  { email: "superviseur.demo@vtcmanager.demo", role: "supervisor" },
  { email: "comptable.demo@vtcmanager.demo", role: "accountant" },
  { email: "conducteur.demo@vtcmanager.demo", role: "driver" },
];

export interface DemoWorkspaceSeed {
  company: CompanyRecord;
  members: CompanyMemberRecord[];
  role: CompanyMemberRole;
}

/**
 * Provides a non-privileged local company workspace preset ONLY for the
 * company-scoped demo emails when remote multi-company tables are not yet
 * provisioned. Never grants platform-level admin privileges on the client.
 */
export function buildDemoCompanySeed(
  userId: string,
  email: string | null | undefined
): DemoWorkspaceSeed | null {
  if (!userId || !email) return null;
  const normalized = email.trim().toLowerCase();
  const role = DEMO_COMPANY_ROLE_BY_EMAIL[normalized];
  if (!role) return null;

  const now = new Date().toISOString();
  const company: CompanyRecord = {
    id: DEMO_COMPANY_ID,
    name: "VTC Express Démo",
    legal_name: "VTC Express Démo SARL",
    rccm: "CI-ABJ-2026-B-0042",
    ncc: "DEMO202601",
    email: "societe.demo@vtcmanager.demo",
    phone: "+225 07 00 00 11",
    address: "Plateau, Abidjan",
    owner_user_id: DEMO_SOCIETE_USER_ID,
    status: "active",
    plan_code: "flotte",
    plan_expires_at: null,
    created_at: now,
    updated_at: now,
  };

  const members: CompanyMemberRecord[] = DEMO_ROSTER.map((entry, idx) => ({
    id: `00000000-0000-4000-8000-00000000d40${idx + 1}`,
    company_id: DEMO_COMPANY_ID,
    user_id: entry.email === normalized ? userId : `00000000-0000-4000-8000-00000000d50${idx + 1}`,
    role: entry.role,
    status: "active",
    invited_email: entry.email,
    created_at: now,
    updated_at: now,
  }));

  return { company, members, role };
}
