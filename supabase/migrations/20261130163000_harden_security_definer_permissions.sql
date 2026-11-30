-- Tighten SECURITY DEFINER RPC exposure after tenant-aware RLS is installed.
-- Trigger functions and plan helpers are implementation details, not API RPCs.
-- The public role lookup remains available to authenticated clients only, and
-- can inspect another account only when the caller is the platform admin.

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT _user_id IS NOT NULL
    AND _role IS NOT NULL
    AND (
      _user_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1
        FROM public.user_roles AS caller_role
        WHERE caller_role.user_id = (SELECT auth.uid())
          AND caller_role.role = 'admin'::public.app_role
      )
    )
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS target_role
      WHERE target_role.user_id = _user_id
        AND target_role.role = _role
    );
$$;

-- Match the search-path hardening of the other privileged functions.
CREATE OR REPLACE FUNCTION public.effective_plan(_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN 'free'
    WHEN _user_id <> (SELECT auth.uid())
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = (SELECT auth.uid())
          AND role = 'admin'::public.app_role
      ) THEN 'free'
    ELSE COALESCE((
      SELECT s.plan
      FROM public.subscriptions AS s
      WHERE s.user_id = _user_id
        AND s.status = 'active'
        AND (s.plan = 'free' OR s.current_period_end > now())
    ), 'free')
  END;
$$;

CREATE OR REPLACE FUNCTION public.plan_vehicle_limit(_plan text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT CASE _plan
    WHEN 'essentiel' THEN 2
    WHEN 'pro' THEN 5
    WHEN 'flotte' THEN NULL
    ELSE 1
  END;
$$;

-- These functions are invoked by database triggers, never by PostgREST RPC.
REVOKE ALL ON FUNCTION public.effective_plan(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.plan_vehicle_limit(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_vehicle_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user_role() FROM PUBLIC, anon, authenticated;

-- A role lookup is still available for the current account and platform admins.
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

-- Authenticated RPCs retain their intended entry point; anon/PUBLIC cannot call.
REVOKE ALL ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_shift(uuid, integer, numeric, numeric, text, date) TO authenticated;
REVOKE ALL ON FUNCTION public.start_shift(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_shift(uuid, integer, text) TO authenticated;

-- These GPS RPCs may be provisioned by an optional integration migration on
-- existing installations. Guard each signature so a clean database can still
-- replay the canonical Supabase migration chain.
DO $$
BEGIN
  IF to_regprocedure('public.import_vehicle_gps_history(uuid,jsonb,text,text,text,boolean)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.import_vehicle_gps_history(uuid, jsonb, text, text, text, boolean) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.import_vehicle_gps_history(uuid, jsonb, text, text, text, boolean) TO authenticated;
  END IF;
  IF to_regprocedure('public.register_teltonika_device(uuid,text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.register_teltonika_device(uuid, text) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.register_teltonika_device(uuid, text) TO authenticated;
  END IF;
  IF to_regprocedure('public.unregister_teltonika_device(uuid)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.unregister_teltonika_device(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.unregister_teltonika_device(uuid) TO authenticated;
  END IF;
END;
$$;
