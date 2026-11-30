-- Start a shift and update the vehicle odometer as one transaction.
-- The authenticated user may only start shifts for vehicles they own.
CREATE OR REPLACE FUNCTION public.start_shift(
  p_vehicle_id uuid,
  p_start_mileage integer,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vehicle public.vehicles%ROWTYPE;
  v_shift public.shifts%ROWTYPE;
  v_rows integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_vehicle_id IS NULL OR p_start_mileage IS NULL OR p_start_mileage < 0 THEN
    RAISE EXCEPTION 'invalid_start_mileage' USING ERRCODE = '22023';
  END IF;

  -- Lock the vehicle so concurrent shift starts for the same vehicle serialize.
  SELECT * INTO v_vehicle
    FROM public.vehicles
   WHERE id = p_vehicle_id
     AND user_id = v_uid
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'vehicle_not_found_or_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_start_mileage < v_vehicle.mileage THEN
    RAISE EXCEPTION 'start_mileage_below_vehicle_odometer' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.shifts
     WHERE vehicle_id = p_vehicle_id
       AND user_id = v_uid
       AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'active_shift_exists' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.shifts (
    user_id, vehicle_id, start_mileage, status, notes
  ) VALUES (
    v_uid, p_vehicle_id, p_start_mileage, 'active', p_notes
  )
  RETURNING * INTO v_shift;

  UPDATE public.vehicles
     SET mileage = p_start_mileage
   WHERE id = p_vehicle_id
     AND user_id = v_uid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'vehicle_odometer_update_failed' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object('status', 'started', 'shift', to_jsonb(v_shift));
END;
$$;

REVOKE ALL ON FUNCTION public.start_shift(uuid, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.start_shift(uuid, integer, text) FROM anon;
REVOKE ALL ON FUNCTION public.start_shift(uuid, integer, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.start_shift(uuid, integer, text) TO authenticated;
