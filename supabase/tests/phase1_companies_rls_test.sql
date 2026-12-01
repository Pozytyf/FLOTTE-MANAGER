-- Phase 1 Acceptance Tests (psql)
-- Run with: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase1_companies_rls_test.sql
-- Wrapped in BEGIN ... ROLLBACK so zero test data persists.

BEGIN;

CREATE TEMP TABLE _phase1_ids (
  key text PRIMARY KEY,
  val uuid NOT NULL
);

DO $$
DECLARE
  v_owner_id uuid := gen_random_uuid();
  v_company_admin_id uuid := gen_random_uuid();
  v_manager_id uuid := gen_random_uuid();
  v_driver_id uuid := gen_random_uuid();
  v_outsider_id uuid := gen_random_uuid();
  v_company_id uuid;
BEGIN
  INSERT INTO _phase1_ids (key, val) VALUES
    ('owner', v_owner_id),
    ('company_admin', v_company_admin_id),
    ('manager', v_manager_id),
    ('driver', v_driver_id),
    ('outsider', v_outsider_id);

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (v_owner_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p1-owner@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_company_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p1-company@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_manager_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p1-manager@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_driver_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p1-driver@test.local', 'hash', now(), '{}', '{}', now(), now()),
    (v_outsider_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p1-outsider@test.local', 'hash', now(), '{}', '{}', now(), now());

  INSERT INTO public.companies (name, owner_user_id, plan_code, status)
  VALUES ('Phase1 Test Co', v_owner_id, 'pro', 'active')
  RETURNING id INTO v_company_id;

  INSERT INTO _phase1_ids (key, val) VALUES ('company', v_company_id);

  INSERT INTO public.company_members (company_id, user_id, role, status)
  VALUES
    (v_company_id, v_owner_id, 'company', 'active'),
    (v_company_id, v_company_admin_id, 'company', 'active'),
    (v_company_id, v_manager_id, 'manager', 'active'),
    (v_company_id, v_driver_id, 'driver', 'active');
END $$;

-- Execute security assertions as authenticated actors
DO $$
DECLARE
  v_owner_id uuid := (SELECT val FROM _phase1_ids WHERE key = 'owner');
  v_company_admin_id uuid := (SELECT val FROM _phase1_ids WHERE key = 'company_admin');
  v_manager_id uuid := (SELECT val FROM _phase1_ids WHERE key = 'manager');
  v_driver_id uuid := (SELECT val FROM _phase1_ids WHERE key = 'driver');
  v_outsider_id uuid := (SELECT val FROM _phase1_ids WHERE key = 'outsider');
  v_company_id uuid := (SELECT val FROM _phase1_ids WHERE key = 'company');

  v_blocked boolean;
  v_role_check text;
  v_name_check text;
  v_inserted_plan text;
  v_inserted_status text;
  v_inserted_expires timestamptz;
  v_rows integer;
BEGIN
  -- Act as MANAGER
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_manager_id::text, true);

  -- (a1) Manager cannot promote self to owner
  UPDATE public.company_members
  SET role = 'owner'
  WHERE company_id = v_company_id AND user_id = v_manager_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'FAIL (a1): manager updated own row';
  END IF;

  -- (a2) Manager cannot promote driver to owner (RLS WITH CHECK blocks >= actor level)
  v_blocked := false;
  BEGIN
    UPDATE public.company_members
    SET role = 'owner'
    WHERE company_id = v_company_id AND user_id = v_driver_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL (a2): manager was able to promote driver to owner';
  END IF;

  -- (a3) Manager cannot promote driver to manager (equal level)
  v_blocked := false;
  BEGIN
    UPDATE public.company_members
    SET role = 'manager'
    WHERE company_id = v_company_id AND user_id = v_driver_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL (a3): manager was able to promote driver to manager';
  END IF;

  -- (b) Manager cannot change owner_user_id on companies
  v_blocked := false;
  BEGIN
    UPDATE public.companies
    SET owner_user_id = v_manager_id
    WHERE id = v_company_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL (b): manager was able to change owner_user_id';
  END IF;

  -- (c1) Manager cannot change plan_code on companies
  v_blocked := false;
  BEGIN
    UPDATE public.companies
    SET plan_code = 'flotte'
    WHERE id = v_company_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL (c1): manager was able to change plan_code';
  END IF;

  -- (c2) Manager CAN still edit allowed metadata columns like name
  UPDATE public.companies
  SET name = 'Phase1 Renamed Co'
  WHERE id = v_company_id
  RETURNING name INTO v_name_check;
  IF v_name_check <> 'Phase1 Renamed Co' THEN
    RAISE EXCEPTION 'FAIL (c2): manager could not update allowed company name';
  END IF;

  -- Act as COMPANY ADMIN (non-owner_user_id)
  PERFORM set_config('request.jwt.claim.sub', v_company_admin_id::text, true);

  -- Company admin cannot remove owner_user_id
  DELETE FROM public.company_members
  WHERE company_id = v_company_id AND user_id = v_owner_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'FAIL (owner protection): company admin deleted owner_user_id';
  END IF;

  -- Company admin cannot demote owner_user_id
  UPDATE public.company_members
  SET role = 'driver'
  WHERE company_id = v_company_id AND user_id = v_owner_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'FAIL (owner protection): company admin modified owner_user_id role';
  END IF;

  -- Act as OUTSIDER normal user
  PERFORM set_config('request.jwt.claim.sub', v_outsider_id::text, true);

  -- (d) Normal user cannot create a company with plan_code='flotte' (forced to 'free', NULL, 'active')
  INSERT INTO public.companies (name, owner_user_id, plan_code, plan_expires_at, status)
  VALUES ('Outsider Attempt Co', v_outsider_id, 'flotte', now() + interval '1 year', 'suspended')
  RETURNING plan_code, plan_expires_at, status
  INTO v_inserted_plan, v_inserted_expires, v_inserted_status;

  IF v_inserted_plan <> 'free' OR v_inserted_expires IS NOT NULL OR v_inserted_status <> 'active' THEN
    RAISE EXCEPTION 'FAIL (d): outsider created company with plan=%, expires=%, status=%',
      v_inserted_plan, v_inserted_expires, v_inserted_status;
  END IF;

  -- Verify owner_user_id row integrity as postgres
  EXECUTE 'RESET ROLE';
  SELECT role INTO v_role_check
  FROM public.company_members
  WHERE company_id = v_company_id AND user_id = v_manager_id;
  IF v_role_check <> 'manager' THEN
    RAISE EXCEPTION 'FAIL: manager role mutated to %', v_role_check;
  END IF;

  -- Verify last company/owner deletion protection
  v_blocked := false;
  BEGIN
    DELETE FROM public.company_members
    WHERE company_id = v_company_id AND role IN ('company', 'owner');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: deleted all company/owner members';
  END IF;

  RAISE NOTICE 'ALL PHASE 1 SECURITY TESTS PASSED';
END $$;

ROLLBACK;
