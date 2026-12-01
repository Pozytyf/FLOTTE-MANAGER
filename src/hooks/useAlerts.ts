import { useCallback, useEffect, useState } from "react";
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

export const useAlerts = () => {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const lang = normalizeLanguage(i18n.language);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchAlerts = useCallback(async () => {
    if (!user) {
      setAlerts([]);
      setPushEnabled(false);
      setLoading(false);
      return;
    }

    const [
      { data: vehicles },
      { data: drivers },
      { data: documents },
      { data: settings },
      { data: maintenances },
    ] = await Promise.all([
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

    const thresholds = normalizeThresholds(settings);
    const computed = computeAlerts(
      {
        vehicles: vehicles ?? [],
        drivers: drivers ?? [],
        documents: documents ?? [],
        oilMaintenances: maintenances ?? [],
      },
      thresholds,
      new Date(),
      lang
    );

    setPushEnabled(thresholds.push_enabled);
    setAlerts(computed);
    setLoading(false);
  }, [user, lang]);

  useEffect(() => {
    if (user) {
      void fetchAlerts();
    } else {
      setAlerts([]);
      setPushEnabled(false);
      setLoading(false);
    }
  }, [user, fetchAlerts]);

  useEffect(() => {
    const onRefresh = () => {
      void fetchAlerts();
    };
    window.addEventListener(ALERTS_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(ALERTS_REFRESH_EVENT, onRefresh);
  }, [fetchAlerts]);

  return { alerts, pushEnabled, loading, refetch: fetchAlerts };
};
