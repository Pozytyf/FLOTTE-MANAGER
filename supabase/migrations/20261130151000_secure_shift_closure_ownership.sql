-- Close a shift without allowing cross-account shifts to be attributed
-- to the administrator who executed the RPC.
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
-- The function performs cross-owner inserts only after explicit owner/admin checks.
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_shift public.shifts%ROWTYPE;
  v_model text;
  v_vehicle_owner uuid;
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

  SELECT * INTO v_shift
    FROM public.shifts
   WHERE id = p_shift_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'shift_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Admins may operate across accounts under the existing global-admin model,
  -- but ordinary users can only close their own shifts.
  IF v_shift.user_id <> v_uid
     AND NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'shift_forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_shift.status <> 'active' THEN
    RETURN jsonb_build_object('status', 'already_closed', 'shift_id', v_shift.id);
  END IF;
  IF p_end_mileage IS NULL OR p_end_mileage < v_shift.start_mileage THEN
    RAISE EXCEPTION 'invalid_mileage' USING ERRCODE = '22023';
  END IF;

  SELECT model, user_id INTO v_model, v_vehicle_owner
    FROM public.vehicles
   WHERE id = v_shift.vehicle_id
   FOR UPDATE;
  IF NOT FOUND OR v_vehicle_owner <> v_shift.user_id THEN
    RAISE EXCEPTION 'shift_vehicle_owner_mismatch' USING ERRCODE = '42501';
  END IF;

  UPDATE public.shifts
     SET end_time = now(),
         end_mileage = p_end_mileage,
         total_revenue = p_revenue,
         fuel_cost = p_fuel,
         notes = p_notes,
         status = 'completed'
   WHERE id = p_shift_id;

  -- Preserve the shift owner even when a global administrator closes it.
  INSERT INTO public.incomes (user_id, amount, date, payment_method, notes, vehicle_id, shift_id)
  VALUES (v_shift.user_id, p_revenue, p_day, 'Mixte',
          'Shift - ' || coalesce(v_model, 'Véhicule'), v_shift.vehicle_id, p_shift_id)
  RETURNING id INTO v_income_id;

  IF p_fuel > 0 THEN
    INSERT INTO public.expenses (user_id, amount, date, category, description, vehicle_id, shift_id)
    VALUES (v_shift.user_id, p_fuel, p_day, 'fuel',
            'Carburant - Shift ' || to_char(p_day, 'DD/MM/YYYY'),
            v_shift.vehicle_id, p_shift_id)
    RETURNING id INTO v_expense_id;
  END IF;

  UPDATE public.vehicles
     SET mileage = p_end_mileage
   WHERE id = v_shift.vehicle_id
     AND user_id = v_shift.user_id;
  GET DIAGNOSTICS v_vehicle_rows = ROW_COUNT;

  IF v_vehicle_rows <> 1 THEN
    RAISE EXCEPTION 'shift_vehicle_update_failed' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'status', 'closed',
    'shift_id', p_shift_id,
    'income_id', v_income_id,
    'expense_id', v_expense_id,
    'vehicle_updated', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) FROM anon;
GRANT EXECUTE ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) TO authenticated;
