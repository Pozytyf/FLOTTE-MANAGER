import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import {
  hasPermission,
  normalizeAppRole,
  type AppRole,
  type CompanyMemberRole,
  type PermissionKey,
} from "@/lib/rbac";
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  normalizePlanRecord,
  resolveEffectiveSubscriptionPlan,
  selectCurrentPlan,
  type ConfigurablePlan,
} from "@/lib/subscriptionPlans";
import { buildDemoCompanySeed } from "@/lib/demoWorkspace";

export interface CompanyRecord {
  id: string;
  name: string;
  legal_name: string | null;
  rccm: string | null;
  ncc: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  owner_user_id: string | null;
  status: "active" | "suspended";
  plan_code: string;
  plan_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompanyMemberRecord {
  id: string;
  company_id: string;
  user_id: string;
  role: CompanyMemberRole;
  status: "active" | "invited" | "suspended";
  invited_email: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompanyInvitationRecord {
  id: string;
  company_id: string;
  email: string;
  role: CompanyMemberRole;
  invited_by: string | null;
  expires_at: string;
  status: "pending" | "accepted" | "revoked" | "expired";
  accepted_at: string | null;
  accepted_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlatformSettings {
  maintenance_mode: boolean;
  maintenance_message: string;
  allow_registration: boolean;
  default_currency: string;
  gps_telemetry_enabled: boolean;
  default_trial_days: number;
  support_email: string;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  maintenance_mode: false,
  maintenance_message: "",
  allow_registration: true,
  default_currency: "XOF",
  gps_telemetry_enabled: true,
  default_trial_days: 14,
  support_email: "support@vtcmanager.app",
};

interface WorkspaceContextValue {
  loading: boolean;
  platformRole: AppRole | null;
  companyRole: CompanyMemberRole | null;
  effectiveRole: AppRole | null;
  isGlobalAdmin: boolean;
  isPersonalSolo: boolean;
  backendSynced: boolean;
  companies: CompanyRecord[];
  activeCompanyId: string | null;
  activeCompany: CompanyRecord | null;
  members: CompanyMemberRecord[];
  activeCompanyMembers: CompanyMemberRecord[];
  invitations: CompanyInvitationRecord[];
  activeCompanyInvitations: CompanyInvitationRecord[];
  plans: ConfigurablePlan[];
  activePlans: ConfigurablePlan[];
  currentPlan: ConfigurablePlan;
  userSubscriptionPlan: string;
  platformSettings: PlatformSettings;
  switchCompany: (companyId: string | null) => void;
  can: (permission: PermissionKey) => boolean;
  createCompany: (input: {
    name: string;
    legal_name?: string;
    rccm?: string;
    ncc?: string;
    email?: string;
    phone?: string;
    address?: string;
    plan_code?: string;
  }) => Promise<CompanyRecord>;
  updateCompany: (
    companyId: string,
    patch: Partial<Omit<CompanyRecord, "id" | "created_at" | "updated_at">>
  ) => Promise<void>;
  deleteCompany: (companyId: string) => Promise<void>;
  assignCompanyPlan: (
    companyId: string,
    planCode: string,
    expiresAt: string | null
  ) => Promise<void>;
  addOrUpdateMember: (
    companyId: string,
    member: {
      id?: string;
      user_id?: string;
      invited_email: string;
      role: CompanyMemberRole;
      status?: "active" | "invited" | "suspended";
    }
  ) => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
  createInvitation: (
    companyId: string,
    input: { email: string; role: CompanyMemberRole }
  ) => Promise<{ invitation: CompanyInvitationRecord; inviteUrl: string }>;
  revokeInvitation: (invitationId: string) => Promise<void>;
  upsertPlan: (plan: ConfigurablePlan) => Promise<void>;
  deletePlan: (code: string) => Promise<void>;
  updatePlatformSettings: (next: PlatformSettings) => Promise<void>;
  refreshWorkspace: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

const ACTIVE_COMPANY_KEY = "vtc_active_company_id";
const LOCAL_COMPANIES_KEY = "vtc_multisociete_companies";
const LOCAL_MEMBERS_KEY = "vtc_multisociete_members";
const LOCAL_PLANS_KEY = "vtc_configurable_plans";
const LOCAL_PLATFORM_SETTINGS_KEY = "vtc_platform_settings";

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write errors
  }
}

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /relation .* does not exist|could not find the table/i.test(error.message ?? "")
  );
}

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function generateInviteToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hashInviteTokenSha256(token: string): Promise<string> {
  const encoded = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeInvitationStatus(
  status: string,
  expiresAt: string
): "pending" | "accepted" | "revoked" | "expired" {
  if (status === "accepted" || status === "revoked" || status === "expired") {
    return status;
  }
  if (new Date(expiresAt).getTime() <= Date.now()) {
    return "expired";
  }
  return "pending";
}

export const WorkspaceProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [platformRole, setPlatformRole] = useState<AppRole | null>(null);
  const [backendSynced, setBackendSynced] = useState(true);
  const [companies, setCompanies] = useState<CompanyRecord[]>([]);
  const [members, setMembers] = useState<CompanyMemberRecord[]>([]);
  const [invitations, setInvitations] = useState<CompanyInvitationRecord[]>([]);
  const [plans, setPlans] = useState<ConfigurablePlan[]>(DEFAULT_SUBSCRIPTION_PLANS);
  const [userSubscriptionPlan, setUserSubscriptionPlan] = useState<string>("free");
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(
    DEFAULT_PLATFORM_SETTINGS
  );
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(() => {
    try {
      return typeof window !== "undefined"
        ? window.localStorage.getItem(ACTIVE_COMPANY_KEY)
        : null;
    } catch {
      return null;
    }
  });
  const claimedKeyRef = useRef<string | null>(null);

  const refreshWorkspace = useCallback(async () => {
    if (!user) {
      setPlatformRole(null);
      setCompanies([]);
      setMembers([]);
      setInvitations([]);
      setUserSubscriptionPlan("free");
      claimedKeyRef.current = null;
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [
        roleRes,
        effectivePlanRes,
        subRes,
        plansRes,
        companiesRes,
        membersRes,
        invitationsRes,
        configRes,
      ] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", user.id).maybeSingle(),
        supabase.rpc("effective_plan", { _user_id: user.id }),
        supabase
          .from("subscriptions")
          .select("plan, status, current_period_end")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("subscription_plans")
          .select("*")
          .order("sort_order", { ascending: true }),
        supabase.from("companies").select("*").order("created_at", { ascending: true }),
        supabase.from("company_members").select("*").order("created_at", { ascending: true }),
        supabase
          .from("company_invitations")
          .select(
            "id, company_id, email, role, invited_by, expires_at, status, accepted_at, accepted_by, created_at, updated_at"
          )
          .order("created_at", { ascending: false }),
        supabase
          .from("app_runtime_config")
          .select("key, value")
          .like("key", "platform_%"),
      ]);

      const resolvedRole = normalizeAppRole(roleRes.data?.role, "driver");
      setPlatformRole(resolvedRole);

      if (
        !effectivePlanRes.error &&
        typeof effectivePlanRes.data === "string" &&
        effectivePlanRes.data.trim()
      ) {
        setUserSubscriptionPlan(effectivePlanRes.data.trim());
      } else {
        setUserSubscriptionPlan(resolveEffectiveSubscriptionPlan(subRes.data));
      }

      const missingSchema =
        isMissingRelationError(plansRes.error) ||
        isMissingRelationError(companiesRes.error) ||
        isMissingRelationError(membersRes.error);

      setBackendSynced(!missingSchema);

      if (!plansRes.error && plansRes.data && plansRes.data.length > 0) {
        const normalized = plansRes.data.map((row) =>
          normalizePlanRecord({
            code: row.code,
            name: row.name,
            description: row.description ?? "",
            monthly_price: row.monthly_price,
            annual_discount_percent: row.annual_discount_percent,
            currency: row.currency,
            max_vehicles: row.max_vehicles,
            max_drivers: row.max_drivers,
            max_companies: row.max_companies,
            max_users: row.max_users,
            features: row.features as unknown as ConfigurablePlan["features"],
            badge_label: row.badge_label,
            is_active: row.is_active,
            sort_order: row.sort_order,
          })
        );
        setPlans(normalized);
        safeWriteJson(LOCAL_PLANS_KEY, normalized);
      } else {
        const cachedPlans = safeReadJson<ConfigurablePlan[]>(
          LOCAL_PLANS_KEY,
          DEFAULT_SUBSCRIPTION_PLANS
        );
        setPlans(
          cachedPlans.length > 0
            ? cachedPlans.map((p) => normalizePlanRecord(p))
            : DEFAULT_SUBSCRIPTION_PLANS
        );
      }

      const demoSeed = missingSchema ? buildDemoCompanySeed(user.id, user.email) : null;

      if (!companiesRes.error && companiesRes.data) {
        const remoteCompanies = companiesRes.data.map((c) => ({
          ...c,
          status: c.status === "suspended" ? ("suspended" as const) : ("active" as const),
        }));
        setCompanies(remoteCompanies);
        safeWriteJson(`${LOCAL_COMPANIES_KEY}_${user.id}`, remoteCompanies);
      } else {
        const localCompanies = safeReadJson<CompanyRecord[]>(
          `${LOCAL_COMPANIES_KEY}_${user.id}`,
          []
        );
        if (localCompanies.length === 0 && demoSeed) {
          const seededCompanies = [demoSeed.company];
          setCompanies(seededCompanies);
          safeWriteJson(`${LOCAL_COMPANIES_KEY}_${user.id}`, seededCompanies);
        } else {
          setCompanies(localCompanies);
        }
      }

      if (!membersRes.error && membersRes.data) {
        const remoteMembers = membersRes.data.map((m) => ({
          ...m,
          role: normalizeAppRole(m.role, "driver") as CompanyMemberRole,
          status:
            m.status === "invited" || m.status === "suspended"
              ? (m.status as "invited" | "suspended")
              : ("active" as const),
        }));
        setMembers(remoteMembers);
        safeWriteJson(`${LOCAL_MEMBERS_KEY}_${user.id}`, remoteMembers);
      } else {
        const localMembers = safeReadJson<CompanyMemberRecord[]>(
          `${LOCAL_MEMBERS_KEY}_${user.id}`,
          []
        );
        if (localMembers.length === 0 && demoSeed) {
          setMembers(demoSeed.members);
          safeWriteJson(`${LOCAL_MEMBERS_KEY}_${user.id}`, demoSeed.members);
        } else {
          setMembers(localMembers);
        }
      }

      if (!invitationsRes.error && invitationsRes.data) {
        setInvitations(
          invitationsRes.data.map((inv) => ({
            ...inv,
            role: normalizeAppRole(inv.role, "driver") as CompanyMemberRole,
            status: normalizeInvitationStatus(inv.status, inv.expires_at),
          }))
        );
      } else {
        setInvitations([]);
      }

      if (!configRes.error && configRes.data && configRes.data.length > 0) {
        const map = new Map(configRes.data.map((r) => [r.key, r.value]));
        const nextSettings: PlatformSettings = {
          maintenance_mode: map.get("platform_maintenance_mode") === "true",
          maintenance_message: map.get("platform_maintenance_message") ?? "",
          allow_registration: map.get("platform_allow_registration") !== "false",
          default_currency: map.get("platform_default_currency") || "XOF",
          gps_telemetry_enabled: map.get("platform_gps_telemetry_enabled") !== "false",
          default_trial_days: Number(map.get("platform_default_trial_days") || 14),
          support_email: map.get("platform_support_email") || "support@vtcmanager.app",
        };
        setPlatformSettings(nextSettings);
        safeWriteJson(LOCAL_PLATFORM_SETTINGS_KEY, nextSettings);
      } else {
        setPlatformSettings(
          safeReadJson<PlatformSettings>(LOCAL_PLATFORM_SETTINGS_KEY, DEFAULT_PLATFORM_SETTINGS)
        );
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  // Automatically validate pending company invitations (or ?invite= token) on sign-in
  useEffect(() => {
    if (!user || !backendSynced) return;
    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const inviteToken = params?.get("invite")?.trim() ?? "";
    const claimKey = `${user.id}:${inviteToken}`;
    if (claimedKeyRef.current === claimKey) return;
    claimedKeyRef.current = claimKey;

    const acceptInvites = async () => {
      try {
        const { data, error } = await supabase.functions.invoke("accept-company-invitation", {
          body: inviteToken ? { token: inviteToken } : {},
        });
        if (!error && data && Array.isArray(data.accepted) && data.accepted.length > 0) {
          if (inviteToken && typeof window !== "undefined" && params) {
            params.delete("invite");
            const nextSearch = params.toString();
            const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
            window.history.replaceState({}, "", cleanUrl);
          }
          await refreshWorkspace();
        }
      } catch {
        // Silently ignore background auto-claim failures if Edge Function is not deployed yet
      }
    };

    void acceptInvites();
  }, [user, backendSynced, refreshWorkspace]);

  // Keep activeCompanyId aligned when companies list loads
  useEffect(() => {
    if (companies.length === 0) {
      if (activeCompanyId !== null) setActiveCompanyId(null);
      return;
    }
    if (activeCompanyId && companies.some((c) => c.id === activeCompanyId)) {
      return;
    }
    const firstId = companies[0].id;
    setActiveCompanyId(firstId);
    try {
      window.localStorage.setItem(ACTIVE_COMPANY_KEY, firstId);
    } catch {
      // Ignore storage error
    }
  }, [companies, activeCompanyId]);

  const switchCompany = useCallback((companyId: string | null) => {
    setActiveCompanyId(companyId);
    try {
      if (companyId) {
        window.localStorage.setItem(ACTIVE_COMPANY_KEY, companyId);
      } else {
        window.localStorage.removeItem(ACTIVE_COMPANY_KEY);
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  const activeCompany = useMemo(
    () => companies.find((c) => c.id === activeCompanyId) ?? null,
    [companies, activeCompanyId]
  );

  const activeCompanyMembers = useMemo(
    () =>
      activeCompanyId
        ? members.filter((m) => m.company_id === activeCompanyId)
        : [],
    [members, activeCompanyId]
  );

  const activeCompanyInvitations = useMemo(
    () =>
      activeCompanyId
        ? invitations.filter((inv) => inv.company_id === activeCompanyId)
        : [],
    [invitations, activeCompanyId]
  );

  const companyRole = useMemo<CompanyMemberRole | null>(() => {
    if (!user || !activeCompany) return null;
    if (activeCompany.owner_user_id === user.id) return "company";
    const membership = members.find(
      (m) =>
        m.company_id === activeCompany.id &&
        m.user_id === user.id &&
        m.status === "active"
    );
    return membership ? membership.role : null;
  }, [user, activeCompany, members]);

  const isGlobalAdmin = platformRole === "admin";
  const isPersonalSolo = !isGlobalAdmin && companies.length === 0;

  const effectiveRole = useMemo<AppRole | null>(() => {
    if (!user) return null;
    if (platformRole === "admin") return "admin";
    if (companyRole) return companyRole;
    return platformRole ?? "driver";
  }, [user, platformRole, companyRole]);

  const can = useCallback(
    (permission: PermissionKey) => hasPermission(effectiveRole, permission),
    [effectiveRole]
  );

  const activePlans = useMemo(
    () =>
      plans
        .filter((p) => p.is_active)
        .sort((a, b) => a.sort_order - b.sort_order),
    [plans]
  );

  const currentPlan = useMemo(
    () => selectCurrentPlan(plans, userSubscriptionPlan),
    [plans, userSubscriptionPlan]
  );

  const createCompany: WorkspaceContextValue["createCompany"] = async (input) => {
    if (!user) throw new Error("Not authenticated");
    const now = new Date().toISOString();
    const newCompany: CompanyRecord = {
      id: createUuid(),
      name: input.name.trim(),
      legal_name: input.legal_name?.trim() || null,
      rccm: input.rccm?.trim() || null,
      ncc: input.ncc?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      owner_user_id: user.id,
      status: "active",
      plan_code: input.plan_code || userSubscriptionPlan || "free",
      plan_expires_at: null,
      created_at: now,
      updated_at: now,
    };

    const { data, error } = await supabase
      .from("companies")
      .insert({
        name: newCompany.name,
        legal_name: newCompany.legal_name,
        rccm: newCompany.rccm,
        ncc: newCompany.ncc,
        email: newCompany.email,
        phone: newCompany.phone,
        address: newCompany.address,
        owner_user_id: user.id,
        status: "active",
        plan_code: newCompany.plan_code,
      })
      .select("*")
      .single();

    if (error && !isMissingRelationError(error)) {
      throw error;
    }

    const savedCompany: CompanyRecord =
      !error && data
        ? {
            ...data,
            status: data.status === "suspended" ? "suspended" : "active",
          }
        : newCompany;

    // Auto-add creator as company role member
    const ownerMember: CompanyMemberRecord = {
      id: createUuid(),
      company_id: savedCompany.id,
      user_id: user.id,
      role: "company",
      status: "active",
      invited_email: user.email ?? null,
      created_at: now,
      updated_at: now,
    };

    if (!error && data) {
      const { error: memberError } = await supabase.from("company_members").upsert(
        {
          company_id: savedCompany.id,
          user_id: user.id,
          role: "company",
          status: "active",
          invited_email: user.email ?? null,
        },
        { onConflict: "company_id,user_id" }
      );
      if (memberError) throw memberError;
    }

    const nextCompanies = [...companies, savedCompany];
    const nextMembers = [...members, ownerMember];
    setCompanies(nextCompanies);
    setMembers(nextMembers);
    safeWriteJson(`${LOCAL_COMPANIES_KEY}_${user.id}`, nextCompanies);
    safeWriteJson(`${LOCAL_MEMBERS_KEY}_${user.id}`, nextMembers);
    switchCompany(savedCompany.id);
    return savedCompany;
  };

  const updateCompany: WorkspaceContextValue["updateCompany"] = async (companyId, patch) => {
    if (!user) throw new Error("Non authentifié");
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("companies")
      .update({ ...patch, updated_at: now })
      .eq("id", companyId)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error("Mise à jour refusée ou société introuvable.");

    const updatedRecord: CompanyRecord = {
      ...data,
      status: data.status === "suspended" ? "suspended" : "active",
    };

    const next = companies.map((c) => (c.id === companyId ? updatedRecord : c));
    setCompanies(next);
    safeWriteJson(`${LOCAL_COMPANIES_KEY}_${user.id}`, next);
  };

  const deleteCompany: WorkspaceContextValue["deleteCompany"] = async (companyId) => {
    if (!user) throw new Error("Non authentifié");
    const { data, error } = await supabase
      .from("companies")
      .delete()
      .eq("id", companyId)
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error("Suppression refusée ou société introuvable.");
    }

    const next = companies.filter((c) => c.id !== companyId);
    const nextMembers = members.filter((m) => m.company_id !== companyId);
    setCompanies(next);
    setMembers(nextMembers);
    safeWriteJson(`${LOCAL_COMPANIES_KEY}_${user.id}`, next);
    safeWriteJson(`${LOCAL_MEMBERS_KEY}_${user.id}`, nextMembers);
    if (activeCompanyId === companyId) {
      switchCompany(next[0]?.id ?? null);
    }
  };

  const assignCompanyPlan: WorkspaceContextValue["assignCompanyPlan"] = async (
    companyId,
    planCode,
    expiresAt
  ) => {
    await updateCompany(companyId, {
      plan_code: planCode,
      plan_expires_at: expiresAt,
    });
  };

  const addOrUpdateMember: WorkspaceContextValue["addOrUpdateMember"] = async (
    companyId,
    input
  ) => {
    if (!user) throw new Error("Non authentifié");
    const now = new Date().toISOString();
    const normalizedEmail = input.invited_email.trim().toLowerCase();

    if (input.id) {
      const { data, error } = await supabase
        .from("company_members")
        .update({
          role: input.role,
          status: input.status ?? "active",
          invited_email: normalizedEmail || null,
          updated_at: now,
        })
        .eq("id", input.id)
        .select("*")
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error("Modification du membre refusée ou introuvable.");

      const saved: CompanyMemberRecord = {
        ...data,
        role: normalizeAppRole(data.role, "driver") as CompanyMemberRole,
        status:
          data.status === "invited" || data.status === "suspended"
            ? data.status
            : "active",
      };

      const next = members.map((m) => (m.id === saved.id ? saved : m));
      setMembers(next);
      safeWriteJson(`${LOCAL_MEMBERS_KEY}_${user.id}`, next);
      return;
    }

    if (!input.user_id) {
      throw new Error("Identifiant utilisateur requis. Veuillez envoyer une invitation par e-mail.");
    }

    const { data, error } = await supabase
      .from("company_members")
      .upsert(
        {
          company_id: companyId,
          user_id: input.user_id,
          role: input.role,
          status: input.status ?? "active",
          invited_email: normalizedEmail || null,
        },
        { onConflict: "company_id,user_id" }
      )
      .select("*")
      .single();

    if (error) throw error;
    if (!data) throw new Error("Enregistrement du membre refusé.");

    const saved: CompanyMemberRecord = {
      ...data,
      role: normalizeAppRole(data.role, "driver") as CompanyMemberRole,
      status:
        data.status === "invited" || data.status === "suspended"
          ? data.status
          : "active",
    };
    const next = [...members.filter((m) => m.id !== saved.id), saved];
    setMembers(next);
    safeWriteJson(`${LOCAL_MEMBERS_KEY}_${user.id}`, next);
  };

  const removeMember: WorkspaceContextValue["removeMember"] = async (memberId) => {
    if (!user) throw new Error("Non authentifié");
    const { data, error } = await supabase
      .from("company_members")
      .delete()
      .eq("id", memberId)
      .select("id");

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error("Suppression du membre refusée ou introuvable.");
    }

    const next = members.filter((m) => m.id !== memberId);
    setMembers(next);
    safeWriteJson(`${LOCAL_MEMBERS_KEY}_${user.id}`, next);
  };

  const createInvitation: WorkspaceContextValue["createInvitation"] = async (
    companyId,
    input
  ) => {
    if (!user) throw new Error("Non authentifié");
    const normalizedEmail = input.email.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new Error("Adresse e-mail invalide.");
    }

    const rawToken = generateInviteToken();
    const tokenHash = await hashInviteTokenSha256(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from("company_invitations")
      .insert({
        company_id: companyId,
        email: normalizedEmail,
        role: input.role,
        token_hash: tokenHash,
        invited_by: user.id,
        expires_at: expiresAt,
      })
      .select(
        "id, company_id, email, role, invited_by, expires_at, status, accepted_at, accepted_by, created_at, updated_at"
      )
      .single();

    if (error) throw error;
    if (!data) throw new Error("Impossible de créer l’invitation.");

    const saved: CompanyInvitationRecord = {
      ...data,
      role: normalizeAppRole(data.role, "driver") as CompanyMemberRole,
      status: normalizeInvitationStatus(data.status, data.expires_at),
    };

    setInvitations((prev) => [saved, ...prev.filter((i) => i.id !== saved.id)]);

    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const inviteUrl = `${origin}/auth?invite=${encodeURIComponent(rawToken)}`;
    return { invitation: saved, inviteUrl };
  };

  const revokeInvitation: WorkspaceContextValue["revokeInvitation"] = async (invitationId) => {
    if (!user) throw new Error("Non authentifié");
    const { data, error } = await supabase
      .from("company_invitations")
      .update({ status: "revoked" })
      .eq("id", invitationId)
      .select(
        "id, company_id, email, role, invited_by, expires_at, status, accepted_at, accepted_by, created_at, updated_at"
      )
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error("Révocation de l’invitation refusée ou introuvable.");

    const updated: CompanyInvitationRecord = {
      ...data,
      role: normalizeAppRole(data.role, "driver") as CompanyMemberRole,
      status: normalizeInvitationStatus(data.status, data.expires_at),
    };
    setInvitations((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
  };

  const upsertPlan: WorkspaceContextValue["upsertPlan"] = async (rawPlan) => {
    const plan = normalizePlanRecord(rawPlan);
    const { error } = await supabase.from("subscription_plans").upsert(
      {
        code: plan.code,
        name: plan.name,
        description: plan.description || null,
        monthly_price: plan.monthly_price,
        annual_discount_percent: plan.annual_discount_percent,
        currency: plan.currency,
        max_vehicles: plan.max_vehicles,
        max_drivers: plan.max_drivers,
        max_companies: plan.max_companies,
        max_users: plan.max_users,
        features: plan.features as unknown as Json,
        badge_label: plan.badge_label,
        is_active: plan.is_active,
        sort_order: plan.sort_order,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "code" }
    );
    if (error && !isMissingRelationError(error)) throw error;

    const existingIdx = plans.findIndex((p) => p.code === plan.code);
    const next =
      existingIdx >= 0
        ? plans.map((p) => (p.code === plan.code ? plan : p))
        : [...plans, plan].sort((a, b) => a.sort_order - b.sort_order);

    setPlans(next);
    safeWriteJson(LOCAL_PLANS_KEY, next);
  };

  const deletePlan: WorkspaceContextValue["deletePlan"] = async (code) => {
    if (code === "free") return;
    const { error } = await supabase.from("subscription_plans").delete().eq("code", code);
    if (error && !isMissingRelationError(error)) throw error;

    const next = plans.filter((p) => p.code !== code);
    setPlans(next);
    safeWriteJson(LOCAL_PLANS_KEY, next);
  };

  const updatePlatformSettings: WorkspaceContextValue["updatePlatformSettings"] = async (
    next
  ) => {
    const entries = [
      { key: "platform_maintenance_mode", value: String(next.maintenance_mode) },
      { key: "platform_maintenance_message", value: next.maintenance_message },
      { key: "platform_allow_registration", value: String(next.allow_registration) },
      { key: "platform_default_currency", value: next.default_currency },
      { key: "platform_gps_telemetry_enabled", value: String(next.gps_telemetry_enabled) },
      { key: "platform_default_trial_days", value: String(next.default_trial_days) },
      { key: "platform_support_email", value: next.support_email },
    ];
    const { error } = await supabase
      .from("app_runtime_config")
      .upsert(entries, { onConflict: "key" });
    if (error) throw error;

    setPlatformSettings(next);
    safeWriteJson(LOCAL_PLATFORM_SETTINGS_KEY, next);
  };

  return (
    <WorkspaceContext.Provider
      value={{
        loading,
        platformRole,
        companyRole,
        effectiveRole,
        isGlobalAdmin,
        isPersonalSolo,
        backendSynced,
        companies,
        activeCompanyId,
        activeCompany,
        members,
        activeCompanyMembers,
        invitations,
        activeCompanyInvitations,
        plans,
        activePlans,
        currentPlan,
        userSubscriptionPlan,
        platformSettings,
        switchCompany,
        can,
        createCompany,
        updateCompany,
        deleteCompany,
        assignCompanyPlan,
        addOrUpdateMember,
        removeMember,
        createInvitation,
        revokeInvitation,
        upsertPlan,
        deletePlan,
        updatePlatformSettings,
        refreshWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useWorkspace = (): WorkspaceContextValue => {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return ctx;
};
