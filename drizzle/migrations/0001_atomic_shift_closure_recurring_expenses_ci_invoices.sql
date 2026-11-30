-- ============================================================
-- 1. Atomic, idempotent shift closure
-- ============================================================
ALTER TABLE public.incomes  ADD COLUMN IF NOT EXISTS shift_id uuid REFERENCES public.shifts(id) ON DELETE SET NULL;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS shift_id uuid REFERENCES public.shifts(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS incomes_shift_id_key  ON public.incomes(shift_id)  WHERE shift_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS expenses_shift_id_key ON public.expenses(shift_id) WHERE shift_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.close_shift(
  p_shift_id uuid,
  p_end_mileage integer,
  p_revenue numeric,
  p_fuel numeric,
  p_notes text,
  p_day date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_shift public.shifts%ROWTYPE;
  v_model text;
  v_income_id uuid;
  v_expense_id uuid;
  v_vehicle_rows integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_revenue IS NULL OR p_revenue < 0 THEN
    RAISE EXCEPTION 'invalid_revenue' USING ERRCODE = '22023';
  END IF;
  IF p_fuel IS NULL OR p_fuel < 0 THEN
    RAISE EXCEPTION 'invalid_fuel' USING ERRCODE = '22023';
  END IF;
  IF p_day IS NULL THEN
    RAISE EXCEPTION 'invalid_day' USING ERRCODE = '22023';
  END IF;

  -- Row lock: a second concurrent call waits here, then sees status <> 'active'.
  SELECT * INTO v_shift FROM public.shifts WHERE id = p_shift_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'shift_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_shift.status <> 'active' THEN
    RETURN jsonb_build_object('status', 'already_closed', 'shift_id', v_shift.id);
  END IF;
  IF p_end_mileage IS NULL OR p_end_mileage < v_shift.start_mileage THEN
    RAISE EXCEPTION 'invalid_mileage' USING ERRCODE = '22023';
  END IF;

  SELECT model INTO v_model FROM public.vehicles WHERE id = v_shift.vehicle_id;

  UPDATE public.shifts
     SET end_time = now(),
         end_mileage = p_end_mileage,
         total_revenue = p_revenue,
         fuel_cost = p_fuel,
         notes = p_notes,
         status = 'completed'
   WHERE id = p_shift_id;

  INSERT INTO public.incomes (user_id, amount, date, payment_method, notes, vehicle_id, shift_id)
  VALUES (v_uid, p_revenue, p_day, 'Mixte', 'Shift - ' || coalesce(v_model, 'Véhicule'), v_shift.vehicle_id, p_shift_id)
  RETURNING id INTO v_income_id;

  IF p_fuel > 0 THEN
    INSERT INTO public.expenses (user_id, amount, date, category, description, vehicle_id, shift_id)
    VALUES (v_uid, p_fuel, p_day, 'fuel', 'Carburant - Shift ' || to_char(p_day, 'DD/MM/YYYY'), v_shift.vehicle_id, p_shift_id)
    RETURNING id INTO v_expense_id;
  END IF;

  UPDATE public.vehicles SET mileage = p_end_mileage WHERE id = v_shift.vehicle_id;
  GET DIAGNOSTICS v_vehicle_rows = ROW_COUNT;

  RETURN jsonb_build_object(
    'status', 'closed',
    'shift_id', p_shift_id,
    'income_id', v_income_id,
    'expense_id', v_expense_id,
    'vehicle_updated', v_vehicle_rows > 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) FROM anon;
GRANT EXECUTE ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) TO authenticated;

-- ============================================================
-- 2. Recurring expenses
-- ============================================================
CREATE OR REPLACE FUNCTION public.recurring_due_date(p_start date, p_frequency text, p_index integer)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE p_frequency
    WHEN 'weekly'    THEN p_start + (7 * p_index)
    WHEN 'monthly'   THEN (p_start + make_interval(months => p_index))::date
    WHEN 'quarterly' THEN (p_start + make_interval(months => 3 * p_index))::date
    WHEN 'yearly'    THEN (p_start + make_interval(years => p_index))::date
  END
$$;

CREATE TABLE public.recurring_expenses (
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
  CONSTRAINT recurring_expenses_end_after_start CHECK (end_date IS NULL OR end_date >= start_date)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_expenses TO authenticated;
GRANT ALL ON public.recurring_expenses TO service_role;

ALTER TABLE public.recurring_expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their recurring expenses" ON public.recurring_expenses
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can insert their recurring expenses" ON public.recurring_expenses
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their recurring expenses" ON public.recurring_expenses
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can delete their recurring expenses" ON public.recurring_expenses
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE INDEX recurring_expenses_due_idx ON public.recurring_expenses (next_due_date) WHERE active;

CREATE OR REPLACE FUNCTION public.recurring_expenses_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.occurrences_count := 0;
  ELSIF OLD.occurrences_count > 0
        AND (NEW.start_date IS DISTINCT FROM OLD.start_date OR NEW.frequency IS DISTINCT FROM OLD.frequency) THEN
    RAISE EXCEPTION 'schedule_locked' USING ERRCODE = '22023',
      HINT = 'Start date and frequency cannot change once expenses were generated.';
  END IF;
  IF NEW.occurrences_count < 0 THEN
    RAISE EXCEPTION 'invalid_occurrences' USING ERRCODE = '22023';
  END IF;
  NEW.next_due_date := public.recurring_due_date(NEW.start_date, NEW.frequency, NEW.occurrences_count);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER recurring_expenses_before_write
  BEFORE INSERT OR UPDATE ON public.recurring_expenses
  FOR EACH ROW EXECUTE FUNCTION public.recurring_expenses_before_write();

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS recurring_expense_id uuid REFERENCES public.recurring_expenses(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS expenses_recurring_date_key
  ON public.expenses (recurring_expense_id, date) WHERE recurring_expense_id IS NOT NULL;

-- Generates every due occurrence (catch-up included). Signed-in users only
-- process their own rules; the scheduled job (no auth.uid()) processes all.
CREATE OR REPLACE FUNCTION public.process_recurring_expenses()
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := CURRENT_DATE;
  r public.recurring_expenses%ROWTYPE;
  v_n integer;
  v_due date;
  v_guard integer;
  v_rows integer;
  v_created integer := 0;
BEGIN
  FOR r IN
    SELECT * FROM public.recurring_expenses
     WHERE active
       AND next_due_date <= v_today
       AND (v_uid IS NULL OR user_id = v_uid)
     FOR UPDATE SKIP LOCKED
  LOOP
    v_n := r.occurrences_count;
    v_guard := 0;
    LOOP
      v_due := public.recurring_due_date(r.start_date, r.frequency, v_n);
      EXIT WHEN v_due > v_today
             OR (r.end_date IS NOT NULL AND v_due > r.end_date)
             OR v_guard >= 500;
      IF r.skip_before IS NULL OR v_due >= r.skip_before THEN
        INSERT INTO public.expenses (user_id, date, category, amount, description, vehicle_id, recurring_expense_id)
        VALUES (r.user_id, v_due, r.category, r.amount,
                coalesce(nullif(r.description, ''), 'Dépense récurrente'), r.vehicle_id, r.id)
        ON CONFLICT (recurring_expense_id, date) WHERE recurring_expense_id IS NOT NULL DO NOTHING;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_created := v_created + v_rows;
      END IF;
      v_n := v_n + 1;
      v_guard := v_guard + 1;
    END LOOP;
    IF v_n <> r.occurrences_count THEN
      UPDATE public.recurring_expenses SET occurrences_count = v_n WHERE id = r.id;
    END IF;
  END LOOP;
  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.process_recurring_expenses() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_recurring_expenses() FROM anon;
GRANT EXECUTE ON FUNCTION public.process_recurring_expenses() TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_recurring_expenses() TO service_role;

-- ============================================================
-- 3. Invoices adapted to Côte d'Ivoire (FCFA, RCCM, NCC, TVA 18 %)
-- ============================================================
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS client_rccm text;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS client_ncc text;
ALTER TABLE public.invoices ALTER COLUMN tax_rate SET DEFAULT 18;
COMMENT ON COLUMN public.invoices.client_siret IS 'DEPRECATED: French SIRET, replaced by client_rccm and client_ncc (Côte d''Ivoire)';