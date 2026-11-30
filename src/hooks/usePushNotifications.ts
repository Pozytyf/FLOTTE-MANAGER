import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useAlerts } from "@/hooks/useAlerts";

const NOTIFICATION_COOLDOWN_KEY = "vtc_notification_cooldown";
const COOLDOWN_MS = 8 * 60 * 60 * 1000; // 8 hours

export const usePushNotifications = () => {
  const { alerts } = useAlerts();
  const { t } = useTranslation();
  const hasNotified = useRef(false);

  useEffect(() => {
    if (hasNotified.current) return;
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    if (alerts.length === 0) return;

    // Check cooldown
    const lastNotified = localStorage.getItem(NOTIFICATION_COOLDOWN_KEY);
    if (lastNotified && Date.now() - parseInt(lastNotified) < COOLDOWN_MS) return;

    hasNotified.current = true;

    // Group alerts by severity
    const errorAlerts = alerts.filter(a => a.severity === "error");
    const warningAlerts = alerts.filter(a => a.severity === "warning");

    if (errorAlerts.length > 0) {
      const body = errorAlerts.slice(0, 3).map(a => `⚠️ ${a.title}: ${a.message}`).join("\n");
      new Notification(t("notifications.urgentTitle"), {
        body,
        icon: "/pwa-192x192.png",
        tag: "vtc-urgent-alerts",
      });
    } else if (warningAlerts.length > 0) {
      const body = warningAlerts.slice(0, 3).map(a => `🔔 ${a.title}: ${a.message}`).join("\n");
      new Notification(t("notifications.reminderTitle"), {
        body,
        icon: "/pwa-192x192.png",
        tag: "vtc-warning-alerts",
      });
    }

    localStorage.setItem(NOTIFICATION_COOLDOWN_KEY, Date.now().toString());
  }, [alerts, t]);
};