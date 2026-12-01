export type PushPermissionState = "granted" | "denied" | "default" | "unsupported";

export type PushRequestReason =
  | "granted"
  | "dismissed"
  | "iframe_blocked"
  | "browser_denied"
  | "unsupported";

export interface PushEnvironmentStatus {
  supported: boolean;
  permission: PushPermissionState;
  inIframe: boolean;
  standalone: boolean;
}

export interface PushPermissionResult {
  ok: boolean;
  permission: PushPermissionState;
  reason: PushRequestReason;
  inIframe: boolean;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const standaloneMatch = window.matchMedia?.("(display-mode: standalone)").matches === true;
    const iosStandalone =
      (window.navigator as Navigator & { standalone?: boolean })?.standalone === true;
    return standaloneMatch || iosStandalone;
  } catch {
    return false;
  }
}

export function getPushEnvironmentStatus(): PushEnvironmentStatus {
  const inIframe = isEmbeddedIframe();
  const standalone = isStandalonePwa();

  if (typeof window === "undefined" || typeof window.Notification === "undefined") {
    return {
      supported: false,
      permission: "unsupported",
      inIframe,
      standalone,
    };
  }

  return {
    supported: true,
    permission: window.Notification.permission,
    inIframe,
    standalone,
  };
}

export async function requestBrowserPushPermission(): Promise<PushPermissionResult> {
  const inIframe = isEmbeddedIframe();

  if (typeof window === "undefined" || typeof window.Notification === "undefined") {
    return {
      ok: false,
      permission: "unsupported",
      reason: "unsupported",
      inIframe,
    };
  }

  if (window.Notification.permission === "granted") {
    return {
      ok: true,
      permission: "granted",
      reason: "granted",
      inIframe,
    };
  }

  let permission: NotificationPermission = window.Notification.permission;
  try {
    permission = await window.Notification.requestPermission();
  } catch {
    const fallback = window.Notification.permission as NotificationPermission;
    permission = fallback === "granted" ? "granted" : "denied";
  }

  if (permission === "granted") {
    return {
      ok: true,
      permission: "granted",
      reason: "granted",
      inIframe,
    };
  }

  if (permission === "default") {
    return {
      ok: false,
      permission: "default",
      reason: "dismissed",
      inIframe,
    };
  }

  return {
    ok: false,
    permission: "denied",
    reason: inIframe ? "iframe_blocked" : "browser_denied",
    inIframe,
  };
}

export async function showBrowserNotification(
  title: string,
  options?: NotificationOptions
): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    typeof window.Notification === "undefined" ||
    window.Notification.permission !== "granted"
  ) {
    return false;
  }

  try {
    if ("serviceWorker" in navigator && typeof navigator.serviceWorker.getRegistration === "function") {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === "function") {
        await registration.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall back to direct Notification constructor below
  }

  try {
    new window.Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
