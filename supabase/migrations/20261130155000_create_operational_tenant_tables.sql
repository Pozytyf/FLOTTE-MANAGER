-- Reconcile tenant-owned operational tables historically provisioned through
-- Drizzle migrations. The Supabase migration chain must be able to rebuild the
-- schema from an empty local database before tenant RLS is installed.

-- Recurring expenses
CREATE TABLE IF NOT EXISTS public.recurring_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  category text NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),
  description text,
  frequency text NOT NULL CHECK (frequency IN ('weekly', 'monthly', 'quarterly', 'yearly')),
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date,
  active boolean NOT NULL DEFAULT true,
  occurrences_count integer NOT NULL DEFAULT 0,
  next_due_date date NOT NULL DEFAULT CURRENT_DATE,
  skip_before date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recurring_expenses_end_after_start
    CHECK (end_date IS NULL OR end_date >= start_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_expenses TO authenticated;
GRANT ALL ON public.recurring_expenses TO service_role;
ALTER TABLE public.recurring_expenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their recurring expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Users can insert their recurring expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Users can update their recurring expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Users can delete their recurring expenses" ON public.recurring_expenses;
CREATE POLICY "Users can view their recurring expenses" ON public.recurring_expenses
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Users can insert their recurring expenses" ON public.recurring_expenses
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their recurring expenses" ON public.recurring_expenses
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Users can delete their recurring expenses" ON public.recurring_expenses
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE INDEX IF NOT EXISTS recurring_expenses_due_idx
  ON public.recurring_expenses (next_due_date) WHERE active;

-- Link financial entries to shifts, and recurring expenses to generated rows.
ALTER TABLE public.incomes
  ADD COLUMN IF NOT EXISTS shift_id uuid REFERENCES public.shifts(id) ON DELETE SET NULL;
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS shift_id uuid REFERENCES public.shifts(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS incomes_shift_id_key
  ON public.incomes(shift_id) WHERE shift_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS expenses_shift_id_key
  ON public.expenses(shift_id) WHERE shift_id IS NOT NULL;
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS recurring_expense_id uuid
  REFERENCES public.recurring_expenses(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS expenses_recurring_date_key
  ON public.expenses(recurring_expense_id, date)
  WHERE recurring_expense_id IS NOT NULL;

-- Notification preferences and delivery log.
CREATE TABLE IF NOT EXISTS public.notification_preferences (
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
  CONSTRAINT notification_preferences_whatsapp_format
    CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  CONSTRAINT notification_preferences_email_format
    CHECK (notification_email IS NULL OR
      (length(notification_email) <= 255 AND notification_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_preferences TO authenticated;
GRANT ALL ON public.notification_preferences TO service_role;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users view own notification preferences" ON public.notification_preferences;
DROP POLICY IF EXISTS "Users insert own notification preferences" ON public.notification_preferences;
DROP POLICY IF EXISTS "Users update own notification preferences" ON public.notification_preferences;
DROP POLICY IF EXISTS "Users delete own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users view own notification preferences" ON public.notification_preferences
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Users insert own notification preferences" ON public.notification_preferences
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own notification preferences" ON public.notification_preferences
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own notification preferences" ON public.notification_preferences
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.notification_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'email')),
  kind text NOT NULL,
  ref_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'sent', 'failed')),
  error text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_log_unique UNIQUE (user_id, channel, kind, ref_key)
);
ALTER TABLE public.notification_log
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
ALTER TABLE public.notification_log
  DROP CONSTRAINT IF EXISTS notification_log_status_check;
ALTER TABLE public.notification_log
  ADD CONSTRAINT notification_log_status_check
  CHECK (status IN ('pending', 'sent', 'failed'));
ALTER TABLE public.notification_log
  DROP CONSTRAINT IF EXISTS notification_log_attempts_nonnegative;
ALTER TABLE public.notification_log
  ADD CONSTRAINT notification_log_attempts_nonnegative CHECK (attempts >= 0);
GRANT SELECT ON public.notification_log TO authenticated;
GRANT ALL ON public.notification_log TO service_role;
ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users view own notification log" ON public.notification_log;
CREATE POLICY "Users view own notification log" ON public.notification_log
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- Runtime configuration is deliberately service-role-only.
CREATE TABLE IF NOT EXISTS public.app_runtime_config (
  key text PRIMARY KEY,
  value text NOT NULL
);
REVOKE ALL ON public.app_runtime_config FROM anon, authenticated;
GRANT ALL ON public.app_runtime_config TO service_role;
ALTER TABLE public.app_runtime_config ENABLE ROW LEVEL SECURITY;

-- GPS import history and point data.
CREATE TABLE IF NOT EXISTS public.vehicle_gps_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  file_name text NOT NULL,
  source text NOT NULL CHECK (source IN ('csv', 'gpx', 'teltonika_fmb150')),
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  point_count integer NOT NULL CHECK (point_count BETWEEN 1 AND 10000),
  distance_km numeric(12,3) NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  ignored_segments integer NOT NULL DEFAULT 0 CHECK (ignored_segments >= 0),
  mileage_added integer NOT NULL DEFAULT 0 CHECK (mileage_added >= 0),
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vehicle_id, content_hash)
);
ALTER TABLE public.vehicle_gps_imports
  DROP CONSTRAINT IF EXISTS vehicle_gps_imports_source_check;
ALTER TABLE public.vehicle_gps_imports
  ADD CONSTRAINT vehicle_gps_imports_source_check
  CHECK (source IN ('csv', 'gpx', 'teltonika_fmb150'));
ALTER TABLE public.vehicle_gps_imports
  DROP CONSTRAINT IF EXISTS vehicle_gps_imports_point_count_check;
ALTER TABLE public.vehicle_gps_imports
  ADD CONSTRAINT vehicle_gps_imports_point_count_check
  CHECK (point_count BETWEEN 1 AND 10000);
GRANT SELECT ON public.vehicle_gps_imports TO authenticated;
GRANT ALL ON public.vehicle_gps_imports TO service_role;
ALTER TABLE public.vehicle_gps_imports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owners and admins can view GPS imports" ON public.vehicle_gps_imports;
CREATE POLICY "Owners and admins can view GPS imports"
  ON public.vehicle_gps_imports FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE IF NOT EXISTS public.vehicle_gps_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id uuid NOT NULL REFERENCES public.vehicle_gps_imports(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.vehicle_gps_points TO authenticated;
GRANT ALL ON public.vehicle_gps_points TO service_role;
ALTER TABLE public.vehicle_gps_points ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owners and admins can view GPS points" ON public.vehicle_gps_points;
CREATE POLICY "Owners and admins can view GPS points"
  ON public.vehicle_gps_points FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE INDEX IF NOT EXISTS vehicle_gps_points_vehicle_time_idx
  ON public.vehicle_gps_points(vehicle_id, recorded_at);
CREATE UNIQUE INDEX IF NOT EXISTS vehicle_gps_points_unique_position_idx
  ON public.vehicle_gps_points(vehicle_id, recorded_at, latitude, longitude);

CREATE TABLE IF NOT EXISTS public.vehicle_gps_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL UNIQUE REFERENCES public.vehicles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  provider text NOT NULL DEFAULT 'teltonika_fmb150' CHECK (provider = 'teltonika_fmb150'),
  imei text NOT NULL UNIQUE CHECK (imei ~ '^[0-9]{15}$'),
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz,
  last_latitude double precision CHECK (last_latitude BETWEEN -90 AND 90),
  last_longitude double precision CHECK (last_longitude BETWEEN -180 AND 180),
  distance_remainder_km numeric(12,6) NOT NULL DEFAULT 0
    CHECK (distance_remainder_km >= 0 AND distance_remainder_km < 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.vehicle_gps_devices TO authenticated;
GRANT ALL ON public.vehicle_gps_devices TO service_role;
ALTER TABLE public.vehicle_gps_devices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owners and admins can view GPS devices" ON public.vehicle_gps_devices;
CREATE POLICY "Owners and admins can view GPS devices"
  ON public.vehicle_gps_devices FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
COMMENT ON COLUMN public.vehicle_gps_devices.distance_remainder_km
  IS 'Sub-kilometre distance carried into the next FMB150 batch to avoid rounding loss.';
