CREATE EXTENSION IF NOT EXISTS pg_net;

-- Per-user notification channels and topics
CREATE TABLE public.notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  whatsapp_number text,
  whatsapp_enabled boolean NOT NULL DEFAULT false,
  email_enabled boolean NOT NULL DEFAULT false,
  notification_email text,
  notify_income boolean NOT NULL DEFAULT true,
  notify_payment_reminder boolean NOT NULL DEFAULT true,
  notify_payment_late boolean NOT NULL DEFAULT true,
  notify_documents boolean NOT NULL DEFAULT true,
  notify_insurance boolean NOT NULL DEFAULT true,
  notify_inspection boolean NOT NULL DEFAULT true,
  notify_oil_change boolean NOT NULL DEFAULT true,
  notify_recurring boolean NOT NULL DEFAULT true,
  payment_frequency text NOT NULL DEFAULT 'daily' CHECK (payment_frequency IN ('daily', 'weekly')),
  payment_weekday smallint NOT NULL DEFAULT 1 CHECK (payment_weekday BETWEEN 1 AND 7),
  recurring_reminder_days smallint NOT NULL DEFAULT 3 CHECK (recurring_reminder_days BETWEEN 1 AND 30),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_preferences_whatsapp_format CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  CONSTRAINT notification_preferences_email_format CHECK (notification_email IS NULL OR (length(notification_email) <= 255 AND notification_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_preferences TO authenticated;
GRANT ALL ON public.notification_preferences TO service_role;

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own notification preferences" ON public.notification_preferences
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users insert own notification preferences" ON public.notification_preferences
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own notification preferences" ON public.notification_preferences
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own notification preferences" ON public.notification_preferences
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER notification_preferences_touch
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- One row per notification actually sent (or failed); prevents duplicates
CREATE TABLE public.notification_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'email')),
  kind text NOT NULL,
  ref_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('sent', 'failed')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_log_unique UNIQUE (user_id, channel, kind, ref_key)
);

GRANT SELECT ON public.notification_log TO authenticated;
GRANT ALL ON public.notification_log TO service_role;

ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own notification log" ON public.notification_log
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::app_role));

-- Server-only settings (function address, shared secret). No policies: only service role and definer functions read it.
CREATE TABLE public.app_runtime_config (
  key text PRIMARY KEY,
  value text NOT NULL
);

REVOKE ALL ON public.app_runtime_config FROM anon, authenticated;
GRANT ALL ON public.app_runtime_config TO service_role;

ALTER TABLE public.app_runtime_config ENABLE ROW LEVEL SECURITY;

-- Calls the notification function; never blocks or fails the caller.
CREATE OR REPLACE FUNCTION public.call_notification_function(p_body jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url text;
  v_anon text;
  v_secret text;
BEGIN
  SELECT value INTO v_url FROM public.app_runtime_config WHERE key = 'functions_url';
  SELECT value INTO v_anon FROM public.app_runtime_config WHERE key = 'anon_key';
  SELECT value INTO v_secret FROM public.app_runtime_config WHERE key = 'notify_secret';
  IF v_url IS NULL OR v_anon IS NULL OR v_secret IS NULL THEN
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := v_url || '/send-notifications',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_anon, 'x-notify-secret', v_secret),
    body := p_body
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'call_notification_function failed: %', SQLERRM;
END;
$$;

REVOKE ALL ON FUNCTION public.call_notification_function(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.call_notification_function(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.incomes_notify_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.call_notification_function(jsonb_build_object('mode', 'income', 'income_id', NEW.id));
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.incomes_notify_after_insert() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER incomes_notify_after_insert
  AFTER INSERT ON public.incomes
  FOR EACH ROW EXECUTE FUNCTION public.incomes_notify_after_insert();