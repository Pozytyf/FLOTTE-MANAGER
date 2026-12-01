import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ArrowRight,
  Building2,
  Car,
  Check,
  CreditCard,
  Edit,
  Globe,
  Info,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import {
  useWorkspace,
  type CompanyRecord,
  type PlatformSettings,
} from "@/contexts/WorkspaceContext";
import {
  ALL_APP_ROLES,
  COMPANY_MEMBER_ROLES,
  ROLE_DEFINITIONS,
  hasPermission,
  type CompanyMemberRole,
  type PermissionKey,
} from "@/lib/rbac";
import {
  DEFAULT_PLAN_FEATURES,
  DEFAULT_SUBSCRIPTION_PLANS,
  PLAN_FEATURE_KEYS,
  normalizePlanRecord,
  sanitizePlanCode,
  type ConfigurablePlan,
  type PlanFeatureKey,
} from "@/lib/subscriptionPlans";
import { PageSEO } from "@/components/PageSEO";
import { AdminExecutiveDashboard } from "@/components/AdminExecutiveDashboard";
import type { AlertMaintenance } from "@/lib/alerts";
import type { AnalyticsExpense, AnalyticsIncome } from "@/lib/adminAnalytics";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

interface ProfileRow {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  created_at: string;
}

interface UserRoleRow {
  user_id: string;
  role: "admin" | "driver";
}

interface SubscriptionRow {
  id: string;
  user_id: string;
  plan: string;
  status: string;
  current_period_end: string | null;
}

interface PaymentRow {
  id: string;
  user_id: string;
  plan: string;
  months: number;
  amount: number;
  currency: string;
  status: string;
  transaction_id: string;
  created_at: string;
}

interface VehicleRow {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
  next_oil_change: number | null;
  insurance_expiry: string | null;
  technical_inspection_expiry: string | null;
  user_id: string;
}

interface TrackerRow {
  vehicle_id: string;
  imei: string;
  is_active: boolean;
  last_seen_at: string | null;
}

const MATRIX_PERMISSIONS: readonly PermissionKey[] = [
  "admin.global",
  "plans.configure",
  "company.manage",
  "company.members",
  "company.billing",
  "fleet.manage",
  "drivers.manage",
  "finance.view",
  "finance.manage",
  "profitability.view",
  "maintenance.manage",
  "inspections.manage",
  "gps.view",
  "gps.manage",
  "shifts.manage",
  "invoices.manage",
  "documents.manage",
  "reports.export",
];

const EMPTY_PLAN_DRAFT: ConfigurablePlan = {
  code: "",
  name: "",
  description: "",
  monthly_price: 15000,
  annual_discount_percent: 15,
  currency: "XOF",
  max_vehicles: 5,
  max_drivers: 10,
  max_companies: 2,
  max_users: 10,
  features: { ...DEFAULT_PLAN_FEATURES },
  badge_label: null,
  is_active: true,
  sort_order: 10,
};

const AdminPanel = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    companies,
    members,
    plans,
    backendSynced,
    platformSettings,
    switchCompany,
    createCompany,
    updateCompany,
    deleteCompany,
    assignCompanyPlan,
    addOrUpdateMember,
    upsertPlan,
    deletePlan,
    updatePlatformSettings,
    refreshWorkspace,
  } = useWorkspace();

  const [refreshing, setRefreshing] = useState(false);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [userRoles, setUserRoles] = useState<UserRoleRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [maintenances, setMaintenances] = useState<AlertMaintenance[]>([]);
  const [incomesData, setIncomesData] = useState<AnalyticsIncome[]>([]);
  const [expensesData, setExpensesData] = useState<AnalyticsExpense[]>([]);
  const [driverCount, setDriverCount] = useState(0);
  const [trackers, setTrackers] = useState<TrackerRow[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<"connected" | "connecting" | "offline">(
    "connecting"
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  const [companySearch, setCompanySearch] = useState("");
  const [userSearch, setUserSearch] = useState("");

  // Company plan assignment dialog
  const [planAssignTarget, setPlanAssignTarget] = useState<CompanyRecord | null>(null);
  const [assignPlanCode, setAssignPlanCode] = useState("free");
  const [assignPlanExpiry, setAssignPlanExpiry] = useState("");
  const [deleteCompanyTarget, setDeleteCompanyTarget] = useState<CompanyRecord | null>(null);

  // Quick company creation dialog
  const [newCompanyDialogOpen, setNewCompanyDialogOpen] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newCompanyEmail, setNewCompanyEmail] = useState("");
  const [newCompanyPlan, setNewCompanyPlan] = useState("pro");

  // User -> Company membership modal
  const [membershipTarget, setMembershipTarget] = useState<ProfileRow | null>(null);
  const [targetCompanyId, setTargetCompanyId] = useState("");
  const [targetCompanyRole, setTargetCompanyRole] = useState<CompanyMemberRole>("manager");

  // Plan editor modal
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [editingPlanCode, setEditingPlanCode] = useState<string | null>(null);
  const [planDraft, setPlanDraft] = useState<ConfigurablePlan>(EMPTY_PLAN_DRAFT);
  const [deletePlanTarget, setDeletePlanTarget] = useState<ConfigurablePlan | null>(null);

  // User subscription editor modal
  const [subDialogOpen, setSubDialogOpen] = useState(false);
  const [subUserId, setSubUserId] = useState("");
  const [subPlan, setSubPlan] = useState("pro");
  const [subStatus, setSubStatus] = useState("active");
  const [subExpiry, setSubExpiry] = useState("");

  // Platform settings draft
  const [settingsDraft, setSettingsDraft] = useState<PlatformSettings>(platformSettings);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSettingsDraft(platformSettings);
  }, [platformSettings]);

  const loadGlobalData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [
        profRes,
        rolesRes,
        subsRes,
        payRes,
        vehRes,
        maintRes,
        drvRes,
        incRes,
        expRes,
        trkRes,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("user_id, first_name, last_name, created_at")
          .order("created_at", { ascending: false }),
        supabase.from("user_roles").select("user_id, role"),
        supabase
          .from("subscriptions")
          .select("id, user_id, plan, status, current_period_end"),
        supabase
          .from("subscription_payments")
          .select("id, user_id, plan, months, amount, currency, status, transaction_id, created_at")
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("vehicles")
          .select(
            "id, model, plate_number, mileage, next_oil_change, insurance_expiry, technical_inspection_expiry, user_id"
          )
          .order("created_at", { ascending: false }),
        supabase
          .from("maintenance")
          .select(
            "id, vehicle_id, type, status, date, created_at, last_oil_change_km, oil_change_interval, next_oil_change_km"
          ),
        supabase.from("drivers").select("id", { count: "exact", head: true }),
        supabase.from("incomes").select("amount, date, user_id, vehicle_id"),
        supabase.from("expenses").select("amount, date, user_id, vehicle_id"),
        supabase
          .from("vehicle_gps_devices")
          .select("vehicle_id, imei, is_active, last_seen_at"),
      ]);

      if (!profRes.error && profRes.data) setProfiles(profRes.data);
      if (!rolesRes.error && rolesRes.data) setUserRoles(rolesRes.data);
      if (!subsRes.error && subsRes.data) setSubscriptions(subsRes.data);
      if (!payRes.error && payRes.data) setPayments(payRes.data);
      if (!vehRes.error && vehRes.data) setVehicles(vehRes.data);
      if (!maintRes.error && maintRes.data) setMaintenances(maintRes.data);
      setDriverCount(drvRes.count ?? 0);
      if (!incRes.error && incRes.data) {
        setIncomesData(incRes.data);
      }
      if (!expRes.error && expRes.data) {
        setExpensesData(expRes.data);
      }
      if (!trkRes.error && trkRes.data) setTrackers(trkRes.data);
      setLastUpdatedAt(new Date());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadGlobalData();
  }, [loadGlobalData]);

  useEffect(() => {
    setRealtimeStatus("connecting");
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerLiveSync = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void Promise.all([refreshWorkspace(), loadGlobalData()]);
      }, 400);
    };

    const channel = supabase
      .channel("admin-executive-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "incomes" }, triggerLiveSync)
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses" }, triggerLiveSync)
      .on("postgres_changes", { event: "*", schema: "public", table: "vehicles" }, triggerLiveSync)
      .on("postgres_changes", { event: "*", schema: "public", table: "maintenance" }, triggerLiveSync)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, triggerLiveSync)
      .on("postgres_changes", { event: "*", schema: "public", table: "subscriptions" }, triggerLiveSync)
      .on("postgres_changes", { event: "*", schema: "public", table: "vehicle_gps_devices" }, triggerLiveSync)
      .on("postgres_changes", { event: "*", schema: "public", table: "companies" }, triggerLiveSync)
      .on("postgres_changes", { event: "*", schema: "public", table: "company_members" }, triggerLiveSync)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setRealtimeStatus("offline");
        }
      });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      void supabase.removeChannel(channel);
    };
  }, [loadGlobalData, refreshWorkspace]);

  const roleByUserId = useMemo(
    () => new Map(userRoles.map((r) => [r.user_id, r.role])),
    [userRoles]
  );

  const subByUserId = useMemo(
    () => new Map(subscriptions.map((s) => [s.user_id, s])),
    [subscriptions]
  );

  const trackerByVehicleId = useMemo(
    () => new Map(trackers.map((tRow) => [tRow.vehicle_id, tRow])),
    [trackers]
  );

  const filteredCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.legal_name ?? "").toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q) ||
        c.plan_code.toLowerCase().includes(q)
    );
  }, [companies, companySearch]);

  const filteredProfiles = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => {
      const fullName = `${p.first_name ?? ""} ${p.last_name ?? ""}`.toLowerCase();
      return fullName.includes(q) || p.user_id.toLowerCase().includes(q);
    });
  }, [profiles, userSearch]);

  const paidPaymentsTotal = useMemo(
    () =>
      payments
        .filter((p) => p.status === "accepted" || p.status === "completed")
        .reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments]
  );

  const formatMoney = (amount: number, currency = settingsDraft.default_currency || "XOF") =>
    `${new Intl.NumberFormat("fr-FR").format(Math.round(amount))} ${currency}`;

  const handleRefreshAll = async () => {
    await Promise.all([refreshWorkspace(), loadGlobalData()]);
    toast({ title: t("common.success"), description: t("admin.refreshed") });
  };

  const handleCreateCompanyAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompanyName.trim()) return;
    try {
      await createCompany({
        name: newCompanyName.trim(),
        email: newCompanyEmail.trim() || undefined,
        plan_code: newCompanyPlan,
      });
      setNewCompanyDialogOpen(false);
      setNewCompanyName("");
      setNewCompanyEmail("");
      toast({ title: t("common.success"), description: t("companies.createdSuccess") });
    } catch {
      toast({
        title: t("common.error"),
        description: t("companies.saveError"),
        variant: "destructive",
      });
    }
  };

  const extractError = (err: unknown, fallback: string) => {
    if (err instanceof Error && err.message) return err.message;
    if (
      err &&
      typeof err === "object" &&
      "message" in err &&
      typeof (err as { message: unknown }).message === "string" &&
      (err as { message: string }).message.trim()
    ) {
      return (err as { message: string }).message;
    }
    return fallback;
  };

  const handleSaveCompanyPlan = async () => {
    if (!planAssignTarget) return;
    try {
      await assignCompanyPlan(
        planAssignTarget.id,
        assignPlanCode,
        assignPlanExpiry ? new Date(assignPlanExpiry).toISOString() : null
      );
      setPlanAssignTarget(null);
      toast({ title: t("common.success"), description: t("admin.companyPlanUpdated") });
    } catch (err) {
      toast({
        title: t("common.error"),
        description: extractError(err, t("common.updateError")),
        variant: "destructive",
      });
    }
  };

  const handleToggleCompanyStatus = async (company: CompanyRecord) => {
    const nextStatus = company.status === "active" ? "suspended" : "active";
    try {
      await updateCompany(company.id, { status: nextStatus });
      toast({ title: t("common.success"), description: t("companies.updatedSuccess") });
    } catch (err) {
      toast({
        title: t("common.error"),
        description: extractError(err, t("common.updateError")),
        variant: "destructive",
      });
    }
  };

  const handleConfirmDeleteCompany = async () => {
    if (!deleteCompanyTarget) return;
    try {
      await deleteCompany(deleteCompanyTarget.id);
      toast({ title: t("common.success"), description: t("companies.deletedSuccess") });
    } catch (err) {
      toast({
        title: t("common.error"),
        description: extractError(err, t("common.deleteError")),
        variant: "destructive",
      });
    } finally {
      setDeleteCompanyTarget(null);
    }
  };

  const handleChangePlatformRole = async (targetUserId: string, nextRole: "admin" | "driver") => {
    if (targetUserId === user?.id && nextRole !== "admin") {
      toast({
        title: t("common.error"),
        description: t("admin.cannotDemoteSelf"),
        variant: "destructive",
      });
      return;
    }

    const { error } = await supabase
      .from("user_roles")
      .upsert({ user_id: targetUserId, role: nextRole }, { onConflict: "user_id" });

    if (error) {
      toast({
        title: t("common.error"),
        description: error.message || t("common.updateError"),
        variant: "destructive",
      });
      return;
    }

    setUserRoles((prev) => {
      const exists = prev.some((r) => r.user_id === targetUserId);
      return exists
        ? prev.map((r) => (r.user_id === targetUserId ? { ...r, role: nextRole } : r))
        : [...prev, { user_id: targetUserId, role: nextRole }];
    });
    toast({ title: t("common.success"), description: t("admin.roleUpdated") });
  };

  const handleAssignUserCompanyRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!membershipTarget || !targetCompanyId) return;
    const profileLabel =
      `${membershipTarget.first_name ?? ""} ${membershipTarget.last_name ?? ""}`.trim() ||
      membershipTarget.user_id;
    try {
      await addOrUpdateMember(targetCompanyId, {
        user_id: membershipTarget.user_id,
        invited_email: profileLabel,
        role: targetCompanyRole,
        status: "active",
      });
      setMembershipTarget(null);
      toast({ title: t("common.success"), description: t("companies.memberSaved") });
    } catch (err) {
      toast({
        title: t("common.error"),
        description: extractError(err, t("common.updateError")),
        variant: "destructive",
      });
    }
  };

  const openCreatePlanModal = () => {
    setEditingPlanCode(null);
    setPlanDraft({
      ...EMPTY_PLAN_DRAFT,
      sort_order: plans.length + 1,
    });
    setPlanDialogOpen(true);
  };

  const openEditPlanModal = (plan: ConfigurablePlan) => {
    setEditingPlanCode(plan.code);
    setPlanDraft({
      ...plan,
      features: { ...plan.features },
    });
    setPlanDialogOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = editingPlanCode || sanitizePlanCode(planDraft.code);
    if (!code || !planDraft.name.trim()) {
      toast({
        title: t("common.error"),
        description: t("admin.planCodeNameRequired"),
        variant: "destructive",
      });
      return;
    }

    try {
      await upsertPlan(normalizePlanRecord({ ...planDraft, code }));
      setPlanDialogOpen(false);
      toast({ title: t("common.success"), description: t("admin.planSaved") });
    } catch (err) {
      toast({
        title: t("common.error"),
        description: extractError(err, t("common.updateError")),
        variant: "destructive",
      });
    }
  };

  const handleResetDefaultPlans = async () => {
    try {
      for (const def of DEFAULT_SUBSCRIPTION_PLANS) {
        await upsertPlan(def);
      }
      toast({ title: t("common.success"), description: t("admin.plansResetSuccess") });
    } catch (err) {
      toast({
        title: t("common.error"),
        description: extractError(err, t("common.updateError")),
        variant: "destructive",
      });
    }
  };

  const handleConfirmDeletePlan = async () => {
    if (!deletePlanTarget) return;
    try {
      await deletePlan(deletePlanTarget.code);
      toast({ title: t("common.success"), description: t("admin.planDeleted") });
    } catch (err) {
      toast({
        title: t("common.error"),
        description: extractError(err, t("common.deleteError")),
        variant: "destructive",
      });
    } finally {
      setDeletePlanTarget(null);
    }
  };

  const handleSaveUserSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subUserId) return;
    const { error } = await supabase.from("subscriptions").upsert(
      {
        user_id: subUserId,
        plan: subPlan,
        status: subStatus,
        current_period_end: subExpiry ? new Date(subExpiry).toISOString() : null,
      },
      { onConflict: "user_id" }
    );
    if (error) {
      toast({
        title: t("common.error"),
        description: error.message || t("common.updateError"),
        variant: "destructive",
      });
      return;
    }
    setSubDialogOpen(false);
    await loadGlobalData();
    toast({ title: t("common.success"), description: t("admin.subscriptionSaved") });
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updatePlatformSettings(settingsDraft);
      toast({ title: t("common.success"), description: t("admin.settingsSaved") });
    } catch (err) {
      toast({
        title: t("common.error"),
        description: extractError(err, t("common.updateError")),
        variant: "destructive",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const toggleUnlimited = (
    field: "max_vehicles" | "max_drivers" | "max_companies" | "max_users",
    unlimited: boolean
  ) => {
    setPlanDraft((prev) => ({
      ...prev,
      [field]: unlimited ? null : 5,
    }));
  };

  const togglePlanFeature = (key: PlanFeatureKey, checked: boolean) => {
    setPlanDraft((prev) => ({
      ...prev,
      features: {
        ...prev.features,
        [key]: checked,
      },
    }));
  };

  const quickNavLinks = [
    { label: t("nav.vehicles"), path: "/vehicle", icon: Car },
    { label: t("nav.gps"), path: "/gps", icon: MapPin },
    { label: t("nav.drivers"), path: "/drivers", icon: Users },
    { label: t("nav.incomes"), path: "/incomes", icon: TrendingUp },
    { label: t("nav.expenses"), path: "/expenses", icon: CreditCard },
    { label: t("nav.maintenance"), path: "/maintenance", icon: SettingsIcon },
    { label: t("nav.inspections"), path: "/inspections", icon: Activity },
    { label: t("nav.invoices"), path: "/invoices", icon: CreditCard },
    { label: t("nav.profitability"), path: "/profitability", icon: TrendingUp },
    { label: t("nav.companies"), path: "/companies", icon: Building2 },
    { label: t("nav.plans"), path: "/plans", icon: CreditCard },
    { label: t("nav.settings"), path: "/settings", icon: SettingsIcon },
  ];

  return (
    <div className="space-y-6">
      <PageSEO title={t("nav.admin")} description={t("seo.admin")} path="/admin" />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-primary" />
            {t("admin.title")}
          </h1>
          <p className="text-muted-foreground">{t("admin.subtitle")}</p>
        </div>
        <Button
          variant="outline"
          onClick={() => void handleRefreshAll()}
          disabled={refreshing}
          className="gap-2 self-start"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          {t("admin.refreshAll")}
        </Button>
      </div>

      {!backendSynced && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <Info className="h-4 w-4 mt-0.5 shrink-0" />
          <p>{t("admin.migrationNotice")}</p>
        </div>
      )}

      <Tabs defaultValue="overview" className="space-y-6">
        <TabsList className="flex flex-wrap h-auto gap-1 justify-start">
          <TabsTrigger value="overview">{t("admin.tabOverview")}</TabsTrigger>
          <TabsTrigger value="companies">{t("admin.tabCompanies")}</TabsTrigger>
          <TabsTrigger value="users">{t("admin.tabUsers")}</TabsTrigger>
          <TabsTrigger value="plans">{t("admin.tabPlans")}</TabsTrigger>
          <TabsTrigger value="system">{t("admin.tabSystem")}</TabsTrigger>
        </TabsList>

        {/* TAB 1: GLOBAL EXECUTIVE OVERVIEW */}
        <TabsContent value="overview" className="space-y-6">
          <AdminExecutiveDashboard
            profiles={profiles}
            userRoles={userRoles}
            companies={companies}
            members={members}
            subscriptions={subscriptions}
            vehicles={vehicles}
            maintenances={maintenances}
            trackers={trackers}
            incomes={incomesData}
            expenses={expensesData}
            driversCount={driverCount}
            paidBillingTotal={paidPaymentsTotal}
            transactionsCount={payments.length}
            currency={settingsDraft.default_currency || "XOF"}
            realtimeStatus={realtimeStatus}
            lastUpdatedAt={lastUpdatedAt}
            onSwitchCompany={(companyId) => {
              const target = companies.find((c) => c.id === companyId);
              switchCompany(companyId);
              if (target) {
                toast({
                  title: t("common.success"),
                  description: t("admin.switchedToCompany", { name: target.name }),
                });
              }
            }}
            onNavigate={(path) => navigate(path)}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t("admin.quickControlTitle")}</CardTitle>
              <CardDescription>{t("admin.quickControlDesc")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {quickNavLinks.map((item) => (
                  <Button
                    key={item.path}
                    variant="outline"
                    className="justify-between h-11"
                    onClick={() => navigate(item.path)}
                  >
                    <span className="flex items-center gap-2">
                      <item.icon className="h-4 w-4 text-primary" />
                      {item.label}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: MULTI-COMPANY CONTROL */}
        <TabsContent value="companies" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{t("admin.companiesControlTitle")}</CardTitle>
                <CardDescription>{t("admin.companiesControlDesc")}</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-2.5 top-2.5" />
                  <Input
                    value={companySearch}
                    onChange={(e) => setCompanySearch(e.target.value)}
                    placeholder={t("admin.searchPlaceholder")}
                    className="pl-8 w-56 h-9"
                  />
                </div>
                <Button onClick={() => setNewCompanyDialogOpen(true)} size="sm" className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  {t("companies.createCompany")}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {filteredCompanies.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  {t("companies.noCompanies")}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="py-2 pr-4">{t("companies.companyName")}</th>
                        <th className="py-2 pr-4">{t("plans.planLabel")}</th>
                        <th className="py-2 pr-4">{t("common.status")}</th>
                        <th className="py-2 pr-4">{t("companies.membersCount")}</th>
                        <th className="py-2 text-right">{t("common.actions")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCompanies.map((c) => {
                        const memberCount = members.filter((m) => m.company_id === c.id).length;
                        const planObj = plans.find((p) => p.code === c.plan_code);
                        return (
                          <tr key={c.id} className="border-b border-border/60">
                            <td className="py-3 pr-4">
                              <div className="font-medium text-foreground">{c.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {c.email || c.legal_name || c.id.slice(0, 8)}
                              </div>
                            </td>
                            <td className="py-3 pr-4">
                              <Badge variant="outline">{planObj?.name ?? c.plan_code}</Badge>
                              {c.plan_expires_at && (
                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                  {new Date(c.plan_expires_at).toLocaleDateString("fr-FR")}
                                </div>
                              )}
                            </td>
                            <td className="py-3 pr-4">
                              <Badge variant={c.status === "suspended" ? "destructive" : "default"}>
                                {t(`companies.status_${c.status}`)}
                              </Badge>
                            </td>
                            <td className="py-3 pr-4">{memberCount}</td>
                            <td className="py-3 text-right">
                              <div className="flex flex-wrap justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    switchCompany(c.id);
                                    toast({
                                      title: t("common.success"),
                                      description: t("admin.switchedToCompany", { name: c.name }),
                                    });
                                  }}
                                >
                                  {t("admin.switchWorkspace")}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setPlanAssignTarget(c);
                                    setAssignPlanCode(c.plan_code);
                                    setAssignPlanExpiry(
                                      c.plan_expires_at ? c.plan_expires_at.slice(0, 10) : ""
                                    );
                                  }}
                                >
                                  {t("admin.assignPlanBtn")}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void handleToggleCompanyStatus(c)}
                                >
                                  {c.status === "active"
                                    ? t("admin.suspendCompany")
                                    : t("admin.activateCompany")}
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="text-destructive hover:text-destructive"
                                  aria-label={t("common.delete")}
                                  onClick={() => setDeleteCompanyTarget(c)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: USERS & RBAC ACCESS MATRIX */}
        <TabsContent value="users" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{t("admin.usersControlTitle")}</CardTitle>
                <CardDescription>{t("admin.usersControlDesc")}</CardDescription>
              </div>
              <div className="relative">
                <Search className="h-4 w-4 text-muted-foreground absolute left-2.5 top-2.5" />
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={t("admin.searchPlaceholder")}
                  className="pl-8 w-56 h-9"
                />
              </div>
            </CardHeader>
            <CardContent>
              {filteredProfiles.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  {t("common.noData")}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="py-2 pr-4">{t("admin.userColumn")}</th>
                        <th className="py-2 pr-4">{t("admin.platformRoleColumn")}</th>
                        <th className="py-2 pr-4">{t("plans.planLabel")}</th>
                        <th className="py-2 pr-4">{t("admin.companyRolesColumn")}</th>
                        <th className="py-2 text-right">{t("common.actions")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProfiles.map((p) => {
                        const globalRole = roleByUserId.get(p.user_id) ?? "driver";
                        const sub = subByUserId.get(p.user_id);
                        const userMemberships = members.filter((m) => m.user_id === p.user_id);
                        const fullName =
                          `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() ||
                          p.user_id.slice(0, 8);

                        return (
                          <tr key={p.user_id} className="border-b border-border/60">
                            <td className="py-3 pr-4">
                              <div className="font-medium text-foreground">{fullName}</div>
                              <div className="text-xs text-muted-foreground">{p.user_id}</div>
                            </td>
                            <td className="py-3 pr-4">
                              <Select
                                value={globalRole}
                                onValueChange={(val) =>
                                  void handleChangePlatformRole(
                                    p.user_id,
                                    val as "admin" | "driver"
                                  )
                                }
                              >
                                <SelectTrigger className="w-36 h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="admin" className="text-xs">
                                    {t("roles.admin")}
                                  </SelectItem>
                                  <SelectItem value="driver" className="text-xs">
                                    {t("admin.standardUserRole")}
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="py-3 pr-4">
                              <Badge variant="outline">{sub?.plan ?? "free"}</Badge>
                            </td>
                            <td className="py-3 pr-4">
                              {userMemberships.length === 0 ? (
                                <span className="text-xs text-muted-foreground">
                                  {t("companies.soloMode")}
                                </span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {userMemberships.map((m) => {
                                    const comp = companies.find((c) => c.id === m.company_id);
                                    return (
                                      <Badge key={m.id} variant="secondary" className="text-[11px]">
                                        {comp?.name ?? m.company_id.slice(0, 6)}:{" "}
                                        {t(ROLE_DEFINITIONS[m.role].labelKey)}
                                      </Badge>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-3 text-right">
                              <div className="flex justify-end gap-1.5">
                                {companies.length > 0 && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setMembershipTarget(p);
                                      setTargetCompanyId(companies[0].id);
                                      setTargetCompanyRole("manager");
                                    }}
                                  >
                                    {t("admin.assignCompanyBtn")}
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setSubUserId(p.user_id);
                                    setSubPlan(sub?.plan ?? "pro");
                                    setSubStatus(sub?.status ?? "active");
                                    setSubExpiry(
                                      sub?.current_period_end
                                        ? sub.current_period_end.slice(0, 10)
                                        : ""
                                    );
                                    setSubDialogOpen(true);
                                  }}
                                >
                                  {t("admin.editSubBtn")}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* RBAC Permissions Matrix */}
          <Card>
            <CardHeader>
              <CardTitle>{t("admin.rbacMatrixTitle")}</CardTitle>
              <CardDescription>{t("admin.rbacMatrixDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2 pr-4">{t("admin.permissionColumn")}</th>
                    {ALL_APP_ROLES.map((role) => (
                      <th key={role} className="py-2 px-2 text-center">
                        {t(ROLE_DEFINITIONS[role].labelKey)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {MATRIX_PERMISSIONS.map((perm) => (
                    <tr key={perm} className="border-b border-border/50">
                      <td className="py-2 pr-4 font-medium text-foreground">
                        {t(`admin.perm_${perm.replace(".", "_")}`)}
                      </td>
                      {ALL_APP_ROLES.map((role) => {
                        const allowed = hasPermission(role, perm);
                        return (
                          <td key={role} className="py-2 px-2 text-center">
                            {allowed ? (
                              <Check className="h-4 w-4 text-emerald-500 mx-auto" />
                            ) : (
                              <X className="h-3.5 w-3.5 text-muted-foreground/40 mx-auto" />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: CONFIGURABLE SUBSCRIPTION PLANS & LEDGER */}
        <TabsContent value="plans" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{t("admin.plansConfigTitle")}</CardTitle>
                <CardDescription>{t("admin.plansConfigDesc")}</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleResetDefaultPlans()}
                  className="gap-1.5"
                >
                  <RotateCcw className="h-4 w-4" />
                  {t("admin.resetDefaultPlans")}
                </Button>
                <Button size="sm" onClick={openCreatePlanModal} className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  {t("admin.createPlan")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-4">{t("admin.planCode")}</th>
                    <th className="py-2 pr-4">{t("admin.planName")}</th>
                    <th className="py-2 pr-4">{t("admin.monthlyPrice")}</th>
                    <th className="py-2 pr-4">{t("admin.annualDiscount")}</th>
                    <th className="py-2 pr-4">{t("admin.planQuotas")}</th>
                    <th className="py-2 pr-4">{t("common.status")}</th>
                    <th className="py-2 text-right">{t("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {plans.map((p) => (
                    <tr key={p.code} className="border-b border-border/60">
                      <td className="py-3 pr-4 font-mono text-xs">{p.code}</td>
                      <td className="py-3 pr-4">
                        <div className="font-medium flex items-center gap-1.5">
                          <span>{p.name}</span>
                          {p.badge_label && (
                            <Badge variant="secondary" className="text-[10px]">
                              {p.badge_label}
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">{p.description}</div>
                      </td>
                      <td className="py-3 pr-4 font-medium">
                        {formatMoney(p.monthly_price, p.currency)}
                      </td>
                      <td className="py-3 pr-4">{p.annual_discount_percent}%</td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {`V:${p.max_vehicles ?? "∞"} • D:${p.max_drivers ?? "∞"} • S:${p.max_companies ?? "∞"} • U:${p.max_users ?? "∞"}`}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={p.is_active ? "default" : "secondary"}>
                          {p.is_active ? t("admin.activeFlag") : t("admin.inactiveFlag")}
                        </Badge>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={t("common.edit")}
                            onClick={() => openEditPlanModal(p)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          {p.code !== "free" && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              aria-label={t("common.delete")}
                              onClick={() => setDeletePlanTarget(p)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t("admin.paymentsLedgerTitle")}</CardTitle>
              <CardDescription>{t("admin.paymentsLedgerDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {payments.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  {t("plans.noPayments")}
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-4">{t("common.date")}</th>
                      <th className="py-2 pr-4">{t("admin.userColumn")}</th>
                      <th className="py-2 pr-4">{t("plans.planLabel")}</th>
                      <th className="py-2 pr-4">{t("common.amount")}</th>
                      <th className="py-2">{t("common.status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((pay) => (
                      <tr key={pay.id} className="border-b border-border/60">
                        <td className="py-2.5 pr-4">
                          {new Date(pay.created_at).toLocaleDateString("fr-FR")}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-xs">
                          {pay.user_id.slice(0, 10)}...
                        </td>
                        <td className="py-2.5 pr-4 uppercase">{pay.plan}</td>
                        <td className="py-2.5 pr-4">{formatMoney(pay.amount, pay.currency)}</td>
                        <td className="py-2.5">
                          <Badge variant="outline">{pay.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: GLOBAL FLEET TELEMETRY & PLATFORM SETTINGS */}
        <TabsContent value="system" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-primary" />
                {t("admin.platformSettingsTitle")}
              </CardTitle>
              <CardDescription>{t("admin.platformSettingsDesc")}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSavePlatformSettings} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg border border-border p-3">
                    <div>
                      <Label className="text-sm font-medium">
                        {t("admin.maintenanceModeLabel")}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t("admin.maintenanceModeHint")}
                      </p>
                    </div>
                    <Switch
                      checked={settingsDraft.maintenance_mode}
                      onCheckedChange={(checked) =>
                        setSettingsDraft((s) => ({ ...s, maintenance_mode: checked }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-border p-3">
                    <div>
                      <Label className="text-sm font-medium">
                        {t("admin.allowRegistrationLabel")}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t("admin.allowRegistrationHint")}
                      </p>
                    </div>
                    <Switch
                      checked={settingsDraft.allow_registration}
                      onCheckedChange={(checked) =>
                        setSettingsDraft((s) => ({ ...s, allow_registration: checked }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-border p-3">
                    <div>
                      <Label className="text-sm font-medium">
                        {t("admin.gpsTelemetryLabel")}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t("admin.gpsTelemetryHint")}
                      </p>
                    </div>
                    <Switch
                      checked={settingsDraft.gps_telemetry_enabled}
                      onCheckedChange={(checked) =>
                        setSettingsDraft((s) => ({ ...s, gps_telemetry_enabled: checked }))
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="platform-currency">{t("admin.defaultCurrencyLabel")}</Label>
                    <Input
                      id="platform-currency"
                      value={settingsDraft.default_currency}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          default_currency: e.target.value.toUpperCase(),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="platform-trial">{t("admin.defaultTrialDaysLabel")}</Label>
                    <Input
                      id="platform-trial"
                      type="number"
                      min={0}
                      max={90}
                      value={settingsDraft.default_trial_days}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          default_trial_days: Number(e.target.value || 0),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="platform-support">{t("admin.supportEmailLabel")}</Label>
                    <Input
                      id="platform-support"
                      type="email"
                      value={settingsDraft.support_email}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, support_email: e.target.value }))
                      }
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-2">
                    <Label htmlFor="platform-maint-msg">{t("admin.maintenanceMessageLabel")}</Label>
                    <Input
                      id="platform-maint-msg"
                      value={settingsDraft.maintenance_message}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, maintenance_message: e.target.value }))
                      }
                      placeholder={t("admin.maintenanceActiveBanner")}
                    />
                  </div>
                </div>

                <Button type="submit" disabled={savingSettings} className="gap-2">
                  <Save className="h-4 w-4" />
                  {savingSettings ? t("common.loading") : t("common.save")}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-primary" />
                {t("admin.globalFleetMonitorTitle")}
              </CardTitle>
              <CardDescription>{t("admin.globalFleetMonitorDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {vehicles.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  {t("profitability.noVehicles")}
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-4">{t("common.vehicle")}</th>
                      <th className="py-2 pr-4">{t("common.mileage")}</th>
                      <th className="py-2 pr-4">{t("vehicles.oilChange")}</th>
                      <th className="py-2 pr-4">IMEI FMB150</th>
                      <th className="py-2">{t("gps.lastSync")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vehicles.map((v) => {
                      const tracker = trackerByVehicleId.get(v.id);
                      return (
                        <tr key={v.id} className="border-b border-border/60">
                          <td className="py-2.5 pr-4">
                            <div className="font-medium">{v.model}</div>
                            <div className="text-xs text-muted-foreground">{v.plate_number}</div>
                          </td>
                          <td className="py-2.5 pr-4">
                            {new Intl.NumberFormat("fr-FR").format(v.mileage)} km
                          </td>
                          <td className="py-2.5 pr-4">
                            {v.next_oil_change
                              ? `${new Intl.NumberFormat("fr-FR").format(v.next_oil_change)} km`
                              : "—"}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs">
                            {tracker ? tracker.imei : "—"}
                          </td>
                          <td className="py-2.5 text-xs text-muted-foreground">
                            {tracker?.last_seen_at
                              ? new Date(tracker.last_seen_at).toLocaleString("fr-FR")
                              : t("gps.noSyncYet")}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog: Quick Create Company */}
      <Dialog open={newCompanyDialogOpen} onOpenChange={setNewCompanyDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("companies.createCompany")}</DialogTitle>
            <DialogDescription>{t("companies.dialogDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCompanyAdmin} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-new-co-name">{t("companies.companyName")}</Label>
              <Input
                id="admin-new-co-name"
                value={newCompanyName}
                onChange={(e) => setNewCompanyName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-new-co-email">{t("drivers.email")}</Label>
              <Input
                id="admin-new-co-email"
                type="email"
                value={newCompanyEmail}
                onChange={(e) => setNewCompanyEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("plans.planLabel")}</Label>
              <Select value={newCompanyPlan} onValueChange={setNewCompanyPlan}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {plans.map((p) => (
                    <SelectItem key={p.code} value={p.code}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewCompanyDialogOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit">{t("common.save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Assign Plan to Company */}
      <Dialog
        open={Boolean(planAssignTarget)}
        onOpenChange={(open) => {
          if (!open) setPlanAssignTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("admin.assignPlanTitle", { name: planAssignTarget?.name ?? "" })}
            </DialogTitle>
            <DialogDescription>{t("admin.assignPlanDesc")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t("plans.planLabel")}</Label>
              <Select value={assignPlanCode} onValueChange={setAssignPlanCode}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {plans.map((p) => (
                    <SelectItem key={p.code} value={p.code}>
                      {p.name} ({formatMoney(p.monthly_price, p.currency)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="company-plan-expiry">{t("admin.planExpiryLabel")}</Label>
              <Input
                id="company-plan-expiry"
                type="date"
                value={assignPlanExpiry}
                onChange={(e) => setAssignPlanExpiry(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlanAssignTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={() => void handleSaveCompanyPlan()}>{t("common.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Assign User to Company with Hierarchical Role */}
      <Dialog
        open={Boolean(membershipTarget)}
        onOpenChange={(open) => {
          if (!open) setMembershipTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("admin.assignCompanyTitle")}</DialogTitle>
            <DialogDescription>{t("admin.assignCompanyDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAssignUserCompanyRole} className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t("companies.companyName")}</Label>
              <Select value={targetCompanyId} onValueChange={setTargetCompanyId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {companies.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t("companies.memberRole")}</Label>
              <Select
                value={targetCompanyRole}
                onValueChange={(val) => setTargetCompanyRole(val as CompanyMemberRole)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMPANY_MEMBER_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(ROLE_DEFINITIONS[r].labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMembershipTarget(null)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit">{t("common.save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Edit User Subscription */}
      <Dialog open={subDialogOpen} onOpenChange={setSubDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("admin.editSubTitle")}</DialogTitle>
            <DialogDescription>{t("admin.editSubDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveUserSubscription} className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t("plans.planLabel")}</Label>
              <Select value={subPlan} onValueChange={setSubPlan}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {plans.map((p) => (
                    <SelectItem key={p.code} value={p.code}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t("common.status")}</Label>
              <Select value={subStatus} onValueChange={setSubStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">{t("admin.activeFlag")}</SelectItem>
                  <SelectItem value="expired">{t("documents.expired")}</SelectItem>
                  <SelectItem value="cancelled">{t("admin.cancelledFlag")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-sub-expiry">{t("admin.planExpiryLabel")}</Label>
              <Input
                id="user-sub-expiry"
                type="date"
                value={subExpiry}
                onChange={(e) => setSubExpiry(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSubDialogOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit">{t("common.save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Configurable Plan Editor */}
      <Dialog open={planDialogOpen} onOpenChange={setPlanDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingPlanCode ? t("admin.editPlan") : t("admin.createPlan")}
            </DialogTitle>
            <DialogDescription>{t("admin.planEditorDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSavePlan} className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="plan-code">{t("admin.planCode")} *</Label>
                <Input
                  id="plan-code"
                  value={planDraft.code}
                  disabled={Boolean(editingPlanCode)}
                  onChange={(e) =>
                    setPlanDraft((d) => ({ ...d, code: sanitizePlanCode(e.target.value) }))
                  }
                  placeholder="entreprise_vip"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-name">{t("admin.planName")} *</Label>
                <Input
                  id="plan-name"
                  value={planDraft.name}
                  onChange={(e) => setPlanDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="Pack VIP"
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="plan-desc">{t("common.description")}</Label>
                <Input
                  id="plan-desc"
                  value={planDraft.description}
                  onChange={(e) => setPlanDraft((d) => ({ ...d, description: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-price">{t("admin.monthlyPrice")}</Label>
                <Input
                  id="plan-price"
                  type="number"
                  min={0}
                  value={planDraft.monthly_price}
                  onChange={(e) =>
                    setPlanDraft((d) => ({ ...d, monthly_price: Number(e.target.value || 0) }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-discount">{t("admin.annualDiscount")} (%)</Label>
                <Input
                  id="plan-discount"
                  type="number"
                  min={0}
                  max={90}
                  value={planDraft.annual_discount_percent}
                  onChange={(e) =>
                    setPlanDraft((d) => ({
                      ...d,
                      annual_discount_percent: Number(e.target.value || 0),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-badge">{t("admin.planBadgeLabel")}</Label>
                <Input
                  id="plan-badge"
                  value={planDraft.badge_label ?? ""}
                  onChange={(e) =>
                    setPlanDraft((d) => ({ ...d, badge_label: e.target.value || null }))
                  }
                  placeholder="Populaire"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-order">{t("admin.planSortOrder")}</Label>
                <Input
                  id="plan-order"
                  type="number"
                  value={planDraft.sort_order}
                  onChange={(e) =>
                    setPlanDraft((d) => ({ ...d, sort_order: Number(e.target.value || 1) }))
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <Label>{t("admin.planActiveSwitch")}</Label>
              <Switch
                checked={planDraft.is_active}
                onCheckedChange={(checked) => setPlanDraft((d) => ({ ...d, is_active: checked }))}
              />
            </div>

            {/* Quotas */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold">{t("admin.planQuotas")}</Label>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ["max_vehicles", t("nav.vehicles")],
                    ["max_drivers", t("nav.drivers")],
                    ["max_companies", t("companies.companiesCount")],
                    ["max_users", t("companies.membersCount")],
                  ] as const
                ).map(([field, label]) => {
                  const isUnlimited = planDraft[field] === null;
                  return (
                    <div key={field} className="rounded-lg border border-border p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">{label}</span>
                        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                          <Checkbox
                            checked={isUnlimited}
                            onCheckedChange={(checked) =>
                              toggleUnlimited(field, checked === true)
                            }
                          />
                          {t("plans.unlimited")}
                        </label>
                      </div>
                      {!isUnlimited && (
                        <Input
                          type="number"
                          min={0}
                          value={planDraft[field] ?? 0}
                          onChange={(e) =>
                            setPlanDraft((d) => ({
                              ...d,
                              [field]: Math.max(0, Number(e.target.value || 0)),
                            }))
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Module Feature Toggles */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold">{t("admin.planFeaturesTitle")}</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {PLAN_FEATURE_KEYS.map((key) => (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
                  >
                    <span className="text-xs">{t(`plans.features.${key}`)}</span>
                    <Switch
                      checked={planDraft.features[key]}
                      onCheckedChange={(checked) => togglePlanFeature(key, checked)}
                    />
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPlanDialogOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit">{t("common.save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Plan Confirmation */}
      <AlertDialog
        open={Boolean(deletePlanTarget)}
        onOpenChange={(open) => {
          if (!open) setDeletePlanTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("admin.deletePlanTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("admin.deletePlanDesc", { name: deletePlanTarget?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeletePlan}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Company Confirmation */}
      <AlertDialog
        open={Boolean(deleteCompanyTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteCompanyTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("companies.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("companies.deleteConfirmDesc", { name: deleteCompanyTarget?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeleteCompany}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminPanel;
