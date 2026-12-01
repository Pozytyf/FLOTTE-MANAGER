-- Reduce permissive policy fan-out and cover tenant/ownership foreign keys.
-- These indexes keep tenant filters and cascading relationship checks efficient
-- as companies, fleets, and operational records grow.

CREATE INDEX IF NOT EXISTS companies_created_by_idx
  ON public.companies(created_by);
CREATE INDEX IF NOT EXISTS documents_driver_id_idx
  ON public.documents(driver_id);
CREATE INDEX IF NOT EXISTS documents_vehicle_id_idx
  ON public.documents(vehicle_id);
CREATE INDEX IF NOT EXISTS drivers_assigned_vehicle_id_idx
  ON public.drivers(assigned_vehicle_id);
CREATE INDEX IF NOT EXISTS expenses_user_id_idx
  ON public.expenses(user_id);
CREATE INDEX IF NOT EXISTS incomes_user_id_idx
  ON public.incomes(user_id);
CREATE INDEX IF NOT EXISTS maintenance_user_id_idx
  ON public.maintenance(user_id);
CREATE INDEX IF NOT EXISTS vehicles_user_id_idx
  ON public.vehicles(user_id);
CREATE INDEX IF NOT EXISTS fleet_memberships_company_fleet_idx
  ON public.fleet_memberships(company_id, fleet_id);
CREATE INDEX IF NOT EXISTS fleet_memberships_company_id_idx
  ON public.fleet_memberships(company_id);
CREATE INDEX IF NOT EXISTS maintenance_vehicle_id_idx
  ON public.maintenance(vehicle_id);
CREATE INDEX IF NOT EXISTS notification_log_company_id_idx
  ON public.notification_log(company_id);
CREATE INDEX IF NOT EXISTS notification_preferences_company_id_idx
  ON public.notification_preferences(company_id);
CREATE INDEX IF NOT EXISTS recurring_expenses_vehicle_id_idx
  ON public.recurring_expenses(vehicle_id);
CREATE INDEX IF NOT EXISTS shifts_driver_id_idx
  ON public.shifts(driver_id);
CREATE INDEX IF NOT EXISTS shifts_vehicle_id_idx
  ON public.shifts(vehicle_id);
CREATE INDEX IF NOT EXISTS user_alert_settings_company_id_idx
  ON public.user_alert_settings(company_id);
CREATE INDEX IF NOT EXISTS vehicle_gps_devices_company_fleet_idx
  ON public.vehicle_gps_devices(company_id, fleet_id);
CREATE INDEX IF NOT EXISTS vehicle_gps_imports_company_fleet_idx
  ON public.vehicle_gps_imports(company_id, fleet_id);
CREATE INDEX IF NOT EXISTS vehicle_gps_points_company_fleet_idx
  ON public.vehicle_gps_points(company_id, fleet_id);
CREATE INDEX IF NOT EXISTS vehicle_gps_points_import_id_idx
  ON public.vehicle_gps_points(import_id);
CREATE INDEX IF NOT EXISTS vehicles_assigned_driver_id_idx
  ON public.vehicles(assigned_driver_id);

-- Admin access is already included in the scoped SELECT policies. Keep write
-- policies command-specific so they do not create a second permissive SELECT.
DROP POLICY IF EXISTS companies_admin_write ON public.companies;
CREATE POLICY companies_admin_insert
  ON public.companies FOR INSERT TO authenticated
  WITH CHECK (private.is_platform_admin());
CREATE POLICY companies_admin_update
  ON public.companies FOR UPDATE TO authenticated
  USING (private.is_platform_admin())
  WITH CHECK (private.is_platform_admin());
CREATE POLICY companies_admin_delete
  ON public.companies FOR DELETE TO authenticated
  USING (private.is_platform_admin());

DROP POLICY IF EXISTS company_memberships_admin_write ON public.company_memberships;
CREATE POLICY company_memberships_admin_insert
  ON public.company_memberships FOR INSERT TO authenticated
  WITH CHECK (private.is_platform_admin());
CREATE POLICY company_memberships_admin_update
  ON public.company_memberships FOR UPDATE TO authenticated
  USING (private.is_platform_admin())
  WITH CHECK (private.is_platform_admin());
CREATE POLICY company_memberships_admin_delete
  ON public.company_memberships FOR DELETE TO authenticated
  USING (private.is_platform_admin());

-- Merge linked-driver document visibility into the tenant SELECT policy rather
-- than keeping two permissive SELECT policies on the same table.
DROP POLICY IF EXISTS documents_driver_read_linked ON public.documents;
DROP POLICY IF EXISTS documents_tenant_select ON public.documents;
CREATE POLICY documents_tenant_select
  ON public.documents FOR SELECT TO authenticated
  USING (
    private.is_platform_admin()
    OR private.can_access_company(company_id)
    OR private.can_access_fleet(fleet_id)
    OR private.is_driver_owner_in_tenant(user_id, company_id, fleet_id)
    OR private.is_current_driver_in_tenant(driver_id, company_id, fleet_id)
    OR EXISTS (
      SELECT 1
      FROM public.vehicles AS v
      WHERE v.id = documents.vehicle_id
        AND private.is_current_driver_in_tenant(
          v.assigned_driver_id, v.company_id, v.fleet_id
        )
    )
  );

-- Older deployments may not contain every legacy trigger helper. Guard each
-- ALTER so clean database rebuilds and upgraded installations behave equally.
DO $migration$
BEGIN
  IF to_regprocedure('public.call_notification_function(jsonb)') IS NOT NULL THEN
    ALTER FUNCTION public.call_notification_function(jsonb)
      SET search_path = pg_catalog, public, pg_temp;
  END IF;
  IF to_regprocedure('public.handle_new_user()') IS NOT NULL THEN
    ALTER FUNCTION public.handle_new_user()
      SET search_path = pg_catalog, public, pg_temp;
  END IF;
  IF to_regprocedure('public.handle_new_user_role()') IS NOT NULL THEN
    ALTER FUNCTION public.handle_new_user_role()
      SET search_path = pg_catalog, public, pg_temp;
  END IF;
  IF to_regprocedure('public.incomes_notify_after_insert()') IS NOT NULL THEN
    ALTER FUNCTION public.incomes_notify_after_insert()
      SET search_path = pg_catalog, public, pg_temp;
  END IF;
END
$migration$;
