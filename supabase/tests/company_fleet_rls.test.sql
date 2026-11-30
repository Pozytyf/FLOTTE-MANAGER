-- Tenant isolation regression tests.
-- Run after migrations with: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(29);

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
SELECT is((SELECT count(*)::int FROM public.companies), 0, 'fleet manager has no company-wide directory access');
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
SELECT is((SELECT count(*)::int FROM public.companies), 0, 'driver cannot browse the company directory');

-- The global admin can see all tenants and operational rows.
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
SELECT is((SELECT count(*)::int FROM public.companies), 2, 'admin sees every company');
SELECT is((SELECT count(*)::int FROM public.vehicles), 3, 'admin sees every vehicle');
SELECT is((SELECT count(*)::int FROM public.invoices), 2, 'admin sees billing records for all companies');

SELECT throws_ok(
  $$INSERT INTO public.user_roles (user_id, role)
    VALUES ('10000000-0000-4000-8000-000000000001', 'driver')$$,
  '23505',
  'duplicate key value violates unique constraint "user_roles_single_role_per_user"'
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

SELECT * FROM finish();
ROLLBACK;
