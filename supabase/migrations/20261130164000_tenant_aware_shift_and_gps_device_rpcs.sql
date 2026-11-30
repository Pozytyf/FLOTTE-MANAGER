-- Tenant-aware transactional shift operations and GPS device administration.
-- The caller is authorized against the vehicle's persisted tenant, never a
-- client-supplied company or fleet identifier.
CREATE OR REPLACE FUNCTION public.start_shift(
  p_vehicle_id uuid,
  p_start_mileage integer,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vehicle public.vehicles%ROWTYPE;
  v_shift public.shifts%ROWTYPE;
  v_is_driver boolean := false;
  v_rows integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_vehicle_id IS NULL OR p_start_mileage IS NULL OR p_start_mileage < 0 THEN
    RAISE EXCEPTION 'invalid_start_mileage' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_vehicle FROM public.vehicles
   WHERE id = p_vehicle_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'vehicle_not_found_or_forbidden' USING ERRCODE = '42501';
  END IF;

  v_is_driver := private.is_current_driver_in_tenant(
    v_vehicle.assigned_driver_id, v_vehicle.company_id, v_vehicle.fleet_id
  );

  IF v_vehicle.company_id IS NULL THEN
    IF v_vehicle.user_id <> v_uid AND NOT private.is_platform_admin() THEN
      RAISE EXCEPTION 'vehicle_not_found_or_forbidden' USING ERRCODE = '42501';
    END IF;
  ELSIF NOT (
    private.can_access_company(v_vehicle.company_id)
    OR private.can_access_fleet(v_vehicle.fleet_id)
    OR v_is_driver
  ) THEN
    RAISE EXCEPTION 'vehicle_not_found_or_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_start_mileage < v_vehicle.mileage THEN
    RAISE EXCEPTION 'start_mileage_below_vehicle_odometer' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.shifts
     WHERE vehicle_id = p_vehicle_id AND status = 'active'
       AND (company_id = v_vehicle.company_id OR company_id IS NULL)
  ) THEN
    RAISE EXCEPTION 'active_shift_exists' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.shifts (
    user_id, vehicle_id, driver_id, company_id, fleet_id,
    start_mileage, status, notes
  ) VALUES (
    v_uid, p_vehicle_id, v_vehicle.assigned_driver_id,
    v_vehicle.company_id, v_vehicle.fleet_id,
    p_start_mileage, 'active', p_notes
  )
  RETURNING * INTO v_shift;

  UPDATE public.vehicles SET mileage = p_start_mileage, updated_at = now()
   WHERE id = p_vehicle_id
     AND company_id IS NOT DISTINCT FROM v_vehicle.company_id
     AND fleet_id IS NOT DISTINCT FROM v_vehicle.fleet_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'vehicle_odometer_update_failed' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object('status', 'started', 'shift', to_jsonb(v_shift));
END;
$$;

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
SECURITY DEFINER
SET search_path = pg_catalog, public, private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_shift public.shifts%ROWTYPE;
  v_vehicle public.vehicles%ROWTYPE;
  v_income_id uuid;
  v_expense_id uuid;
  v_vehicle_rows integer;
  v_allowed boolean := false;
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

  SELECT * INTO v_shift FROM public.shifts WHERE id = p_shift_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'shift_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_allowed := (v_shift.company_id IS NULL AND v_shift.user_id = v_uid) OR private.is_platform_admin()
    OR private.can_access_company(v_shift.company_id)
    OR private.can_access_fleet(v_shift.fleet_id)
    OR private.is_current_driver_shift_in_tenant(
      v_shift.id, v_shift.company_id, v_shift.fleet_id
    );
  IF NOT v_allowed THEN
    RAISE EXCEPTION 'shift_forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_shift.status <> 'active' THEN
    RETURN jsonb_build_object('status', 'already_closed', 'shift_id', v_shift.id);
  END IF;
  IF p_end_mileage IS NULL OR p_end_mileage < v_shift.start_mileage THEN
    RAISE EXCEPTION 'invalid_mileage' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_vehicle FROM public.vehicles
   WHERE id = v_shift.vehicle_id FOR UPDATE;
  IF NOT FOUND
     OR v_vehicle.company_id IS DISTINCT FROM v_shift.company_id
     OR v_vehicle.fleet_id IS DISTINCT FROM v_shift.fleet_id THEN
    RAISE EXCEPTION 'shift_vehicle_tenant_mismatch' USING ERRCODE = '42501';
  END IF;

  UPDATE public.shifts
     SET end_time = now(), end_mileage = p_end_mileage,
         total_revenue = p_revenue, fuel_cost = p_fuel,
         notes = p_notes, status = 'completed'
   WHERE id = p_shift_id;

  INSERT INTO public.incomes (
    user_id, company_id, fleet_id, amount, date, payment_method,
    notes, vehicle_id, shift_id
  ) VALUES (
    v_shift.user_id, v_shift.company_id, v_shift.fleet_id, p_revenue,
    p_day, 'Mixte', 'Shift - ' || coalesce(v_vehicle.model, 'Véhicule'),
    v_shift.vehicle_id, p_shift_id
  ) RETURNING id INTO v_income_id;

  IF p_fuel > 0 THEN
    INSERT INTO public.expenses (
      user_id, company_id, fleet_id, amount, date, category,
      description, vehicle_id, shift_id
    ) VALUES (
      v_shift.user_id, v_shift.company_id, v_shift.fleet_id, p_fuel,
      p_day, 'fuel', 'Carburant - Shift ' || to_char(p_day, 'DD/MM/YYYY'),
      v_shift.vehicle_id, p_shift_id
    ) RETURNING id INTO v_expense_id;
  END IF;

  UPDATE public.vehicles SET mileage = p_end_mileage, updated_at = now()
   WHERE id = v_shift.vehicle_id
     AND company_id IS NOT DISTINCT FROM v_shift.company_id
     AND fleet_id IS NOT DISTINCT FROM v_shift.fleet_id;
  GET DIAGNOSTICS v_vehicle_rows = ROW_COUNT;
  IF v_vehicle_rows <> 1 THEN
    RAISE EXCEPTION 'shift_vehicle_update_failed' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'status', 'closed', 'shift_id', p_shift_id,
    'income_id', v_income_id, 'expense_id', v_expense_id,
    'vehicle_updated', true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.register_teltonika_device(
  p_vehicle_id uuid,
  p_imei text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vehicle public.vehicles%ROWTYPE;
  v_imei text := trim(coalesce(p_imei, ''));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF v_imei !~ '^[0-9]{15}$' THEN RAISE EXCEPTION 'invalid_imei' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_vehicle FROM public.vehicles WHERE id = p_vehicle_id FOR UPDATE;
  IF NOT FOUND OR NOT (
    private.is_platform_admin()
    OR private.can_access_company(v_vehicle.company_id)
    OR private.can_access_fleet(v_vehicle.fleet_id)
  ) THEN RAISE EXCEPTION 'vehicle_not_found' USING ERRCODE = 'P0002'; END IF;
  IF EXISTS (SELECT 1 FROM public.vehicle_gps_devices WHERE imei = v_imei AND vehicle_id <> p_vehicle_id) THEN
    RAISE EXCEPTION 'imei_already_assigned' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.vehicle_gps_devices (vehicle_id, user_id, company_id, fleet_id, imei)
  VALUES (p_vehicle_id, v_vehicle.user_id, v_vehicle.company_id, v_vehicle.fleet_id, v_imei)
  ON CONFLICT (vehicle_id) DO UPDATE SET
    imei = EXCLUDED.imei, user_id = EXCLUDED.user_id,
    company_id = EXCLUDED.company_id, fleet_id = EXCLUDED.fleet_id,
    is_active = true, distance_remainder_km = 0, updated_at = now();
  RETURN jsonb_build_object('status', 'connected', 'vehicle_id', p_vehicle_id, 'imei', v_imei);
END;
$$;

CREATE OR REPLACE FUNCTION public.unregister_teltonika_device(p_vehicle_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vehicle public.vehicles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  SELECT * INTO v_vehicle FROM public.vehicles WHERE id = p_vehicle_id;
  IF NOT FOUND OR NOT (
    private.is_platform_admin()
    OR private.can_access_company(v_vehicle.company_id)
    OR private.can_access_fleet(v_vehicle.fleet_id)
  ) THEN RAISE EXCEPTION 'vehicle_not_found' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM public.vehicle_gps_devices WHERE vehicle_id = p_vehicle_id;
  RETURN jsonb_build_object('status', 'disconnected', 'vehicle_id', p_vehicle_id);
END;
$$;

REVOKE ALL ON FUNCTION public.start_shift(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_shift(uuid, integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) TO authenticated;
REVOKE ALL ON FUNCTION public.register_teltonika_device(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_teltonika_device(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.unregister_teltonika_device(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unregister_teltonika_device(uuid) TO authenticated;


-- Preserve the existing, extensively validated GPS import algorithm while
-- replacing its legacy owner-only gate and propagating the locked vehicle's
-- tenant identifiers to the import and point rows.
DO $$
DECLARE
  v_definition text;
  v_original text;
BEGIN
  v_definition := pg_get_functiondef(
    'public.import_vehicle_gps_history(uuid,jsonb,text,text,text,boolean)'::regprocedure
  );
  v_original := v_definition;
  v_definition := replace(
    v_definition,
    'IF NOT FOUND OR (NOT v_is_service AND v_vehicle.user_id <> v_uid AND NOT public.has_role(v_uid, ''admin''::public.app_role)) THEN',
    'IF NOT FOUND OR (NOT v_is_service AND NOT (private.is_platform_admin() OR private.can_access_company(v_vehicle.company_id) OR private.can_access_fleet(v_vehicle.fleet_id))) THEN'
  );
  v_definition := replace(
    v_definition,
    'SET search_path TO ''public'', ''pg_temp''',
    'SET search_path TO ''pg_catalog'', ''public'', ''private'', ''pg_temp'''
  );
  v_definition := replace(
    v_definition,
    E'vehicle_id, user_id, file_name, source, started_at, ended_at, point_count,\n    distance_km, ignored_segments, mileage_added, content_hash',
    E'vehicle_id, user_id, company_id, fleet_id, file_name, source, started_at, ended_at, point_count,\n    distance_km, ignored_segments, mileage_added, content_hash'
  );
  v_definition := replace(
    v_definition,
    E'p_vehicle_id, v_vehicle.user_id, trim(p_file_name), p_source, v_started_at, v_ended_at,',
    E'p_vehicle_id, v_vehicle.user_id, v_vehicle.company_id, v_vehicle.fleet_id, trim(p_file_name), p_source, v_started_at, v_ended_at,'
  );
  v_definition := replace(
    v_definition,
    'INSERT INTO public.vehicle_gps_points (import_id, vehicle_id, user_id, recorded_at, latitude, longitude)',
    'INSERT INTO public.vehicle_gps_points (import_id, vehicle_id, user_id, company_id, fleet_id, recorded_at, latitude, longitude)'
  );
  v_definition := replace(
    v_definition,
    'SELECT v_import_id, p_vehicle_id, v_vehicle.user_id,',
    'SELECT v_import_id, p_vehicle_id, v_vehicle.user_id, v_vehicle.company_id, v_vehicle.fleet_id,'
  );

  IF v_definition = v_original
     OR position('private.can_access_company(v_vehicle.company_id)' in v_definition) = 0
     OR position('v_vehicle.company_id, v_vehicle.fleet_id' in v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not safely tenant-harden import_vehicle_gps_history; expected source fragments were not found';
  END IF;

  EXECUTE v_definition;
END;
$$;

REVOKE ALL ON FUNCTION public.import_vehicle_gps_history(uuid, jsonb, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_vehicle_gps_history(uuid, jsonb, text, text, text, boolean) TO authenticated;


-- Fleet managers need the name of their single assigned company for the
-- context selector, without gaining access to other companies' directory rows.
DROP POLICY IF EXISTS companies_read_scoped ON public.companies;
CREATE POLICY companies_read_scoped
ON public.companies FOR SELECT TO authenticated
USING (
  private.can_access_company(id)
  OR EXISTS (
    SELECT 1 FROM public.fleet_memberships AS fm
    WHERE fm.company_id = companies.id
      AND fm.user_id = (SELECT auth.uid())
  )
);


-- Drivers may read only documents attached to their own driver profile or
-- their currently assigned vehicle. Managers inherit the tenant document policy.
CREATE POLICY documents_driver_read_linked
ON public.documents FOR SELECT TO authenticated
USING (
  private.is_current_driver_in_tenant(driver_id, company_id, fleet_id)
  OR EXISTS (
    SELECT 1 FROM public.vehicles AS v
    WHERE v.id = documents.vehicle_id
      AND private.is_current_driver_in_tenant(v.assigned_driver_id, v.company_id, v.fleet_id)
  )
);

-- Storage authorization follows the corresponding RLS-protected document row.
-- Uploads remain restricted to the uploader's uid-prefixed object path.
DROP POLICY IF EXISTS "Users can view their documents" ON storage.objects;
CREATE POLICY "Tenant members can view documents"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'documents'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid())::text
    OR EXISTS (
      SELECT 1 FROM public.documents AS d
      WHERE d.file_path = storage.objects.name
    )
  )
);

DROP POLICY IF EXISTS "Users can delete their documents" ON storage.objects;
CREATE POLICY "Tenant members can delete documents"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'documents'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid())::text
    OR EXISTS (
      SELECT 1 FROM public.documents AS d
      WHERE d.file_path = storage.objects.name
        AND (
          private.is_platform_admin()
          OR private.can_access_company(d.company_id)
          OR private.can_access_fleet(d.fleet_id)
        )
    )
  )
);


-- Drivers can resolve only the company and fleet attached to their own
-- authenticated driver profile; this exposes no sibling fleet or tenant data.
DROP POLICY IF EXISTS companies_read_scoped ON public.companies;
CREATE POLICY companies_read_scoped
ON public.companies FOR SELECT TO authenticated
USING (
  private.can_access_company(id)
  OR EXISTS (
    SELECT 1 FROM public.fleet_memberships AS fm
    WHERE fm.company_id = companies.id AND fm.user_id = (SELECT auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM public.drivers AS d
    WHERE d.company_id = companies.id AND d.auth_user_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS fleets_read_scoped ON public.fleets;
CREATE POLICY fleets_read_scoped
ON public.fleets FOR SELECT TO authenticated
USING (
  private.can_access_company(company_id)
  OR private.can_access_fleet(id)
  OR EXISTS (
    SELECT 1 FROM public.drivers AS d
    WHERE d.fleet_id = fleets.id
      AND d.company_id = fleets.company_id
      AND d.auth_user_id = (SELECT auth.uid())
  )
);
