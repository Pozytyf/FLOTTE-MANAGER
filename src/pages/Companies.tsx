import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit,
  Info,
  Mail,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import {
  useWorkspace,
  type CompanyInvitationRecord,
  type CompanyMemberRecord,
  type CompanyRecord,
} from "@/contexts/WorkspaceContext";
import {
  COMPANY_MEMBER_ROLES,
  ROLE_DEFINITIONS,
  canManageRole,
  type CompanyMemberRole,
} from "@/lib/rbac";
import { computeUsagePercent, isQuotaExceeded } from "@/lib/subscriptionPlans";
import { PageSEO } from "@/components/PageSEO";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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

interface CompanyFormState {
  name: string;
  legal_name: string;
  rccm: string;
  ncc: string;
  email: string;
  phone: string;
  address: string;
  plan_code: string;
  status: "active" | "suspended";
}

const EMPTY_COMPANY_FORM: CompanyFormState = {
  name: "",
  legal_name: "",
  rccm: "",
  ncc: "",
  email: "",
  phone: "",
  address: "",
  plan_code: "free",
  status: "active",
};

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string" &&
    (error as { message: string }).message.trim()
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}

const Companies = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    companies,
    activeCompany,
    activeCompanyId,
    activeCompanyMembers,
    activeCompanyInvitations,
    currentPlan,
    plans,
    effectiveRole,
    isGlobalAdmin,
    isPersonalSolo,
    backendSynced,
    can,
    switchCompany,
    createCompany,
    updateCompany,
    deleteCompany,
    addOrUpdateMember,
    removeMember,
    createInvitation,
    revokeInvitation,
  } = useWorkspace();

  const [vehicleCount, setVehicleCount] = useState(0);
  const [driverCount, setDriverCount] = useState(0);

  const [companyDialogOpen, setCompanyDialogOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<CompanyRecord | null>(null);
  const [companyForm, setCompanyForm] = useState<CompanyFormState>(EMPTY_COMPANY_FORM);
  const [savingCompany, setSavingCompany] = useState(false);

  const [deleteCompanyTarget, setDeleteCompanyTarget] = useState<CompanyRecord | null>(null);
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<CompanyMemberRecord | null>(null);

  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<CompanyMemberRole>("driver");
  const [savingMember, setSavingMember] = useState(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const loadUsage = async () => {
      const [vehRes, drvRes] = await Promise.all([
        supabase.from("vehicles").select("id", { count: "exact", head: true }),
        supabase.from("drivers").select("id", { count: "exact", head: true }),
      ]);
      setVehicleCount(vehRes.count ?? 0);
      setDriverCount(drvRes.count ?? 0);
    };
    void loadUsage();
  }, [user, activeCompanyId]);

  const assignableMemberRoles = useMemo(
    () =>
      COMPANY_MEMBER_ROLES.filter((role) =>
        isPersonalSolo ? true : canManageRole(effectiveRole, role)
      ),
    [effectiveRole, isPersonalSolo]
  );

  const canManageActiveCompany =
    isGlobalAdmin ||
    can("company.manage") ||
    (activeCompany !== null && activeCompany.owner_user_id === user?.id);

  const canManageMembers =
    isGlobalAdmin ||
    can("company.members") ||
    (activeCompany !== null && activeCompany.owner_user_id === user?.id);

  const pendingInvitationsCount = useMemo(
    () => activeCompanyInvitations.filter((inv) => inv.status === "pending").length,
    [activeCompanyInvitations]
  );

  const companyQuotaReached =
    !isGlobalAdmin && isQuotaExceeded(currentPlan.max_companies, companies.length);
  const userQuotaReached =
    !isGlobalAdmin &&
    isQuotaExceeded(currentPlan.max_users, activeCompanyMembers.length + pendingInvitationsCount);

  const openCreateDialog = () => {
    setEditingCompany(null);
    setCompanyForm({
      ...EMPTY_COMPANY_FORM,
      plan_code: currentPlan.code,
    });
    setCompanyDialogOpen(true);
  };

  const openEditDialog = (company: CompanyRecord) => {
    setEditingCompany(company);
    setCompanyForm({
      name: company.name,
      legal_name: company.legal_name ?? "",
      rccm: company.rccm ?? "",
      ncc: company.ncc ?? "",
      email: company.email ?? "",
      phone: company.phone ?? "",
      address: company.address ?? "",
      plan_code: company.plan_code,
      status: company.status,
    });
    setCompanyDialogOpen(true);
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyForm.name.trim()) {
      toast({
        title: t("common.error"),
        description: t("companies.nameRequired"),
        variant: "destructive",
      });
      return;
    }
    if (!editingCompany && companyQuotaReached) {
      toast({
        title: t("companies.quotaReachedTitle"),
        description: t("companies.companyQuotaDesc"),
        variant: "destructive",
      });
      return;
    }

    setSavingCompany(true);
    try {
      if (editingCompany) {
        await updateCompany(editingCompany.id, {
          name: companyForm.name.trim(),
          legal_name: companyForm.legal_name.trim() || null,
          rccm: companyForm.rccm.trim() || null,
          ncc: companyForm.ncc.trim() || null,
          email: companyForm.email.trim() || null,
          phone: companyForm.phone.trim() || null,
          address: companyForm.address.trim() || null,
          ...(isGlobalAdmin
            ? { plan_code: companyForm.plan_code, status: companyForm.status }
            : {}),
        });
        toast({ title: t("common.success"), description: t("companies.updatedSuccess") });
      } else {
        await createCompany({
          name: companyForm.name.trim(),
          legal_name: companyForm.legal_name.trim() || undefined,
          rccm: companyForm.rccm.trim() || undefined,
          ncc: companyForm.ncc.trim() || undefined,
          email: companyForm.email.trim() || undefined,
          phone: companyForm.phone.trim() || undefined,
          address: companyForm.address.trim() || undefined,
          plan_code: isGlobalAdmin ? companyForm.plan_code : currentPlan.code,
        });
        toast({ title: t("common.success"), description: t("companies.createdSuccess") });
      }
      setCompanyDialogOpen(false);
    } catch (error) {
      toast({
        title: t("common.error"),
        description: getErrorMessage(error, t("companies.saveError")),
        variant: "destructive",
      });
    } finally {
      setSavingCompany(false);
    }
  };

  const handleConfirmDeleteCompany = async () => {
    if (!deleteCompanyTarget) return;
    try {
      await deleteCompany(deleteCompanyTarget.id);
      toast({ title: t("common.success"), description: t("companies.deletedSuccess") });
    } catch (error) {
      toast({
        title: t("common.error"),
        description: getErrorMessage(error, t("common.deleteError")),
        variant: "destructive",
      });
    } finally {
      setDeleteCompanyTarget(null);
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany || !backendSynced) return;
    const trimmedEmail = memberEmail.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast({
        title: t("common.error"),
        description: t("validation.invalidEmail"),
        variant: "destructive",
      });
      return;
    }
    if (userQuotaReached) {
      toast({
        title: t("companies.quotaReachedTitle"),
        description: t("companies.userQuotaDesc"),
        variant: "destructive",
      });
      return;
    }

    setSavingMember(true);
    try {
      const { inviteUrl } = await createInvitation(activeCompany.id, {
        email: trimmedEmail,
        role: memberRole,
      });
      setMemberEmail("");
      setLatestInviteUrl(inviteUrl);
      toast({
        title: t("common.success"),
        description: t("companies.inviteSent", { email: trimmedEmail }),
      });
    } catch (error) {
      toast({
        title: t("common.error"),
        description: getErrorMessage(error, t("common.addError")),
        variant: "destructive",
      });
    } finally {
      setSavingMember(false);
    }
  };

  const handleRevokeInvitation = async (invitation: CompanyInvitationRecord) => {
    try {
      await revokeInvitation(invitation.id);
      toast({ title: t("common.success"), description: t("companies.inviteRevoked") });
    } catch (error) {
      toast({
        title: t("common.error"),
        description: getErrorMessage(error, t("common.updateError")),
        variant: "destructive",
      });
    }
  };

  const handleCopyInviteUrl = async () => {
    if (!latestInviteUrl || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(latestInviteUrl);
      toast({ title: t("common.success"), description: t("companies.linkCopied") });
    } catch {
      // Ignore clipboard write restriction
    }
  };

  const handleUpdateMemberRole = async (
    member: CompanyMemberRecord,
    nextRole: CompanyMemberRole
  ) => {
    if (!activeCompany) return;
    try {
      await addOrUpdateMember(activeCompany.id, {
        id: member.id,
        user_id: member.user_id,
        invited_email: member.invited_email ?? "",
        role: nextRole,
        status: member.status,
      });
      toast({ title: t("common.success"), description: t("companies.memberUpdated") });
    } catch (error) {
      toast({
        title: t("common.error"),
        description: getErrorMessage(error, t("common.updateError")),
        variant: "destructive",
      });
    }
  };

  const handleUpdateMemberStatus = async (
    member: CompanyMemberRecord,
    nextStatus: "active" | "invited" | "suspended"
  ) => {
    if (!activeCompany) return;
    try {
      await addOrUpdateMember(activeCompany.id, {
        id: member.id,
        user_id: member.user_id,
        invited_email: member.invited_email ?? "",
        role: member.role,
        status: nextStatus,
      });
      toast({ title: t("common.success"), description: t("companies.memberUpdated") });
    } catch (error) {
      toast({
        title: t("common.error"),
        description: getErrorMessage(error, t("common.updateError")),
        variant: "destructive",
      });
    }
  };

  const handleConfirmDeleteMember = async () => {
    if (!deleteMemberTarget) return;
    try {
      await removeMember(deleteMemberTarget.id);
      toast({ title: t("common.success"), description: t("companies.memberRemoved") });
    } catch (error) {
      toast({
        title: t("common.error"),
        description: getErrorMessage(error, t("common.deleteError")),
        variant: "destructive",
      });
    } finally {
      setDeleteMemberTarget(null);
    }
  };

  const quotaMeters = [
    {
      label: t("nav.vehicles"),
      current: vehicleCount,
      limit: currentPlan.max_vehicles,
    },
    {
      label: t("nav.drivers"),
      current: driverCount,
      limit: currentPlan.max_drivers,
    },
    {
      label: t("companies.membersCount"),
      current: activeCompanyMembers.length,
      limit: currentPlan.max_users,
    },
    {
      label: t("companies.companiesCount"),
      current: companies.length,
      limit: currentPlan.max_companies,
    },
  ];

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("nav.companies")}
        description={t("seo.companies")}
        path="/companies"
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <Building2 className="h-7 w-7 text-primary" />
            {t("companies.title")}
          </h1>
          <p className="text-muted-foreground">{t("companies.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => navigate("/plans")} className="gap-2">
            <CreditCard className="h-4 w-4" />
            {t("companies.viewPlans")}
          </Button>
          <Button onClick={openCreateDialog} className="gap-2">
            <Plus className="h-4 w-4" />
            {t("companies.createCompany")}
          </Button>
        </div>
      </div>

      {!backendSynced && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <Info className="h-4 w-4 mt-0.5 shrink-0" />
          <p>{t("companies.localModeNotice")}</p>
        </div>
      )}

      {/* Active Workspace & Plan Quotas */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              {activeCompany ? activeCompany.name : t("companies.personalWorkspaceTitle")}
              <Badge variant={activeCompany?.status === "suspended" ? "destructive" : "default"}>
                {activeCompany ? t(`companies.status_${activeCompany.status}`) : t("companies.soloMode")}
              </Badge>
              <Badge variant="outline">{currentPlan.name}</Badge>
            </CardTitle>
            <CardDescription>
              {activeCompany
                ? [activeCompany.legal_name, activeCompany.rccm, activeCompany.ncc]
                    .filter(Boolean)
                    .join(" • ") || t("companies.activeCompanyDesc")
                : t("companies.personalWorkspaceDesc")}
            </CardDescription>
          </div>
          {activeCompany && canManageActiveCompany && (
            <Button variant="outline" size="sm" onClick={() => openEditDialog(activeCompany)} className="gap-2">
              <Edit className="h-4 w-4" />
              {t("common.edit")}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {quotaMeters.map((item) => {
              const pct = computeUsagePercent(item.limit, item.current);
              const exceeded = isQuotaExceeded(item.limit, item.current);
              return (
                <div key={item.label} className="rounded-lg border border-border p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className={exceeded ? "text-destructive font-semibold" : "text-foreground"}>
                      {item.current} / {item.limit === null ? t("plans.unlimited") : item.limit}
                    </span>
                  </div>
                  <Progress value={item.limit === null ? 15 : pct} className="h-2" />
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Companies Directory */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("companies.directoryTitle")}</CardTitle>
          <CardDescription>{t("companies.directoryDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {companies.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 px-4 text-center space-y-3">
              <Building2 className="h-10 w-10 text-muted-foreground" />
              <div className="space-y-1">
                <p className="font-medium text-foreground">{t("companies.noCompanies")}</p>
                <p className="text-sm text-muted-foreground max-w-md">
                  {t("companies.noCompaniesHint")}
                </p>
              </div>
              <Button onClick={openCreateDialog} className="gap-2">
                <Plus className="h-4 w-4" />
                {t("companies.createFirstCompany")}
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {companies.map((company) => {
                const isActive = company.id === activeCompanyId;
                const companyPlan = plans.find((p) => p.code === company.plan_code);
                const canEdit =
                  isGlobalAdmin ||
                  company.owner_user_id === user?.id ||
                  (isActive && can("company.manage"));
                return (
                  <div
                    key={company.id}
                    className={`flex flex-col justify-between rounded-lg border p-4 transition-colors ${
                      isActive
                        ? "border-primary bg-primary/5"
                        : "border-border bg-card hover:border-primary/40"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-foreground">{company.name}</h3>
                          {company.legal_name && (
                            <p className="text-xs text-muted-foreground">{company.legal_name}</p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <Badge variant={company.status === "suspended" ? "destructive" : "secondary"}>
                            {t(`companies.status_${company.status}`)}
                          </Badge>
                          <Badge variant="outline" className="text-[11px]">
                            {companyPlan?.name ?? company.plan_code}
                          </Badge>
                        </div>
                      </div>
                      <div className="text-xs text-muted-foreground space-y-0.5">
                        {company.email && <p>{company.email}</p>}
                        {company.phone && <p>{company.phone}</p>}
                        {(company.rccm || company.ncc) && (
                          <p>
                            {[company.rccm ? `RCCM: ${company.rccm}` : "", company.ncc ? `NCC: ${company.ncc}` : ""]
                              .filter(Boolean)
                              .join(" • ")}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                      {isActive ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t("companies.activeSpace")}
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => switchCompany(company.id)}
                        >
                          {t("companies.activateSpace")}
                        </Button>
                      )}
                      {canEdit && (
                        <div className="flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={t("common.edit")}
                            onClick={() => openEditDialog(company)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={t("common.delete")}
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleteCompanyTarget(company)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Team & Access Levels */}
      {activeCompany && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-primary" />
              {t("companies.teamTitle", { name: activeCompany.name })}
            </CardTitle>
            <CardDescription>{t("companies.teamDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {canManageMembers && (
              <div className="space-y-3">
                <form
                  onSubmit={handleInviteMember}
                  className="grid gap-3 rounded-lg border border-border bg-muted/30 p-4 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-6 space-y-1.5">
                    <Label htmlFor="member-email">{t("companies.memberEmail")}</Label>
                    <Input
                      id="member-email"
                      type="email"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      placeholder="collaborateur@exemple.com"
                      disabled={!backendSynced || savingMember}
                      required
                    />
                  </div>
                  <div className="sm:col-span-4 space-y-1.5">
                    <Label>{t("companies.memberRole")}</Label>
                    <Select
                      value={memberRole}
                      onValueChange={(val) => setMemberRole(val as CompanyMemberRole)}
                      disabled={!backendSynced || savingMember}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {assignableMemberRoles.map((role) => (
                          <SelectItem key={role} value={role}>
                            {t(ROLE_DEFINITIONS[role].labelKey)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-2">
                    <Button
                      type="submit"
                      disabled={savingMember || !backendSynced || userQuotaReached}
                      className="w-full gap-2"
                    >
                      <UserPlus className="h-4 w-4" />
                      {t("companies.sendInvite")}
                    </Button>
                  </div>
                </form>

                {!backendSynced && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {t("companies.inviteRequiresSync")}
                  </p>
                )}

                {latestInviteUrl && (
                  <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1 min-w-0">
                      <p className="font-medium text-foreground">{t("companies.inviteLinkReady")}</p>
                      <p className="truncate font-mono text-muted-foreground">{latestInviteUrl}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleCopyInviteUrl()}
                      className="gap-1.5 shrink-0"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {t("companies.copyLink")}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {activeCompanyMembers.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                {t("companies.noMembers")}
              </p>
            ) : (
              <div className="space-y-2">
                {activeCompanyMembers.map((member) => {
                  const roleMeta = ROLE_DEFINITIONS[member.role];
                  const isSelf =
                    member.user_id === user?.id ||
                    (user?.email &&
                      member.invited_email?.toLowerCase() === user.email.toLowerCase());
                  const editable =
                    canManageMembers &&
                    !isSelf &&
                    (isGlobalAdmin || canManageRole(effectiveRole, member.role));

                  return (
                    <div
                      key={member.id}
                      className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-sm text-foreground">
                            {member.invited_email || member.user_id}
                          </span>
                          {isSelf && (
                            <Badge variant="outline" className="text-[10px]">
                              {t("companies.youBadge")}
                            </Badge>
                          )}
                          <Badge variant={roleMeta.badgeTone}>{t(roleMeta.labelKey)}</Badge>
                          <Badge
                            variant={
                              member.status === "suspended"
                                ? "destructive"
                                : member.status === "invited"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {t(`companies.memberStatus_${member.status}`)}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{t(roleMeta.descKey)}</p>
                      </div>

                      {editable && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value={member.role}
                            onValueChange={(val) =>
                              void handleUpdateMemberRole(member, val as CompanyMemberRole)
                            }
                          >
                            <SelectTrigger className="w-36 h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {assignableMemberRoles.map((r) => (
                                <SelectItem key={r} value={r} className="text-xs">
                                  {t(ROLE_DEFINITIONS[r].labelKey)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Select
                            value={member.status}
                            onValueChange={(val) =>
                              void handleUpdateMemberStatus(
                                member,
                                val as "active" | "invited" | "suspended"
                              )
                            }
                          >
                            <SelectTrigger className="w-32 h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="active" className="text-xs">
                                {t("companies.memberStatus_active")}
                              </SelectItem>
                              <SelectItem value="invited" className="text-xs">
                                {t("companies.memberStatus_invited")}
                              </SelectItem>
                              <SelectItem value="suspended" className="text-xs">
                                {t("companies.memberStatus_suspended")}
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            aria-label={t("common.delete")}
                            onClick={() => setDeleteMemberTarget(member)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {canManageMembers && activeCompanyInvitations.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border">
                <h4 className="text-sm font-medium text-foreground flex items-center gap-2">
                  <Mail className="h-4 w-4 text-primary" />
                  {t("companies.invitationsTitle")}
                </h4>
                <div className="space-y-2">
                  {activeCompanyInvitations.map((inv) => {
                    const roleMeta = ROLE_DEFINITIONS[inv.role];
                    const canRevoke =
                      inv.status === "pending" &&
                      (isGlobalAdmin || canManageRole(effectiveRole, inv.role));
                    return (
                      <div
                        key={inv.id}
                        className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-foreground">{inv.email}</span>
                            <Badge variant={roleMeta.badgeTone}>{t(roleMeta.labelKey)}</Badge>
                            <Badge
                              variant={
                                inv.status === "revoked" || inv.status === "expired"
                                  ? "destructive"
                                  : inv.status === "accepted"
                                    ? "default"
                                    : "secondary"
                              }
                            >
                              {t(`companies.inviteStatus_${inv.status}`)}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {t("companies.inviteExpiresAt", {
                              date: new Date(inv.expires_at).toLocaleDateString("fr-FR"),
                            })}
                          </p>
                        </div>
                        {canRevoke && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleRevokeInvitation(inv)}
                            className="gap-1.5 text-destructive hover:text-destructive self-start sm:self-center"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            {t("companies.revokeInvite")}
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Role Hierarchy & Permissions Reference */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Shield className="h-5 w-5 text-primary" />
            {t("companies.rolesReferenceTitle")}
          </CardTitle>
          <CardDescription>{t("companies.rolesReferenceDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {COMPANY_MEMBER_ROLES.map((role) => {
              const def = ROLE_DEFINITIONS[role];
              return (
                <div key={role} className="rounded-lg border border-border p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge variant={def.badgeTone}>{t(def.labelKey)}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {t("companies.levelLabel", { level: def.level })}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{t(def.descKey)}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {def.permissions.slice(0, 6).map((perm) => (
                      <span
                        key={perm}
                        className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                      >
                        {t(`admin.perm_${perm.replace(".", "_")}`)}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Create / Edit Company Dialog */}
      <Dialog open={companyDialogOpen} onOpenChange={setCompanyDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingCompany ? t("companies.editCompany") : t("companies.createCompany")}
            </DialogTitle>
            <DialogDescription>{t("companies.dialogDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCompany} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="company-name">{t("companies.companyName")} *</Label>
                <Input
                  id="company-name"
                  value={companyForm.name}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="VTC Express Abidjan"
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="company-legal">{t("companies.legalName")}</Label>
                <Input
                  id="company-legal"
                  value={companyForm.legal_name}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, legal_name: e.target.value }))}
                  placeholder="SARL VTC Express"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-rccm">RCCM</Label>
                <Input
                  id="company-rccm"
                  value={companyForm.rccm}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, rccm: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-ncc">NCC</Label>
                <Input
                  id="company-ncc"
                  value={companyForm.ncc}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, ncc: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-email">{t("drivers.email")}</Label>
                <Input
                  id="company-email"
                  type="email"
                  value={companyForm.email}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-phone">{t("drivers.phone")}</Label>
                <Input
                  id="company-phone"
                  value={companyForm.phone}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, phone: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="company-address">{t("companies.address")}</Label>
                <Input
                  id="company-address"
                  value={companyForm.address}
                  onChange={(e) => setCompanyForm((f) => ({ ...f, address: e.target.value }))}
                />
              </div>
              {isGlobalAdmin && (
                <>
                  <div className="space-y-1.5">
                    <Label>{t("plans.planLabel")}</Label>
                    <Select
                      value={companyForm.plan_code}
                      onValueChange={(val) => setCompanyForm((f) => ({ ...f, plan_code: val }))}
                    >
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
                    <Select
                      value={companyForm.status}
                      onValueChange={(val) =>
                        setCompanyForm((f) => ({
                          ...f,
                          status: val as "active" | "suspended",
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">{t("companies.status_active")}</SelectItem>
                        <SelectItem value="suspended">{t("companies.status_suspended")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCompanyDialogOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={savingCompany}>
                {savingCompany ? t("common.loading") : t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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

      {/* Delete Member Confirmation */}
      <AlertDialog
        open={Boolean(deleteMemberTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteMemberTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("companies.removeMemberTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("companies.removeMemberDesc", {
                email: deleteMemberTarget?.invited_email ?? "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeleteMember}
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

export default Companies;
