import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useAlerts } from "@/hooks/useAlerts";
import { useAuth } from "@/lib/auth";

const NOTIFICATION_COOLDOWN_PREFIX = "vtc_notification_cooldown_";
const COOLDOWN_MS = 8 * 60 * 60 * 1000; // 8 hours

export const usePushNotifications = () => {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { alerts } = useAlerts();
  const { t } = useTranslation();
  const notifiedUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!userId || notifiedUserId.current === userId) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;

    // Cooldown belongs to the account, not to the browser profile.
    const cooldownKey = `${NOTIFICATION_COOLDOWN_PREFIX}${userId}`;
    const lastNotified = Number(localStorage.getItem(cooldownKey) ?? 0);
    if (Number.isFinite(lastNotified) && lastNotified > 0 && Date.now() - lastNotified < COOLDOWN_MS) return;

    const errorAlerts = alerts.filter((alert) => alert.severity === "error");
    const warningAlerts = alerts.filter((alert) => alert.severity === "warning");
    if (errorAlerts.length === 0 && warningAlerts.length === 0) return;

    const urgent = errorAlerts.length > 0;
    const selected = urgent ? errorAlerts : warningAlerts;
    const body = selected
      .slice(0, 3)
      .map((alert) => `${urgent ? "⚠️" : "🔔"} ${alert.title}: ${alert.message}`)
      .join("\n");

    try {
      new Notification(
        t(urgent ? "notifications.urgentTitle" : "notifications.reminderTitle"),
        {
          body,
          icon: "/pwa-192x192.png",
          tag: urgent ? `vtc-urgent-alerts-${userId}` : `vtc-warning-alerts-${userId}`,
        },
      );
      localStorage.setItem(cooldownKey, Date.now().toString());
      notifiedUserId.current = userId;
    } catch (error) {
      console.error("Unable to display browser notification:", error);
    }
  }, [alerts, t, userId]);
};
