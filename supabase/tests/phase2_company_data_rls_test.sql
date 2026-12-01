-- Phase 2 Acceptance Tests (psql)
-- Run with: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase2_company_data_rls_test.sql
-- Wrapped in BEGIN ... ROLLBACK so zero test data persists.

BEGIN;

CREATE TEMP TABLE _phase2_ids (
  key text PRIMARY KEY,
  val uuid NOT NULL
);

DO $$
DECLARE
  v_owner_a uuid := gen_random_uuid();
  v_acc_a uuid := gen_random_uuid();
  v_sup_a uuid := gen_random_uuid();
  v_drv_a uuid := gen_random_uuid();
  v_drv_a2 uuid := gen_random_uuid();
  v_acc_b uuid := gen_random_uuid();
  v_solo_u uuid := gen_random_uuid();
  v_comp_a uuid;
  v_comp_b uuid;
  v_veh_a uuid;
  v_veh_b uuid;
  v_veh_s uuid;
  v_driver_rec_a uuid;
  v_driver_rec_a2 uuid;
BEGIN
  INSERT INTO _phase2_ids (key, val) VALUES
    ('owner_a', v_owner_a),
    ('acc_a', v_acc_a),
    ('sup_a', v_sup_a),
    ('drv_a', v_drv_a),
    ('drv_a2', v_drv_a2),
    ('acc_b', v_acc_b),
    ('solo_u', v_solo_u);

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (v_owner_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p2-own-a@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_acc_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p2-acc-a@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_sup_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p2-sup-a@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_drv_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p2-drv-a@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_drv_a2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p2-drv-a2@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_acc_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p2-acc-b@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_solo_u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p2-solo@test.local', 'hash', now(), '{}', '{}', now(), now());

  INSERT INTO public.companies (name, owner_user_id, plan_code, status)
  VALUES ('Phase2 Comp A', v_owner_a, 'pro', 'active') RETURNING id INTO v_comp_a;

  INSERT INTO public.companies (name, owner_user_id, plan_code, status)
  VALUES ('Phase2 Comp B', v_acc_b, 'pro', 'active') RETURNING id INTO v_comp_b;

  INSERT INTO _phase2_ids (key, val) VALUES ('comp_a', v_comp_a), ('comp_b', v_comp_b);

  INSERT INTO public.company_members (company_id, user_id, role, status)
  VALUES
    (v_comp_a, v_owner_a, 'company', 'active'),
    (v_comp_a, v_acc_a, 'accountant', 'active'),
    (v_comp_a, v_sup_a, 'supervisor', 'active'),
    (v_comp_a, v_drv_a, 'driver', 'active'),
    (v_comp_a, v_drv_a2, 'driver', 'active'),
    (v_comp_b, v_acc_b, 'accountant', 'active');

  INSERT INTO public.vehicles (user_id, company_id, model, plate_number, mileage)
  VALUES (v_owner_a, v_comp_a, 'Corolla A', 'AA-111-AA', 10000) RETURNING id INTO v_veh_a;

  INSERT INTO public.vehicles (user_id, company_id, model, plate_number, mileage)
  VALUES (v_acc_b, v_comp_b, 'Corolla B', 'BB-222-BB', 20000) RETURNING id INTO v_veh_b;

  INSERT INTO public.vehicles (user_id, company_id, model, plate_number, mileage)
  VALUES (v_solo_u, NULL, 'Solo Car', 'SS-333-SS', 5000) RETURNING id INTO v_veh_s;

  INSERT INTO _phase2_ids (key, val) VALUES ('veh_a', v_veh_a), ('veh_b', v_veh_b), ('veh_s', v_veh_s);

  INSERT INTO public.drivers (user_id, company_id, auth_user_id, first_name, last_name, assigned_vehicle_id)
  VALUES (v_owner_a, v_comp_a, v_drv_a, 'Driver', 'One', v_veh_a) RETURNING id INTO v_driver_rec_a;

  INSERT INTO public.drivers (user_id, company_id, auth_user_id, first_name, last_name)
  VALUES (v_owner_a, v_comp_a, v_drv_a2, 'Driver', 'Two') RETURNING id INTO v_driver_rec_a2;

  INSERT INTO _phase2_ids (key, val) VALUES ('driver_rec_a', v_driver_rec_a), ('driver_rec_a2', v_driver_rec_a2);

  -- Finance records in A, B, and Solo
  INSERT INTO public.incomes (user_id, company_id, vehicle_id, date, amount, payment_method)
  VALUES
    (v_owner_a, v_comp_a, v_veh_a, current_date, 50000, 'cash'),
    (v_acc_b, v_comp_b, v_veh_b, current_date, 90000, 'cash'),
    (v_solo_u, NULL, v_veh_s, current_date, 25000, 'cash');

  -- Shifts in A for drv_a and drv_a2
  INSERT INTO public.shifts (user_id, company_id, driver_id, vehicle_id, start_mileage, total_revenue, fuel_cost, status)
  VALUES
    (v_drv_a, v_comp_a, v_driver_rec_a, v_veh_a, 10000, 30000, 5000, 'completed'),
    (v_drv_a2, v_comp_a, v_driver_rec_a2, v_veh_a, 10100, 40000, 6000, 'completed');

  -- Documents in A (one company doc, one assigned to drv_a)
  INSERT INTO public.documents (user_id, company_id, driver_id, doc_type, name, file_url, file_path)
  VALUES
    (v_owner_a, v_comp_a, NULL, 'assurance', 'Police Assurance Flotte', 'https://example.invalid/a', v_owner_a::text || '/flotte.pdf'),
    (v_owner_a, v_comp_a, v_driver_rec_a, 'permis', 'Permis Driver One', 'https://example.invalid/b', v_owner_a::text || '/permis-d1.pdf');
END $$;

DO $$
DECLARE
  v_owner_a uuid := (SELECT val FROM _phase2_ids WHERE key = 'owner_a');
  v_acc_a uuid := (SELECT val FROM _phase2_ids WHERE key = 'acc_a');
  v_sup_a uuid := (SELECT val FROM _phase2_ids WHERE key = 'sup_a');
  v_drv_a uuid := (SELECT val FROM _phase2_ids WHERE key = 'drv_a');
  v_solo_u uuid := (SELECT val FROM _phase2_ids WHERE key = 'solo_u');
  v_comp_a uuid := (SELECT val FROM _phase2_ids WHERE key = 'comp_a');
  v_comp_b uuid := (SELECT val FROM _phase2_ids WHERE key = 'comp_b');
  v_veh_a uuid := (SELECT val FROM _phase2_ids WHERE key = 'veh_a');
  v_veh_s uuid := (SELECT val FROM _phase2_ids WHERE key = 'veh_s');
  v_driver_rec_a uuid := (SELECT val FROM _phase2_ids WHERE key = 'driver_rec_a');
  v_driver_rec_a2 uuid := (SELECT val FROM _phase2_ids WHERE key = 'driver_rec_a2');

  v_count integer;
  v_blocked boolean;
BEGIN
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- 1. ACCOUNTANT A: reads Company A incomes (1), NOT Company B incomes (0)
  PERFORM set_config('request.jwt.claim.sub', v_acc_a::text, true);

  SELECT count(*) INTO v_count FROM public.incomes WHERE company_id = v_comp_a;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: accountant A expected 1 income in Comp A, got %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.incomes WHERE company_id = v_comp_b;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: accountant A read % incomes from Comp B', v_count;
  END IF;

  -- Accountant A can insert income in Comp A, blocked in Comp B
  INSERT INTO public.incomes (user_id, company_id, vehicle_id, date, amount, payment_method)
  VALUES (v_acc_a, v_comp_a, v_veh_a, current_date, 15000, 'mobile_money');

  v_blocked := false;
  BEGIN
    INSERT INTO public.incomes (user_id, company_id, date, amount, payment_method)
    VALUES (v_acc_a, v_comp_b, current_date, 15000, 'cash');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: accountant A inserted income into Comp B';
  END IF;

  -- 2. DRIVER A: zero access to incomes, expenses, recurring_expenses, invoices; reads assigned vehicle; reads only own shift & own document
  PERFORM set_config('request.jwt.claim.sub', v_drv_a::text, true);

  SELECT count(*) INTO v_count FROM public.incomes;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: driver A read % incomes', v_count;
  END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.incomes (user_id, company_id, vehicle_id, date, amount, payment_method)
    VALUES (v_drv_a, v_comp_a, v_veh_a, current_date, 1000, 'cash');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: driver A inserted income into Comp A';
  END IF;

  SELECT count(*) INTO v_count FROM public.vehicles WHERE id = v_veh_a;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: driver A could not read assigned vehicle';
  END IF;

  SELECT count(*) INTO v_count FROM public.shifts;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: driver A expected only 1 own shift, saw %', v_count;
  END IF;

  -- Driver A cannot insert a shift for Driver Two
  v_blocked := false;
  BEGIN
    INSERT INTO public.shifts (user_id, company_id, driver_id, vehicle_id, start_mileage)
    VALUES (v_drv_a, v_comp_a, v_driver_rec_a2, v_veh_a, 10200);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: driver A inserted shift for another driver';
  END IF;

  -- Driver A can insert own shift
  INSERT INTO public.shifts (user_id, company_id, driver_id, vehicle_id, start_mileage)
  VALUES (v_drv_a, v_comp_a, v_driver_rec_a, v_veh_a, 10200);

  -- Driver A sees only their own driver document (1, not the fleet doc)
  SELECT count(*) INTO v_count FROM public.documents WHERE company_id = v_comp_a;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: driver A expected 1 own document, saw %', v_count;
  END IF;

  -- Storage check: Driver A can access permis-d1.pdf but NOT flotte.pdf
  IF NOT public.can_access_document_storage_object(v_drv_a, v_owner_a::text || '/permis-d1.pdf', false) THEN
    RAISE EXCEPTION 'FAIL: driver A denied own storage document';
  END IF;
  IF public.can_access_document_storage_object(v_drv_a, v_owner_a::text || '/flotte.pdf', false) THEN
    RAISE EXCEPTION 'FAIL: driver A accessed company fleet storage document';
  END IF;

  -- 3. SUPERVISOR A: reads shifts & maintenance, NOT incomes
  PERFORM set_config('request.jwt.claim.sub', v_sup_a::text, true);

  SELECT count(*) INTO v_count FROM public.incomes;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: supervisor A read % incomes', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.shifts WHERE company_id = v_comp_a;
  IF v_count < 2 THEN
    RAISE EXCEPTION 'FAIL: supervisor A expected >= 2 shifts in Comp A, saw %', v_count;
  END IF;

  -- 4. SOLO USER: retains full access to own company_id IS NULL rows, zero access to companies
  PERFORM set_config('request.jwt.claim.sub', v_solo_u::text, true);

  SELECT count(*) INTO v_count FROM public.incomes;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: solo user expected 1 own income, got %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.vehicles;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: solo user expected 1 own vehicle, got %', v_count;
  END IF;

  INSERT INTO public.incomes (user_id, company_id, vehicle_id, date, amount, payment_method)
  VALUES (v_solo_u, NULL, v_veh_s, current_date, 12000, 'cash');

  v_blocked := false;
  BEGIN
    INSERT INTO public.incomes (user_id, company_id, date, amount, payment_method)
    VALUES (v_solo_u, v_comp_a, current_date, 1000, 'cash');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: solo user inserted into Comp A';
  END IF;

  RAISE NOTICE 'ALL PHASE 2 COMPANY DATA RLS TESTS PASSED';
END $$;

ROLLBACK;
