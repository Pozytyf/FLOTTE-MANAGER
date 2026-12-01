-- Tenant isolation regression tests.
-- Run after migrations with: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(65);

-- Synthetic users are transaction-scoped and never reach a deployed project.
INSERT INTO auth.users (id, aud, role, email, encrypted_password, email_confirmed_at)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'manager-a@test.invalid', '', now()),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'manager-b@test.invalid', '', now()),
  ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'fleet-a1@test.invalid', '', now()),
  ('10000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'platform-admin@test.invalid', '', now()),
  ('10000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'driver-a1@test.invalid', '', now());

-- The auth.users trigger creates the default driver role. Promote the
-- synthetic fixtures to their intended single role before tenant membership.
UPDATE public.user_roles
SET role = CASE user_id
  WHEN '10000000-0000-4000-8000-000000000001' THEN 'manager'::public.app_role
  WHEN '10000000-0000-4000-8000-000000000002' THEN 'manager'::public.app_role
  WHEN '10000000-0000-4000-8000-000000000003' THEN 'fleet_manager'::public.app_role
  WHEN '10000000-0000-4000-8000-000000000004' THEN 'admin'::public.app_role
  ELSE 'driver'::public.app_role
END
WHERE user_id IN (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000005'
);

INSERT INTO public.companies (id, name) VALUES
  ('20000000-0000-4000-8000-000000000001', 'Company A'),
  ('20000000-0000-4000-8000-000000000002', 'Company B');

INSERT INTO public.fleets (id, company_id, name) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'A - Fleet 1'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'A - Fleet 2'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'B - Fleet 1');

INSERT INTO public.company_memberships (company_id, user_id) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002');

INSERT INTO public.fleet_memberships (fleet_id, user_id) VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003');

INSERT INTO public.drivers (id, user_id, company_id, fleet_id, auth_user_id, first_name, last_name)
VALUES ('50000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000005', 'Driver', 'A1');

-- Set the JWT identity for the SECURITY DEFINER vehicle-limit trigger. The
-- fixture vehicles belong to the synthetic platform admin, so the trigger
-- must evaluate the same identity that owns those rows.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);

INSERT INTO public.vehicles (id, user_id, company_id, fleet_id, assigned_driver_id, model, plate_number)
VALUES
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'Model A1', 'TEST-A1'),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', NULL, 'Model A2', 'TEST-A2'),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', NULL, 'Model B1', 'TEST-B1');

INSERT INTO public.invoices (id, user_id, company_id, invoice_number, client_name)
VALUES
  ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', 'TEST-INV-A', 'Client A'),
  ('60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002', 'TEST-INV-B', 'Client B');


SET LOCAL ROLE authenticated;

-- Manager A: both fleets in company A, never company B.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
SELECT is((SELECT count(*)::int FROM public.companies), 1, 'manager sees only their company');
SELECT is((SELECT count(*)::int FROM public.fleets), 2, 'manager sees every fleet in their company');
SELECT is((SELECT count(*)::int FROM public.vehicles), 2, 'manager sees all vehicles in their company');
SELECT is((SELECT count(*)::int FROM public.invoices), 1, 'manager sees billing records for their company only');

-- Manager B: no rows from company A.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
SELECT is((SELECT count(*)::int FROM public.companies), 1, 'second manager sees only the second company');
SELECT is((SELECT count(*)::int FROM public.fleets), 1, 'second manager sees only the second company fleet');
SELECT is((SELECT count(*)::int FROM public.vehicles), 1, 'second manager cannot read company A vehicles');
SELECT is((SELECT count(*)::int FROM public.invoices), 1, 'second manager sees only their company invoices');

SELECT throws_ok(
  $$INSERT INTO public.fleet_memberships (fleet_id, user_id)
    VALUES ('30000000-0000-4000-8000-000000000003',
            '10000000-0000-4000-8000-000000000003')$$,
  '23514',
  'A fleet manager can only be assigned within one company'
);

-- Fleet manager: only the one explicitly assigned fleet.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
SELECT is((SELECT count(*)::int FROM public.companies), 1, 'fleet manager can see only their assigned company label');
SELECT is((SELECT count(*)::int FROM public.fleets), 1, 'fleet manager sees only assigned fleet');
SELECT is((SELECT count(*)::int FROM public.vehicles), 1, 'fleet manager sees only assigned fleet vehicles');
SELECT is((SELECT count(*)::int FROM public.invoices), 0, 'fleet manager cannot access company-wide billing records');

-- A fleet manager cannot create data in an unassigned company's fleet.
SELECT throws_ok(
  $$INSERT INTO public.vehicles (user_id, company_id, fleet_id, model, plate_number)
    VALUES ('10000000-0000-4000-8000-000000000003',
            '20000000-0000-4000-8000-000000000002',
            '30000000-0000-4000-8000-000000000003',
            'Forbidden', 'NO-ACCESS')$$,
  '42501',
  'new row violates row-level security policy for table "vehicles"'
);

-- Driver: only their linked driver profile and assigned vehicle, not the company directory.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000005', true);
SELECT is((SELECT count(*)::int FROM public.drivers), 1, 'driver sees only their linked driver profile');
SELECT is((SELECT count(*)::int FROM public.vehicles), 1, 'driver sees only their assigned vehicle');
SELECT is((SELECT count(*)::int FROM public.companies), 1, 'driver can resolve only their linked company');
SELECT is((SELECT count(*)::int FROM public.fleets), 1, 'driver can resolve only their assigned fleet');

-- The global admin can see all tenants and operational rows.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
SELECT is((SELECT count(*)::int FROM public.companies), 2, 'admin sees every company');
SELECT is((SELECT count(*)::int FROM public.vehicles), 3, 'admin sees every vehicle');
SELECT is((SELECT count(*)::int FROM public.invoices), 2, 'admin sees billing records for all companies');

-- The production hardening migration must not leave duplicate permissive
-- SELECT policies or uncovered foreign keys on the tenant schema.
SELECT is((
  SELECT count(*)::int FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'companies'
    AND cmd = 'SELECT' AND 'authenticated' = ANY(roles)
), 1, 'companies has one authenticated SELECT policy after consolidation');
SELECT is((
  SELECT count(*)::int FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'company_memberships'
    AND cmd = 'SELECT' AND 'authenticated' = ANY(roles)
), 1, 'company memberships has one authenticated SELECT policy after consolidation');
SELECT is((
  SELECT count(*)::int FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'documents'
    AND cmd = 'SELECT' AND 'authenticated' = ANY(roles)
), 1, 'documents has one authenticated SELECT policy after consolidation');
WITH fks AS (
  SELECT c.conrelid, c.conname,
         array_agg(a.attname ORDER BY u.ord) AS cols
  FROM pg_constraint c
  CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY u(attnum, ord)
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
  WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
  GROUP BY c.conrelid, c.conname
), idx AS (
  SELECT i.indrelid, i.indexrelid,
         array_agg(a.attname ORDER BY u.ord)
           FILTER (WHERE u.ord <= i.indnkeyatts) AS cols
  FROM pg_index i
  CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY u(attnum, ord)
  LEFT JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = u.attnum
  WHERE i.indisvalid AND i.indisready
  GROUP BY i.indrelid, i.indexrelid, i.indnkeyatts
)
SELECT is((
  SELECT count(*)::int FROM fks f
  WHERE NOT EXISTS (
    SELECT 1 FROM idx x
    WHERE x.indrelid = f.conrelid
      AND x.cols[1:cardinality(f.cols)] = f.cols
  )
), 0, 'all public foreign keys have a covering index');
SELECT is((
  SELECT count(*)::int
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = ANY(ARRAY[
      'call_notification_function',
      'handle_new_user',
      'handle_new_user_role',
      'incomes_notify_after_insert'
    ])
    AND p.prosecdef
    AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp']
), (
  SELECT count(*)::int
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = ANY(ARRAY[
      'call_notification_function',
      'handle_new_user',
      'handle_new_user_role',
      'incomes_notify_after_insert'
    ])
    AND p.prosecdef
), 'all present legacy SECURITY DEFINER trigger functions use a fixed safe search path');

INSERT INTO public.user_roles (user_id, role)
VALUES ('10000000-0000-4000-8000-000000000004', 'driver');
SELECT is(
  (SELECT count(*)::int FROM public.user_roles
   WHERE user_id = '10000000-0000-4000-8000-000000000004'),
  2,
  'platform admin may retain an additional driver capability'
);

-- Authenticated users cannot promote themselves or assign their own roles.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
SELECT throws_ok(
  $$INSERT INTO public.user_roles (user_id, role)
    VALUES ('10000000-0000-4000-8000-000000000003', 'admin')$$,
  '42501',
  'new row violates row-level security policy for table "user_roles"'
);


-- Security-definer API exposure and role enumeration protections.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
SELECT is(public.has_role('10000000-0000-4000-8000-000000000001', 'manager'::public.app_role), true,
  'authenticated user can resolve their own role');
SELECT is(public.has_role('10000000-0000-4000-8000-000000000002', 'manager'::public.app_role), false,
  'authenticated user cannot enumerate another account role');
SELECT is(has_function_privilege('anon', 'public.has_role(uuid,public.app_role)', 'EXECUTE'), false,
  'anonymous users cannot call the role lookup');
SELECT is(has_function_privilege('authenticated', 'public.effective_plan(uuid)', 'EXECUTE'), false,
  'plan helper is not exposed as an authenticated RPC');
SELECT is(has_function_privilege('authenticated', 'public.enforce_vehicle_limit()', 'EXECUTE'), false,
  'vehicle limit trigger is not exposed as an authenticated RPC');
SELECT is(has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE'), false,
  'profile trigger is not exposed as an authenticated RPC');
SELECT is(has_function_privilege('authenticated', 'public.handle_new_user_role()', 'EXECUTE'), false,
  'role bootstrap trigger is not exposed as an authenticated RPC');

SELECT is(has_function_privilege('anon', 'public.effective_plan(uuid)', 'EXECUTE'), false,
  'anonymous users cannot call the effective plan helper');
SELECT is(has_function_privilege('anon', 'public.plan_vehicle_limit(text)', 'EXECUTE'), false,
  'anonymous users cannot call the vehicle plan limit helper');
SELECT is(has_function_privilege('anon', 'public.enforce_vehicle_limit()', 'EXECUTE'), false,
  'anonymous users cannot call the vehicle limit trigger');
SELECT is(has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE'), false,
  'anonymous users cannot call the profile trigger');
SELECT is(has_function_privilege('anon', 'public.handle_new_user_role()', 'EXECUTE'), false,
  'anonymous users cannot call the role bootstrap trigger');
SELECT is(has_function_privilege('anon', 'public.start_shift(uuid,integer,text)', 'EXECUTE'), false,
  'anonymous users cannot start shifts');
SELECT is(has_function_privilege('anon', 'public.close_shift(uuid,integer,numeric,numeric,text,date)', 'EXECUTE'), false,
  'anonymous users cannot close shifts');
SELECT is(has_function_privilege('anon', 'public.import_vehicle_gps_history(uuid,jsonb,text,text,text,boolean)', 'EXECUTE'), false,
  'anonymous users cannot import GPS history');
SELECT is(has_function_privilege('anon', 'public.register_teltonika_device(uuid,text)', 'EXECUTE'), false,
  'anonymous users cannot register GPS devices');
SELECT is(has_function_privilege('anon', 'public.unregister_teltonika_device(uuid)', 'EXECUTE'), false,
  'anonymous users cannot unregister GPS devices');
SELECT is(has_function_privilege('authenticated', 'public.plan_vehicle_limit(text)', 'EXECUTE'), false,
  'vehicle plan limit helper is not exposed as an authenticated RPC');

-- The service-role API has no auth.uid(); the SECURITY DEFINER trigger must
-- still read the persisted owner's plan instead of treating every owner as free.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', 'service_role', true);
INSERT INTO public.subscriptions (user_id, company_id, plan, status, current_period_end)
VALUES (
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'flotte', 'active', now() + interval '1 year'
)
ON CONFLICT (user_id) DO UPDATE
SET company_id = EXCLUDED.company_id, plan = EXCLUDED.plan,
    status = EXCLUDED.status, current_period_end = EXCLUDED.current_period_end;
SELECT lives_ok(
  $q$INSERT INTO public.vehicles (user_id, company_id, fleet_id, model, plate_number)
    VALUES
      ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Service seed 1', 'SERVICE-SEED-1'),
      ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Service seed 2', 'SERVICE-SEED-2')$q$,
  'service-role provisioning honors the owner fleet plan when auth.uid() is null'
);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);


-- Exercise transactional shift workflows as a company manager and a linked
-- driver. The RPCs must derive company/fleet from the locked vehicle/shift.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
SELECT is(
  public.start_shift('40000000-0000-4000-8000-000000000002', 0, 'manager tenant test')->>'status',
  'started',
  'company manager can start a shift in their company'
);
SELECT is(
  public.close_shift(
    (SELECT id FROM public.shifts WHERE vehicle_id = '40000000-0000-4000-8000-000000000002' AND status = 'active'),
    5, 100, 10, 'manager tenant test', current_date
  )->>'status',
  'closed',
  'company manager can close a shift in their company'
);
SELECT is(
  (SELECT count(*)::int FROM public.incomes
   WHERE company_id = '20000000-0000-4000-8000-000000000001'
     AND fleet_id = '30000000-0000-4000-8000-000000000002'
     AND vehicle_id = '40000000-0000-4000-8000-000000000002'),
  1,
  'shift closure writes income into the vehicle tenant'
);
SELECT is(
  (SELECT count(*)::int FROM public.expenses
   WHERE company_id = '20000000-0000-4000-8000-000000000001'
     AND fleet_id = '30000000-0000-4000-8000-000000000002'
     AND vehicle_id = '40000000-0000-4000-8000-000000000002'),
  1,
  'shift closure writes fuel expense into the vehicle tenant'
);


SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
SELECT throws_ok(
  $q$SELECT public.start_shift('40000000-0000-4000-8000-000000000002', 5, 'cross-company attempt')$q$,
  '42501',
  'vehicle_not_found_or_forbidden',
  'manager from company B cannot start a shift in company A'
);

SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
SELECT is(
  public.start_shift('40000000-0000-4000-8000-000000000001', 0, 'fleet manager tenant test')->>'status',
  'started',
  'fleet manager can start a shift in an assigned fleet'
);
SELECT is(
  public.close_shift(
    (SELECT id FROM public.shifts WHERE vehicle_id = '40000000-0000-4000-8000-000000000001' AND status = 'active'),
    1, 50, 5, 'fleet manager tenant test', current_date
  )->>'status',
  'closed',
  'fleet manager can close a shift in an assigned fleet'
);
SELECT throws_ok(
  $q$SELECT public.start_shift('40000000-0000-4000-8000-000000000002', 5, 'unassigned fleet attempt')$q$,
  '42501',
  'vehicle_not_found_or_forbidden',
  'fleet manager cannot start a shift in an unassigned fleet'
);

SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000005', true);
SELECT is(
  public.start_shift('40000000-0000-4000-8000-000000000001', 1, 'driver tenant test')->>'status',
  'started',
  'linked driver can start a shift only with their assigned vehicle'
);
SELECT is(
  public.close_shift(
    (SELECT id FROM public.shifts WHERE vehicle_id = '40000000-0000-4000-8000-000000000001' AND status = 'active'),
    2, 25, 5, 'driver tenant test', current_date
  )->>'status',
  'closed',
  'linked driver can close their own tenant shift'
);


-- The second manager can perform the same transactional workflow in company B.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
SELECT is(
  public.start_shift('40000000-0000-4000-8000-000000000003', 0, 'company B manager test')->>'status',
  'started',
  'company B manager can start a shift in company B'
);
SELECT is(
  public.close_shift(
    (SELECT id FROM public.shifts WHERE vehicle_id = '40000000-0000-4000-8000-000000000003' AND status = 'active'),
    1, 40, 4, 'company B manager test', current_date
  )->>'status',
  'closed',
  'company B manager can close a shift in company B'
);

-- Platform admin retains global operational access across both companies.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
SELECT is(
  public.start_shift('40000000-0000-4000-8000-000000000003', 1, 'platform admin test')->>'status',
  'started',
  'platform admin can start a shift across company boundaries'
);
SELECT is(
  public.close_shift(
    (SELECT id FROM public.shifts WHERE vehicle_id = '40000000-0000-4000-8000-000000000003' AND status = 'active'),
    2, 30, 3, 'platform admin test', current_date
  )->>'status',
  'closed',
  'platform admin can close a shift across company boundaries'
);

SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000005', true);
SELECT throws_ok(
  $q$SELECT public.start_shift('40000000-0000-4000-8000-000000000003', 2, 'unassigned vehicle attempt')$q$,
  '42501',
  'vehicle_not_found_or_forbidden',
  'driver cannot start a shift with another company vehicle'
);


SELECT is(
  (SELECT count(*)::int FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'companies'
     AND cmd = 'SELECT' AND 'authenticated'::name = ANY(roles)),
  1,
  'companies have one consolidated authenticated SELECT policy'
);
SELECT is(
  (SELECT count(*)::int FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'company_memberships'
     AND cmd = 'SELECT' AND 'authenticated'::name = ANY(roles)),
  1,
  'company memberships have one consolidated authenticated SELECT policy'
);
SELECT is(
  (SELECT count(*)::int FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'documents'
     AND cmd = 'SELECT' AND 'authenticated'::name = ANY(roles)),
  1,
  'documents have one consolidated authenticated SELECT policy'
);

SELECT * FROM finish();
ROLLBACK;
