import type { Alert } from "./alerts";

export const PUSH_COOLDOWN_MS = 8 * 60 * 60 * 1000;
export const pushCooldownKey = (userId: string) => `vtc_notification_cooldown_${userId}`;

export type PushDecision =
  | { send: false; reason: "unsupported" | "disabled" | "permission_not_granted" | "no_alerts" | "cooldown" }
  | { send: true; title: string; body: string; tag: string };

export function decidePush(input: {
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  pushEnabled: boolean;
  alerts: Alert[];
  lastNotifiedAt: number | null;
  now: number;
}): PushDecision {
  if (!input.supported) return { send: false, reason: "unsupported" };
  if (!input.pushEnabled) return { send: false, reason: "disabled" };
  if (input.permission !== "granted") return { send: false, reason: "permission_not_granted" };
  if (input.alerts.length === 0) return { send: false, reason: "no_alerts" };
  if (input.lastNotifiedAt !== null && input.now - input.lastNotifiedAt < PUSH_COOLDOWN_MS) {
    return { send: false, reason: "cooldown" };
  }
  const errors = input.alerts.filter((a) => a.severity === "error");
  if (errors.length > 0) {
    return {
      send: true,
      title: "VTC Manager - Alertes urgentes",
      body: errors.slice(0, 3).map((a) => `⚠️ ${a.title}: ${a.message}`).join("\n"),
      tag: "vtc-urgent-alerts",
    };
  }
  return {
    send: true,
    title: "VTC Manager - Rappels",
    body: input.alerts.slice(0, 3).map((a) => `🔔 ${a.title}: ${a.message}`).join("\n"),
    tag: "vtc-warning-alerts",
  };
}
