-- Tenant-aware authorization for FLOTTE-MANAGER.
-- This migration must run after the company/fleet schema migration.
-- It deliberately replaces legacy owner-only policies: PostgreSQL permissive
-- policies are OR-combined, so leaving an old policy would bypass tenant scope.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

-- A fleet manager may supervise several fleets, but only inside one company.
-- Derive company_id from the fleet (never trust a client-supplied value) and
-- reject assignments spanning multiple companies or users without the role.
CREATE OR REPLACE FUNCTION private.enforce_fleet_manager_company_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  _fleet_company_id uuid;
BEGIN
  SELECT f.company_id
    INTO _fleet_company_id
  FROM public.fleets AS f
  WHERE f.id = NEW.fleet_id;

  IF _fleet_company_id IS NULL THEN
    RAISE EXCEPTION 'Fleet % does not exist', NEW.fleet_id
      USING ERRCODE = '23503';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    WHERE ur.user_id = NEW.user_id
      AND ur.role = 'fleet_manager'::public.app_role
  ) THEN
    RAISE EXCEPTION 'User % is not a fleet manager', NEW.user_id
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.fleet_memberships AS fm
    WHERE fm.user_id = NEW.user_id
      AND fm.company_id <> _fleet_company_id
      AND fm.id IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION 'A fleet manager can only be assigned within one company'
      USING ERRCODE = '23514';
  END IF;

  NEW.company_id := _fleet_company_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_fleet_manager_company_scope
  ON public.fleet_memberships;
CREATE TRIGGER enforce_fleet_manager_company_scope
BEFORE INSERT OR UPDATE OF fleet_id, user_id
ON public.fleet_memberships
FOR EACH ROW
EXECUTE FUNCTION private.enforce_fleet_manager_company_scope();

REVOKE ALL ON FUNCTION private.enforce_fleet_manager_company_scope()
  FROM PUBLIC, anon, authenticated;

-- The frontend resolves exactly one role with maybeSingle(); enforce that
-- invariant in the database rather than relying on UI conventions.
ALTER TABLE public.user_roles
  DROP CONSTRAINT IF EXISTS user_roles_user_id_role_key;
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_single_role_per_user UNIQUE (user_id);

CREATE OR REPLACE FUNCTION private.has_app_role(_role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    WHERE ur.user_id = (SELECT auth.uid())
      AND ur.role = _role
  );
$$;

CREATE OR REPLACE FUNCTION private.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT private.has_app_role('admin'::public.app_role);
$$;

CREATE OR REPLACE FUNCTION private.is_company_manager(_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT _company_id IS NOT NULL
    AND private.has_app_role('manager'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.company_memberships AS cm
      WHERE cm.company_id = _company_id
        AND cm.user_id = (SELECT auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION private.can_access_company(_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT private.is_platform_admin()
      OR private.is_company_manager(_company_id);
$$;

CREATE OR REPLACE FUNCTION private.can_access_fleet(_fleet_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT _fleet_id IS NOT NULL
    AND (
      private.is_platform_admin()
      OR EXISTS (
        SELECT 1
        FROM public.fleets AS f
        WHERE f.id = _fleet_id
          AND private.is_company_manager(f.company_id)
      )
      OR (
        private.has_app_role('fleet_manager'::public.app_role)
        AND EXISTS (
          SELECT 1
          FROM public.fleet_memberships AS fm
          WHERE fm.fleet_id = _fleet_id
            AND fm.user_id = (SELECT auth.uid())
        )
      )
    );
$$;

CREATE OR REPLACE FUNCTION private.is_linked_driver(_driver_auth_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT _driver_auth_user_id IS NOT NULL
    AND _driver_auth_user_id = (SELECT auth.uid())
    AND private.has_app_role('driver'::public.app_role);
$$;

CREATE OR REPLACE FUNCTION private.is_driver_owner_in_tenant(
  _owner_user_id uuid,
  _company_id uuid,
  _fleet_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT _owner_user_id = (SELECT auth.uid())
    AND private.has_app_role('driver'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.drivers AS d
      WHERE d.auth_user_id = (SELECT auth.uid())
        AND d.company_id = _company_id
        AND d.fleet_id IS NOT DISTINCT FROM _fleet_id
    );
$$;

CREATE OR REPLACE FUNCTION private.is_current_driver_in_tenant(
  _driver_id uuid,
  _company_id uuid,
  _fleet_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT _driver_id IS NOT NULL
    AND private.has_app_role('driver'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.drivers AS d
      WHERE d.id = _driver_id
        AND d.auth_user_id = (SELECT auth.uid())
        AND d.company_id = _company_id
        AND d.fleet_id IS NOT DISTINCT FROM _fleet_id
    );
$$;

CREATE OR REPLACE FUNCTION private.is_current_driver_shift_in_tenant(
  _shift_id uuid,
  _company_id uuid,
  _fleet_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT _shift_id IS NOT NULL
    AND private.has_app_role('driver'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.shifts AS s
      JOIN public.drivers AS d ON d.id = s.driver_id
      WHERE s.id = _shift_id
        AND d.auth_user_id = (SELECT auth.uid())
        AND s.company_id = _company_id
        AND s.fleet_id IS NOT DISTINCT FROM _fleet_id
        AND d.company_id = _company_id
        AND d.fleet_id IS NOT DISTINCT FROM _fleet_id
    );
$$;

CREATE OR REPLACE FUNCTION private.is_self_user(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
  SELECT _user_id IS NOT NULL AND _user_id = (SELECT auth.uid());
$$;

CREATE OR REPLACE FUNCTION private.can_manage_fleet(_fleet_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT _fleet_id IS NOT NULL
    AND (
      private.is_platform_admin()
      OR EXISTS (
        SELECT 1
        FROM public.fleets AS f
        WHERE f.id = _fleet_id
          AND private.is_company_manager(f.company_id)
      )
    );
$$;

CREATE OR REPLACE FUNCTION private.can_read_company_membership(
  _company_id uuid,
  _user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT private.is_platform_admin()
      OR _user_id = (SELECT auth.uid())
      OR private.is_company_manager(_company_id);
$$;

CREATE OR REPLACE FUNCTION private.can_read_fleet_membership(
  _fleet_id uuid,
  _user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT private.is_platform_admin()
      OR _user_id = (SELECT auth.uid())
      OR private.can_manage_fleet(_fleet_id);
$$;

-- Restrict the legacy SECURITY DEFINER role lookup as well; the new policies
-- use private helpers, but authenticated clients may still need this RPC.
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

-- These helpers are callable only by authenticated API users, never anon/PUBLIC.
REVOKE ALL ON FUNCTION private.has_app_role(public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_platform_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_company_manager(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_access_company(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_access_fleet(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_linked_driver(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_driver_owner_in_tenant(uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_current_driver_in_tenant(uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_current_driver_shift_in_tenant(uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_self_user(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_manage_fleet(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_company_membership(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_fleet_membership(uuid, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.has_app_role(public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_company_manager(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_company(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_fleet(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_linked_driver(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_driver_owner_in_tenant(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_current_driver_in_tenant(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_current_driver_shift_in_tenant(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_self_user(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_manage_fleet(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_company_membership(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_fleet_membership(uuid, uuid) TO authenticated;

-- Remove every existing policy on the affected tables before creating the
-- definitive policies. This prevents legacy permissive policies from widening
-- access through PostgreSQL's OR semantics.
DO $$
DECLARE
  t text;
  p record;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'companies', 'fleets', 'company_memberships', 'fleet_memberships',
    'user_roles', 'profiles',
    'vehicles', 'drivers', 'incomes', 'expenses', 'maintenance',
    'recurring_expenses', 'shifts', 'documents',
    'vehicle_gps_devices', 'vehicle_gps_imports', 'vehicle_gps_points',
    'invoices', 'subscriptions', 'subscription_payments',
    'notification_log', 'notification_preferences', 'user_alert_settings'
  ]
  LOOP
    FOR p IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END;
$$;

-- Company and fleet directory.
CREATE POLICY companies_read_scoped
ON public.companies FOR SELECT TO authenticated
USING (private.can_access_company(id));

CREATE POLICY companies_admin_write
ON public.companies FOR ALL TO authenticated
USING (private.is_platform_admin())
WITH CHECK (private.is_platform_admin());

CREATE POLICY fleets_read_scoped
ON public.fleets FOR SELECT TO authenticated
USING (
  private.can_access_company(company_id)
  OR private.can_access_fleet(id)
);

CREATE POLICY fleets_admin_manager_write
ON public.fleets FOR INSERT TO authenticated
WITH CHECK (
  private.is_platform_admin()
  OR private.is_company_manager(company_id)
);

CREATE POLICY fleets_admin_manager_update
ON public.fleets FOR UPDATE TO authenticated
USING (
  private.is_platform_admin()
  OR private.is_company_manager(company_id)
)
WITH CHECK (
  private.is_platform_admin()
  OR private.is_company_manager(company_id)
);

CREATE POLICY fleets_admin_manager_delete
ON public.fleets FOR DELETE TO authenticated
USING (
  private.is_platform_admin()
  OR private.is_company_manager(company_id)
);

-- Only admins can create or change role assignments. Managers can read the
-- membership roster of their own company; each user can read their own row.
CREATE POLICY company_memberships_read_scoped
ON public.company_memberships FOR SELECT TO authenticated
USING (private.can_read_company_membership(company_id, user_id));

CREATE POLICY company_memberships_admin_write
ON public.company_memberships FOR ALL TO authenticated
USING (private.is_platform_admin())
WITH CHECK (private.is_platform_admin());

CREATE POLICY fleet_memberships_read_scoped
ON public.fleet_memberships FOR SELECT TO authenticated
USING (private.can_read_fleet_membership(fleet_id, user_id));

CREATE POLICY fleet_memberships_admin_manager_insert
ON public.fleet_memberships FOR INSERT TO authenticated
WITH CHECK (private.can_manage_fleet(fleet_id));

CREATE POLICY fleet_memberships_admin_manager_update
ON public.fleet_memberships FOR UPDATE TO authenticated
USING (private.can_manage_fleet(fleet_id))
WITH CHECK (private.can_manage_fleet(fleet_id));

CREATE POLICY fleet_memberships_admin_manager_delete
ON public.fleet_memberships FOR DELETE TO authenticated
USING (private.can_manage_fleet(fleet_id));

-- Role assignments are never self-service. Users may only read their own role;
-- the global admin can manage all role rows.
CREATE POLICY user_roles_read_self_or_admin
ON public.user_roles FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR private.is_platform_admin()
);

CREATE POLICY user_roles_admin_insert
ON public.user_roles FOR INSERT TO authenticated
WITH CHECK (private.is_platform_admin());

CREATE POLICY user_roles_admin_update
ON public.user_roles FOR UPDATE TO authenticated
USING (private.is_platform_admin())
WITH CHECK (private.is_platform_admin());

CREATE POLICY user_roles_admin_delete
ON public.user_roles FOR DELETE TO authenticated
USING (private.is_platform_admin());

CREATE POLICY profiles_read_self_or_admin
ON public.profiles FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR private.is_platform_admin()
);

CREATE POLICY profiles_insert_self
ON public.profiles FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY profiles_update_self_or_admin
ON public.profiles FOR UPDATE TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR private.is_platform_admin()
)
WITH CHECK (
  user_id = (SELECT auth.uid())
  OR private.is_platform_admin()
);

CREATE POLICY profiles_delete_self_or_admin
ON public.profiles FOR DELETE TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR private.is_platform_admin()
);

-- Fleet-scoped operational records. Drivers can read their own records only
-- when they are linked to a driver profile in that exact company/fleet.
DO $$
DECLARE
  t text;
  tenant_predicate text;
  select_predicate text;
  insert_predicate text;
  update_predicate text;
  delete_predicate text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'vehicles', 'drivers', 'incomes', 'expenses', 'maintenance',
    'recurring_expenses', 'shifts', 'documents',
    'vehicle_gps_devices', 'vehicle_gps_imports', 'vehicle_gps_points'
  ]
  LOOP
    tenant_predicate :=
      'private.is_platform_admin() ' ||
      'OR private.can_access_company(company_id) ' ||
      'OR private.can_access_fleet(fleet_id)';

    select_predicate := '(' || tenant_predicate ||
      ') OR private.is_driver_owner_in_tenant(user_id, company_id, fleet_id)';

    IF t = 'drivers' THEN
      select_predicate := select_predicate ||
        ' OR private.is_linked_driver(auth_user_id)';
    ELSIF t = 'vehicles' THEN
      select_predicate := select_predicate ||
        ' OR private.is_current_driver_in_tenant(assigned_driver_id, company_id, fleet_id)';
    ELSIF t = 'shifts' THEN
      select_predicate := select_predicate ||
        ' OR (private.is_current_driver_in_tenant(driver_id, company_id, fleet_id) AND user_id = (SELECT auth.uid()))';
    ELSIF t IN ('incomes', 'expenses') THEN
      select_predicate := select_predicate ||
        ' OR private.is_current_driver_shift_in_tenant(shift_id, company_id, fleet_id)';
    END IF;

    -- Driver write access is intentionally narrower than read access:
    -- only their own shift can be created/updated; all other writes require
    -- company-manager, assigned-fleet-manager, or global-admin scope.
    insert_predicate := '(' || tenant_predicate || ')';
    update_predicate := '(' || tenant_predicate || ')';
    delete_predicate := '(' || tenant_predicate || ')';

    IF t = 'shifts' THEN
      insert_predicate := insert_predicate ||
        ' OR (private.is_current_driver_in_tenant(driver_id, company_id, fleet_id) AND user_id = (SELECT auth.uid()))';
      update_predicate := update_predicate ||
        ' OR (private.is_current_driver_in_tenant(driver_id, company_id, fleet_id) AND user_id = (SELECT auth.uid()))';
    END IF;

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)',
      t || '_tenant_select', t, select_predicate
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',
      t || '_tenant_insert', t, insert_predicate
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
      t || '_tenant_update', t, update_predicate, update_predicate
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (%s)',
      t || '_tenant_delete', t, delete_predicate
    );
  END LOOP;
END;
$$;

-- Company-level billing and platform-to-company records. Fleet managers and
-- drivers deliberately receive no access to invoices or subscription data.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'invoices', 'subscriptions', 'subscription_payments'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (private.can_access_company(company_id)) WITH CHECK (private.can_access_company(company_id))',
      t || '_company_admin_manager', t
    );
  END LOOP;
END;
$$;

-- Per-user notification settings remain private to the user, while company
-- managers can administer/read settings belonging to their own company.
CREATE POLICY notification_log_read_scoped
ON public.notification_log FOR SELECT TO authenticated
USING (
  private.is_platform_admin()
  OR private.can_access_company(company_id)
  OR private.is_self_user(user_id)
);

CREATE POLICY notification_preferences_all_scoped
ON public.notification_preferences FOR ALL TO authenticated
USING (
  private.is_platform_admin()
  OR private.can_access_company(company_id)
  OR private.is_self_user(user_id)
)
WITH CHECK (
  private.is_platform_admin()
  OR private.can_access_company(company_id)
  OR private.is_self_user(user_id)
);

CREATE POLICY user_alert_settings_all_scoped
ON public.user_alert_settings FOR ALL TO authenticated
USING (
  private.is_platform_admin()
  OR private.can_access_company(company_id)
  OR private.is_self_user(user_id)
)
WITH CHECK (
  private.is_platform_admin()
  OR private.can_access_company(company_id)
  OR private.is_self_user(user_id)
);

-- Keep helper functions out of the exposed API surface.
COMMENT ON SCHEMA private IS 'Internal authorization helpers for tenant-aware RLS; not exposed through the Supabase Data API.';
