import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useAlerts } from "@/hooks/useAlerts";
import { showBrowserNotification } from "@/lib/pushPermissions";

const NOTIFICATION_COOLDOWN_KEY = "vtc_notification_cooldown";
const COOLDOWN_MS = 8 * 60 * 60 * 1000; // 8 hours

export const usePushNotifications = () => {
  const { alerts, pushEnabled, loading } = useAlerts();
  const { t } = useTranslation();
  const hasNotified = useRef(false);

  useEffect(() => {
    if (loading || !pushEnabled || hasNotified.current) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    if (alerts.length === 0) return;

    try {
      const lastNotified = localStorage.getItem(NOTIFICATION_COOLDOWN_KEY);
      if (lastNotified && Date.now() - parseInt(lastNotified, 10) < COOLDOWN_MS) return;
    } catch {
      // Ignore storage access restrictions
    }

    hasNotified.current = true;

    const errorAlerts = alerts.filter((a) => a.severity === "error");
    const warningAlerts = alerts.filter((a) => a.severity === "warning");

    if (errorAlerts.length > 0) {
      const body = errorAlerts.slice(0, 3).map((a) => `⚠️ ${a.title}: ${a.message}`).join("\n");
      void showBrowserNotification(t("notifications.urgentTitle"), {
        body,
        icon: "/pwa-192x192.png",
        tag: "vtc-urgent-alerts",
      });
    } else if (warningAlerts.length > 0) {
      const body = warningAlerts.slice(0, 3).map((a) => `🔔 ${a.title}: ${a.message}`).join("\n");
      void showBrowserNotification(t("notifications.reminderTitle"), {
        body,
        icon: "/pwa-192x192.png",
        tag: "vtc-warning-alerts",
      });
    }

    try {
      localStorage.setItem(NOTIFICATION_COOLDOWN_KEY, Date.now().toString());
    } catch {
      // Ignore storage write errors
    }
  }, [alerts, loading, pushEnabled, t]);
};