import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { computeAlerts, normalizeThresholds, type Alert } from "@/lib/alerts";
import { normalizeLanguage } from "@/lib/i18n";

export type { Alert };
export const ALERTS_REFRESH_EVENT = "vtc-alerts-refresh";

export const triggerAlertsRefresh = () => {
  window.dispatchEvent(new Event(ALERTS_REFRESH_EVENT));
};

interface AlertState {
  userId: string | null;
  alerts: Alert[];
  loading: boolean;
  error: string | null;
}

export const useAlerts = () => {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.language);
  const requestVersion = useRef(0);
  const [state, setState] = useState<AlertState>({
    userId: null,
    alerts: [],
    loading: true,
    error: null,
  });

  // Hide a previous account's alerts synchronously during the render in which
  // the authenticated user changes (before the fetching effect runs).
  const visibleState = state.userId === (user?.id ?? null)
    ? state
    : { userId: user?.id ?? null, alerts: [], loading: !!user, error: null };

  const fetchAlerts = useCallback(async () => {
    const requestId = ++requestVersion.current;
    if (!user) {
      setState({ userId: null, alerts: [], loading: false, error: null });
      return;
    }

    setState((previous) => ({
      userId: user.id,
      alerts: previous.userId === user.id ? previous.alerts : [],
      loading: true,
      error: null,
    }));

    try {
      const results = await Promise.all([
        supabase
          .from("vehicles")
          .select("id, model, plate_number, mileage, next_oil_change, insurance_expiry, technical_inspection_expiry"),
        supabase
          .from("drivers")
          .select("id, first_name, last_name, license_expiry"),
        supabase
          .from("documents")
          .select("id, name, doc_type, expiry_date, alert_days"),
        supabase
          .from("user_alert_settings")
          .select("insurance_alert_days, inspection_alert_days, license_alert_days, push_enabled")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("maintenance")
          .select("id, vehicle_id, type, status, date, created_at, last_oil_change_km, oil_change_interval, next_oil_change_km")
          .eq("user_id", user.id),
      ]);

      if (requestId !== requestVersion.current) return;

      const errors = results
        .map((result) => result.error)
        .filter((error): error is NonNullable<typeof error> => error !== null);
      if (errors.length > 0) {
        console.error("Unable to load all alert sources:", errors);
        setState({
          userId: user.id,
          alerts: [],
          loading: false,
          error: "Impossible de vérifier toutes les alertes. Réessayez.",
        });
        return;
      }

      const [vehicles, drivers, documents, settings, maintenances] = results;
      const thresholds = normalizeThresholds(settings.data);
      const computed = computeAlerts(
        {
          vehicles: vehicles.data ?? [],
          drivers: drivers.data ?? [],
          documents: documents.data ?? [],
          oilMaintenances: maintenances.data ?? [],
        },
        thresholds,
        new Date(),
        lang
      );

      setState({
        userId: user.id,
        alerts: computed,
        loading: false,
        error: null,
      });
    } catch (error) {
      if (requestId !== requestVersion.current) return;
      console.error("Unable to load alerts:", error);
      setState({
        userId: user.id,
        alerts: [],
        loading: false,
        error: "Impossible de vérifier toutes les alertes. Réessayez.",
      });
    }
  }, [user, lang]);

  useEffect(() => {
    void fetchAlerts();
    return () => { requestVersion.current += 1; };
  }, [fetchAlerts]);

  useEffect(() => {
    const onRefresh = () => {
      void fetchAlerts();
    };
    window.addEventListener(ALERTS_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(ALERTS_REFRESH_EVENT, onRefresh);
  }, [fetchAlerts]);

  return {
    alerts: visibleState.alerts,
    loading: visibleState.loading,
    error: visibleState.error,
    refetch: fetchAlerts,
  };
};
