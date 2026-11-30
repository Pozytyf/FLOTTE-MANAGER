CREATE OR REPLACE FUNCTION public.register_teltonika_device(p_vehicle_id uuid, p_imei text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vehicle public.vehicles%ROWTYPE;
  v_imei text := trim(coalesce(p_imei, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF v_imei !~ '^[0-9]{15}$' THEN
    RAISE EXCEPTION 'invalid_imei' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_vehicle FROM public.vehicles WHERE id = p_vehicle_id FOR UPDATE;
  IF NOT FOUND OR (v_vehicle.user_id <> v_uid AND NOT public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'vehicle_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vehicle_gps_devices WHERE imei = v_imei AND vehicle_id <> p_vehicle_id) THEN
    RAISE EXCEPTION 'imei_already_assigned' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.vehicle_gps_devices (vehicle_id, user_id, imei)
  VALUES (p_vehicle_id, v_vehicle.user_id, v_imei)
  ON CONFLICT (vehicle_id) DO UPDATE SET
    imei = EXCLUDED.imei,
    user_id = EXCLUDED.user_id,
    is_active = true,
    distance_remainder_km = 0,
    updated_at = now();

  RETURN jsonb_build_object('status', 'connected', 'vehicle_id', p_vehicle_id, 'imei', v_imei);
END;
$$;
REVOKE ALL ON FUNCTION public.register_teltonika_device(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_teltonika_device(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.unregister_teltonika_device(p_vehicle_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vehicle public.vehicles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_vehicle FROM public.vehicles WHERE id = p_vehicle_id;
  IF NOT FOUND OR (v_vehicle.user_id <> v_uid AND NOT public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'vehicle_not_found' USING ERRCODE = 'P0002';
  END IF;
  DELETE FROM public.vehicle_gps_devices WHERE vehicle_id = p_vehicle_id;
  RETURN jsonb_build_object('status', 'disconnected', 'vehicle_id', p_vehicle_id);
END;
$$;
REVOKE ALL ON FUNCTION public.unregister_teltonika_device(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unregister_teltonika_device(uuid) TO authenticated;