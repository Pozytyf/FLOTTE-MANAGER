import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPushEnvironmentStatus,
  requestBrowserPushPermission,
  showBrowserNotification,
} from "./pushPermissions";

describe("pushPermissions", () => {
  const originalWindow = globalThis.window;
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalWindow !== undefined) {
      vi.stubGlobal("window", originalWindow);
    }
    if (originalNavigator !== undefined) {
      vi.stubGlobal("navigator", originalNavigator);
    }
  });

  it("reports unsupported when Notification API is missing", async () => {
    const mockWin = {
      self: {} as Window,
      top: {} as Window,
      navigator: {},
    };
    mockWin.self = mockWin as unknown as Window;
    mockWin.top = mockWin as unknown as Window;
    vi.stubGlobal("window", mockWin);

    expect(getPushEnvironmentStatus()).toEqual({
      supported: false,
      permission: "unsupported",
      inIframe: false,
      standalone: false,
    });

    const res = await requestBrowserPushPermission();
    expect(res).toEqual({
      ok: false,
      permission: "unsupported",
      reason: "unsupported",
      inIframe: false,
    });
  });

  it("identifies iframe_blocked when denied inside an embedded iframe", async () => {
    const requestPermission = vi.fn().mockResolvedValue("denied");
    const mockWin = {
      self: { id: "child" },
      top: { id: "parent" },
      navigator: {},
      Notification: {
        permission: "default",
        requestPermission,
      },
    };
    vi.stubGlobal("window", mockWin);

    const res = await requestBrowserPushPermission();
    expect(res).toEqual({
      ok: false,
      permission: "denied",
      reason: "iframe_blocked",
      inIframe: true,
    });
  });

  it("identifies browser_denied when denied outside an iframe", async () => {
    const requestPermission = vi.fn().mockResolvedValue("denied");
    const mockWin: Record<string, unknown> = {
      navigator: {},
      Notification: {
        permission: "denied",
        requestPermission,
      },
    };
    mockWin.self = mockWin;
    mockWin.top = mockWin;
    vi.stubGlobal("window", mockWin);

    const res = await requestBrowserPushPermission();
    expect(res).toEqual({
      ok: false,
      permission: "denied",
      reason: "browser_denied",
      inIframe: false,
    });
  });

  it("succeeds when browser grants permission", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    const mockWin: Record<string, unknown> = {
      navigator: {},
      Notification: {
        permission: "default",
        requestPermission,
      },
    };
    mockWin.self = mockWin;
    mockWin.top = mockWin;
    vi.stubGlobal("window", mockWin);

    const res = await requestBrowserPushPermission();
    expect(res).toEqual({
      ok: true,
      permission: "granted",
      reason: "granted",
      inIframe: false,
    });
  });

  it("uses active service worker showNotification when available", async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const NotificationCtor = vi.fn();
    const mockWin: Record<string, unknown> = {
      Notification: Object.assign(NotificationCtor, { permission: "granted" }),
    };
    mockWin.self = mockWin;
    mockWin.top = mockWin;
    vi.stubGlobal("window", mockWin);
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: vi.fn().mockResolvedValue({ showNotification }),
      },
    });

    const shown = await showBrowserNotification("Test", { body: "Hello" });
    expect(shown).toBe(true);
    expect(showNotification).toHaveBeenCalledWith("Test", { body: "Hello" });
    expect(NotificationCtor).not.toHaveBeenCalled();
  });
});
