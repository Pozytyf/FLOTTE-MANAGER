import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { triggerAlertsRefresh } from "@/hooks/useAlerts";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  User,
  Camera,
  Bell,
  Save,
  Loader2,
  Globe,
  Mail,
  Send,
  ExternalLink,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LanguageSelector } from "@/components/LanguageSelector";
import { useTranslation } from "react-i18next";
import { PageSEO } from "@/components/PageSEO";
import { validateAvatarUpload } from "@/lib/uploadSecurity";
import {
  isValidE164Phone,
  isValidEmailAddress,
  normalizePhoneNumber,
} from "@/lib/security";
import {
  getPushEnvironmentStatus,
  requestBrowserPushPermission,
  showBrowserNotification,
  type PushEnvironmentStatus,
} from "@/lib/pushPermissions";

interface Profile {
  id: string;
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
}

interface AlertSettings {
  oil_change_alert_days: number;
  insurance_alert_days: number;
  inspection_alert_days: number;
  license_alert_days: number;
  push_enabled: boolean;
}

interface NotificationPreferences {
  email_enabled: boolean;
  notification_email: string;
  whatsapp_enabled: boolean;
  whatsapp_number: string;
  notify_income: boolean;
  notify_payment_reminder: boolean;
  notify_payment_late: boolean;
  notify_documents: boolean;
  notify_insurance: boolean;
  notify_inspection: boolean;
  notify_oil_change: boolean;
  notify_recurring: boolean;
  payment_frequency: "daily" | "weekly";
  payment_weekday: number;
  recurring_reminder_days: number;
}

const DEFAULT_NOTIF_PREFS: NotificationPreferences = {
  email_enabled: false,
  notification_email: "",
  whatsapp_enabled: false,
  whatsapp_number: "",
  notify_income: true,
  notify_payment_reminder: true,
  notify_payment_late: true,
  notify_documents: true,
  notify_insurance: true,
  notify_inspection: true,
  notify_oil_change: true,
  notify_recurring: true,
  payment_frequency: "weekly",
  payment_weekday: 1,
  recurring_reminder_days: 3,
};

const Settings = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingNotif, setSavingNotif] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [alertSettings, setAlertSettings] = useState<AlertSettings>({
    oil_change_alert_days: 7,
    insurance_alert_days: 30,
    inspection_alert_days: 30,
    license_alert_days: 30,
    push_enabled: false,
  });
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIF_PREFS);
  const [formData, setFormData] = useState({
    first_name: "",
    last_name: "",
  });
  const [pushStatus, setPushStatus] = useState<PushEnvironmentStatus>(() =>
    getPushEnvironmentStatus()
  );

  const refreshPushStatus = useCallback(() => {
    setPushStatus(getPushEnvironmentStatus());
  }, []);

  useEffect(() => {
    refreshPushStatus();
    const handleFocus = () => refreshPushStatus();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") refreshPushStatus();
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshPushStatus]);

  const fetchData = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    const [{ data: profileData }, { data: alertData }, { data: notifData }] =
      await Promise.all([
        supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
        supabase.from("user_alert_settings").select("*").eq("user_id", user.id).maybeSingle(),
        supabase.from("notification_preferences").select("*").eq("user_id", user.id).maybeSingle(),
      ]);

    if (profileData) {
      setProfile(profileData);
      setFormData({
        first_name: profileData.first_name || "",
        last_name: profileData.last_name || "",
      });
    }

    if (alertData) {
      setAlertSettings({
        oil_change_alert_days: alertData.oil_change_alert_days ?? 7,
        insurance_alert_days: alertData.insurance_alert_days ?? 30,
        inspection_alert_days: alertData.inspection_alert_days ?? 30,
        license_alert_days: alertData.license_alert_days ?? 30,
        push_enabled: alertData.push_enabled ?? false,
      });
    }

    if (notifData) {
      setNotifPrefs({
        email_enabled: notifData.email_enabled,
        notification_email: notifData.notification_email || "",
        whatsapp_enabled: notifData.whatsapp_enabled,
        whatsapp_number: notifData.whatsapp_number || "",
        notify_income: notifData.notify_income,
        notify_payment_reminder: notifData.notify_payment_reminder,
        notify_payment_late: notifData.notify_payment_late,
        notify_documents: notifData.notify_documents,
        notify_insurance: notifData.notify_insurance,
        notify_inspection: notifData.notify_inspection,
        notify_oil_change: notifData.notify_oil_change,
        notify_recurring: notifData.notify_recurring,
        payment_frequency: notifData.payment_frequency === "daily" ? "daily" : "weekly",
        payment_weekday: notifData.payment_weekday ?? 1,
        recurring_reminder_days: notifData.recurring_reminder_days ?? 3,
      });
    }

    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (user) {
      void fetchData();
    } else {
      setLoading(false);
    }
  }, [user, fetchData]);

  const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !user) return;

    const validation = validateAvatarUpload(file);
    if (!validation.ok) {
      toast({
        title: t("common.error"),
        description:
          "reason" in validation && validation.reason === "too_large"
            ? t("settings.imageTooLarge")
            : t("settings.invalidImage"),
        variant: "destructive",
      });
      event.target.value = "";
      return;
    }

    setUploading(true);
    try {
      const filePath = `${user.id}/avatar.${validation.ext}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, file, { upsert: true });
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(filePath);
      const avatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: avatarUrl })
        .eq("user_id", user.id);
      if (updateError) throw updateError;

      setProfile((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : null));
      toast({ title: t("common.success"), description: t("settings.avatarUpdated") });
    } catch (error: unknown) {
      console.error("Upload error:", error);
      toast({ title: t("common.error"), description: t("settings.avatarUploadError"), variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          first_name: formData.first_name || null,
          last_name: formData.last_name || null,
        })
        .eq("user_id", user.id);
      if (error) throw error;
      toast({ title: t("common.success"), description: t("settings.profileSaved") });
    } catch (error: unknown) {
      console.error("Save error:", error);
      toast({ title: t("common.error"), description: t("settings.profileSaveError"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAlertSettings = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("user_alert_settings")
        .upsert(
          {
            user_id: user.id,
            ...alertSettings,
          },
          { onConflict: "user_id" }
        );
      if (error) throw error;
      triggerAlertsRefresh();
      toast({ title: t("common.success"), description: t("settings.alertsSaved") });
    } catch (error: unknown) {
      console.error("Save error:", error);
      toast({ title: t("common.error"), description: t("settings.alertsSaveError"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const validateAndSaveNotifPrefs = async (): Promise<boolean> => {
    if (!user) return false;

    const trimmedEmail = notifPrefs.notification_email.trim();
    if (trimmedEmail && !isValidEmailAddress(trimmedEmail)) {
      toast({
        title: t("common.error"),
        description: t("settings.invalidNotifEmail"),
        variant: "destructive",
      });
      return false;
    }

    const rawPhone = notifPrefs.whatsapp_number.trim();
    const normalizedPhone = rawPhone ? normalizePhoneNumber(rawPhone) : "";
    if (normalizedPhone && !isValidE164Phone(normalizedPhone)) {
      toast({
        title: t("common.error"),
        description: t("settings.invalidWhatsapp"),
        variant: "destructive",
      });
      return false;
    }

    setSavingNotif(true);
    try {
      const { error } = await supabase.from("notification_preferences").upsert(
        {
          user_id: user.id,
          email_enabled: notifPrefs.email_enabled,
          notification_email: trimmedEmail || null,
          whatsapp_enabled: notifPrefs.whatsapp_enabled,
          whatsapp_number: normalizedPhone || null,
          notify_income: notifPrefs.notify_income,
          notify_payment_reminder: notifPrefs.notify_payment_reminder,
          notify_payment_late: notifPrefs.notify_payment_late,
          notify_documents: notifPrefs.notify_documents,
          notify_insurance: notifPrefs.notify_insurance,
          notify_inspection: notifPrefs.notify_inspection,
          notify_oil_change: notifPrefs.notify_oil_change,
          notify_recurring: notifPrefs.notify_recurring,
          payment_frequency: notifPrefs.payment_frequency,
          payment_weekday: notifPrefs.payment_weekday,
          recurring_reminder_days: notifPrefs.recurring_reminder_days,
        },
        { onConflict: "user_id" }
      );
      if (error) throw error;
      if (normalizedPhone !== notifPrefs.whatsapp_number) {
        setNotifPrefs((prev) => ({ ...prev, whatsapp_number: normalizedPhone }));
      }
      toast({ title: t("common.success"), description: t("settings.notifSaved") });
      return true;
    } catch (error: unknown) {
      console.error("Save notification preferences error:", error);
      toast({
        title: t("common.error"),
        description: error instanceof Error ? error.message : t("common.error"),
        variant: "destructive",
      });
      return false;
    } finally {
      setSavingNotif(false);
    }
  };

  const handleSaveNotifPrefs = async () => {
    await validateAndSaveNotifPrefs();
  };

  const handleSendTestEmail = async () => {
    if (!user) return;
    setSendingTest(true);
    try {
      const saved = await validateAndSaveNotifPrefs();
      if (!saved) return;
      const { data, error } = await supabase.functions.invoke("send-notifications", {
        body: { mode: "test" },
      });
      if (error) throw error;
      const result = (data ?? {}) as { email?: string; whatsapp?: string };
      if (result.email === "sent" || result.whatsapp === "sent") {
        toast({ title: t("common.success"), description: t("settings.testSent") });
      } else {
        toast({
          title: t("settings.testFailed"),
          description: `Email: ${result.email || t("settings.channelDisabled")}`,
          variant: "destructive",
        });
      }
    } catch (error: unknown) {
      console.error("Test notification error:", error);
      toast({
        title: t("settings.testFailed"),
        description: error instanceof Error ? error.message : t("settings.testFailed"),
        variant: "destructive",
      });
    } finally {
      setSendingTest(false);
    }
  };

  const persistPushEnabled = async (enabled: boolean) => {
    const nextSettings = { ...alertSettings, push_enabled: enabled };
    setAlertSettings(nextSettings);
    if (!user) return;
    const { error } = await supabase
      .from("user_alert_settings")
      .upsert(
        {
          user_id: user.id,
          ...nextSettings,
        },
        { onConflict: "user_id" }
      );
    if (!error) {
      triggerAlertsRefresh();
    }
  };

  const requestPushPermission = async () => {
    const result = await requestBrowserPushPermission();
    refreshPushStatus();

    if (result.ok) {
      await persistPushEnabled(true);
      toast({ title: t("common.success"), description: t("notifications.enabled") });
      return;
    }

    if (result.reason === "unsupported") {
      toast({
        title: t("settings.notSupportedTitle"),
        description: t("notifications.notSupported"),
        variant: "destructive",
      });
    } else if (result.reason === "iframe_blocked") {
      toast({
        title: t("settings.deniedTitle"),
        description: t("notifications.iframeBlocked"),
        variant: "destructive",
      });
    } else if (result.reason === "dismissed") {
      toast({
        title: t("settings.deniedTitle"),
        description: t("notifications.dismissed"),
        variant: "destructive",
      });
    } else {
      toast({
        title: t("settings.deniedTitle"),
        description: t("notifications.denied"),
        variant: "destructive",
      });
    }
  };

  const handleRecheckPushPermission = async () => {
    const status = getPushEnvironmentStatus();
    setPushStatus(status);
    if (status.permission === "granted") {
      await persistPushEnabled(true);
      toast({ title: t("common.success"), description: t("notifications.enabled") });
    } else if (status.permission === "default") {
      await requestPushPermission();
    } else {
      toast({
        title: t("settings.deniedTitle"),
        description: status.inIframe
          ? t("notifications.iframeBlocked")
          : t("notifications.denied"),
        variant: "destructive",
      });
    }
  };

  const handleTestPushNotification = async () => {
    const sent = await showBrowserNotification(t("notifications.testPushTitle"), {
      body: t("notifications.testPushBody"),
      icon: "/pwa-192x192.png",
      tag: "vtc-test-notification",
    });
    if (sent) {
      toast({ title: t("common.success"), description: t("notifications.enabled") });
    } else {
      toast({
        title: t("common.error"),
        description: t("notifications.testPushFailed"),
        variant: "destructive",
      });
    }
  };

  const getInitials = () => {
    const first = formData.first_name?.charAt(0) || "";
    const last = formData.last_name?.charAt(0) || "";
    return (first + last).toUpperCase() || "U";
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  const topicItems: { key: keyof NotificationPreferences; label: string }[] = [
    { key: "notify_income", label: t("settings.topicIncome") },
    { key: "notify_payment_reminder", label: t("settings.topicPaymentReminder") },
    { key: "notify_payment_late", label: t("settings.topicPaymentLate") },
    { key: "notify_documents", label: t("settings.topicDocuments") },
    { key: "notify_insurance", label: t("settings.topicInsurance") },
    { key: "notify_inspection", label: t("settings.topicInspection") },
    { key: "notify_oil_change", label: t("settings.topicOilChange") },
    { key: "notify_recurring", label: t("settings.topicRecurring") },
  ];

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("settings.title")}
        description={t("seo.settings")}
        path="/settings"
      />
      <div>
        <h1 className="text-3xl font-bold text-foreground">{t("settings.title")}</h1>
        <p className="text-muted-foreground">{t("settings.subtitle")}</p>
      </div>

      {/* Profile Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            {t("settings.personalInfo")}
          </CardTitle>
          <CardDescription>{t("settings.personalInfoDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center gap-6">
            <div className="relative">
              <Avatar className="h-24 w-24">
                <AvatarImage src={profile?.avatar_url || undefined} />
                <AvatarFallback className="text-2xl bg-primary text-primary-foreground">
                  {getInitials()}
                </AvatarFallback>
              </Avatar>
              <label
                htmlFor="avatar-upload"
                className="absolute bottom-0 right-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                <input
                  id="avatar-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  className="hidden"
                  onChange={handleAvatarUpload}
                  disabled={uploading}
                />
              </label>
            </div>
            <div className="space-y-1">
              <p className="font-medium">{t("settings.profilePhoto")}</p>
              <p className="text-sm text-muted-foreground">{t("settings.photoFormat")}</p>
            </div>
          </div>

          <Separator />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="first_name">{t("settings.firstName")}</Label>
              <Input
                id="first_name"
                placeholder={t("settings.firstName")}
                value={formData.first_name}
                onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="last_name">{t("settings.lastName")}</Label>
              <Input
                id="last_name"
                placeholder={t("settings.lastName")}
                value={formData.last_name}
                onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("settings.email")}</Label>
            <Input value={user?.email || ""} disabled className="bg-muted" />
            <p className="text-xs text-muted-foreground">{t("settings.emailReadOnly")}</p>
          </div>

          <Button onClick={handleSaveProfile} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {t("settings.saveProfile")}
          </Button>
        </CardContent>
      </Card>

      {/* Alert Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            {t("settings.alertSettings")}
          </CardTitle>
          <CardDescription>{t("settings.alertSettingsDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Label>{t("settings.pushNotifications")}</Label>
                  {pushStatus.permission === "granted" && (
                    <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="mr-1 h-3 w-3" />
                      {t("notifications.statusGranted")}
                    </Badge>
                  )}
                  {pushStatus.permission === "denied" && (
                    <Badge variant="destructive">
                      {t("notifications.statusDenied")}
                    </Badge>
                  )}
                  {pushStatus.permission === "default" && (
                    <Badge variant="secondary">
                      {t("notifications.statusDefault")}
                    </Badge>
                  )}
                  {pushStatus.permission === "unsupported" && (
                    <Badge variant="secondary">
                      {t("notifications.statusUnsupported")}
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">{t("settings.pushNotificationsDesc")}</p>
              </div>
              <Switch
                checked={alertSettings.push_enabled && pushStatus.permission === "granted"}
                disabled={!pushStatus.supported}
                onCheckedChange={(checked) => {
                  if (checked) {
                    void requestPushPermission();
                  } else {
                    void persistPushEnabled(false);
                  }
                }}
              />
            </div>

            {pushStatus.permission === "granted" && alertSettings.push_enabled && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleTestPushNotification()}
                >
                  <Bell className="mr-2 h-3.5 w-3.5" />
                  {t("notifications.testPush")}
                </Button>
              </div>
            )}

            {(!pushStatus.supported || pushStatus.permission === "denied" || (pushStatus.inIframe && pushStatus.permission !== "granted")) && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-foreground">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-2">
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {!pushStatus.supported
                        ? t("notifications.unsupportedHint")
                        : pushStatus.inIframe
                          ? t("notifications.iframeHint")
                          : t("notifications.browserBlockedHint")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("notifications.emailAlternativeHint")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {pushStatus.inIframe && typeof window !== "undefined" && (
                        <Button asChild variant="outline" size="sm">
                          <a
                            href={window.location.href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink className="mr-2 h-3.5 w-3.5" />
                            {t("notifications.openInNewTab")}
                          </a>
                        </Button>
                      )}
                      {pushStatus.supported && !pushStatus.inIframe && pushStatus.permission === "denied" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleRecheckPushPermission()}
                        >
                          <RefreshCw className="mr-2 h-3.5 w-3.5" />
                          {t("notifications.recheckPermission")}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <Separator />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="oil_days">{t("settings.oilChangeAlert")}</Label>
              <Input
                id="oil_days"
                type="number"
                min={1}
                max={365}
                value={alertSettings.oil_change_alert_days}
                onChange={(e) =>
                  setAlertSettings({
                    ...alertSettings,
                    oil_change_alert_days: parseInt(e.target.value, 10) || 7,
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="insurance_days">{t("settings.insuranceAlert")}</Label>
              <Input
                id="insurance_days"
                type="number"
                min={1}
                max={365}
                value={alertSettings.insurance_alert_days}
                onChange={(e) =>
                  setAlertSettings({
                    ...alertSettings,
                    insurance_alert_days: parseInt(e.target.value, 10) || 30,
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inspection_days">{t("settings.inspectionAlert")}</Label>
              <Input
                id="inspection_days"
                type="number"
                min={1}
                max={365}
                value={alertSettings.inspection_alert_days}
                onChange={(e) =>
                  setAlertSettings({
                    ...alertSettings,
                    inspection_alert_days: parseInt(e.target.value, 10) || 30,
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="license_days">{t("settings.licenseAlert")}</Label>
              <Input
                id="license_days"
                type="number"
                min={1}
                max={365}
                value={alertSettings.license_alert_days}
                onChange={(e) =>
                  setAlertSettings({
                    ...alertSettings,
                    license_alert_days: parseInt(e.target.value, 10) || 30,
                  })
                }
              />
            </div>
          </div>

          <Button onClick={handleSaveAlertSettings} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {t("settings.saveAlertSettings")}
          </Button>
        </CardContent>
      </Card>

      {/* Notification Preferences Center (Email & WhatsApp) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" />
            {t("settings.notifTitle")}
          </CardTitle>
          <CardDescription>{t("settings.notifDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label>{t("settings.emailNotif")}</Label>
                <p className="text-sm text-muted-foreground">{t("settings.emailNotifDesc")}</p>
              </div>
              <Switch
                checked={notifPrefs.email_enabled}
                onCheckedChange={(checked) =>
                  setNotifPrefs((prev) => ({ ...prev, email_enabled: checked }))
                }
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="notif_email">{t("settings.notifEmailLabel")}</Label>
                <Input
                  id="notif_email"
                  type="email"
                  placeholder={user?.email || "votre@email.com"}
                  value={notifPrefs.notification_email}
                  onChange={(e) =>
                    setNotifPrefs((prev) => ({ ...prev, notification_email: e.target.value }))
                  }
                />
                <p className="text-xs text-muted-foreground">{t("settings.notifEmailHint")}</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="whatsapp_number">{t("settings.whatsappLabel")}</Label>
                  <Switch
                    checked={notifPrefs.whatsapp_enabled}
                    onCheckedChange={(checked) =>
                      setNotifPrefs((prev) => ({ ...prev, whatsapp_enabled: checked }))
                    }
                  />
                </div>
                <Input
                  id="whatsapp_number"
                  type="tel"
                  placeholder="+2250700000000"
                  value={notifPrefs.whatsapp_number}
                  onChange={(e) =>
                    setNotifPrefs((prev) => ({ ...prev, whatsapp_number: e.target.value }))
                  }
                />
                <p className="text-xs text-muted-foreground">{t("settings.whatsappHint")}</p>
              </div>
            </div>
          </div>

          <Separator />

          <div className="space-y-3">
            <Label className="text-base">{t("settings.topics")}</Label>
            <div className="grid gap-3 sm:grid-cols-2">
              {topicItems.map((topic) => (
                <div
                  key={topic.key}
                  className="flex items-center justify-between rounded-lg border border-border p-3"
                >
                  <Label htmlFor={`topic-${topic.key}`} className="cursor-pointer text-sm">
                    {topic.label}
                  </Label>
                  <Switch
                    id={`topic-${topic.key}`}
                    checked={Boolean(notifPrefs[topic.key])}
                    onCheckedChange={(checked) =>
                      setNotifPrefs((prev) => ({ ...prev, [topic.key]: checked }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          <Separator />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label>{t("settings.paymentFrequency")}</Label>
              <Select
                value={notifPrefs.payment_frequency}
                onValueChange={(value) =>
                  setNotifPrefs((prev) => ({
                    ...prev,
                    payment_frequency: value === "daily" ? "daily" : "weekly",
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">{t("settings.freqDaily")}</SelectItem>
                  <SelectItem value="weekly">{t("settings.freqWeekly")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {notifPrefs.payment_frequency === "weekly" && (
              <div className="space-y-2">
                <Label>{t("settings.paymentWeekday")}</Label>
                <Select
                  value={String(notifPrefs.payment_weekday)}
                  onValueChange={(value) =>
                    setNotifPrefs((prev) => ({
                      ...prev,
                      payment_weekday: parseInt(value, 10) || 1,
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                      <SelectItem key={day} value={String(day)}>
                        {t(`settings.wd${day}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="recurring_reminder_days">
                {t("settings.recurringReminderDays")}
              </Label>
              <Input
                id="recurring_reminder_days"
                type="number"
                min={0}
                max={30}
                value={notifPrefs.recurring_reminder_days}
                onChange={(e) =>
                  setNotifPrefs((prev) => ({
                    ...prev,
                    recurring_reminder_days: Math.max(
                      0,
                      Math.min(30, parseInt(e.target.value, 10) || 0)
                    ),
                  }))
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button onClick={handleSaveNotifPrefs} disabled={savingNotif}>
              {savingNotif ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              {t("settings.saveNotif")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleSendTestEmail}
              disabled={sendingTest || (!notifPrefs.email_enabled && !notifPrefs.whatsapp_enabled)}
            >
              {sendingTest ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              {t("settings.sendTest")}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Language Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5" />
            {t("settings.language")}
          </CardTitle>
          <CardDescription>{t("settings.languageDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <LanguageSelector />
        </CardContent>
      </Card>
    </div>
  );
};

export default Settings;
