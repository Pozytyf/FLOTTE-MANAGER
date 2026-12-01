-- Phase 1: Secure companies & company_members RLS, column protection, and role hierarchy
-- Idempotent migration (timestamped after 20261201010000)

-- 1. Privilege helper (platform admin or service_role / DB owner)
CREATE OR REPLACE FUNCTION public.is_privileged_actor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    current_user IN ('postgres', 'supabase_admin', 'service_role')
    OR coalesce(auth.role(), '') = 'service_role'
    OR coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
    OR (auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'admin'));
$$;

-- 2. Role hierarchy levels matching src/lib/rbac.ts
-- admin 100, company 85, owner 80, manager 60, supervisor 45, accountant 40, driver 20
CREATE OR REPLACE FUNCTION public.company_role_level(_role text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(coalesce(_role, ''))
    WHEN 'admin' THEN 100
    WHEN 'company' THEN 85
    WHEN 'owner' THEN 80
    WHEN 'manager' THEN 60
    WHEN 'supervisor' THEN 45
    WHEN 'accountant' THEN 40
    WHEN 'driver' THEN 20
    ELSE 0
  END;
$$;

CREATE OR REPLACE FUNCTION public.get_actor_company_role_level(
  _actor_id uuid,
  _company_id uuid
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN _actor_id IS NULL THEN 0
    WHEN public.has_role(_actor_id, 'admin') THEN 100
    ELSE GREATEST(
      CASE
        WHEN EXISTS (
          SELECT 1
          FROM public.companies c
          WHERE c.id = _company_id
            AND c.owner_user_id = _actor_id
        ) THEN 85
        ELSE 0
      END,
      COALESCE((
        SELECT MAX(public.company_role_level(cm.role))
        FROM public.company_members cm
        WHERE cm.company_id = _company_id
          AND cm.user_id = _actor_id
          AND cm.status = 'active'
      ), 0)
    )
  END;
$$;

-- 3. Trigger BEFORE INSERT/UPDATE on public.companies
-- Protects plan_code, plan_expires_at, status, and owner_user_id
CREATE OR REPLACE FUNCTION public.enforce_companies_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged_actor() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_user_id IS NULL THEN
      NEW.owner_user_id := auth.uid();
    ELSIF NEW.owner_user_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Only platform admins or service_role can set a different owner_user_id'
        USING ERRCODE = '42501';
    END IF;

    NEW.plan_code := 'free';
    NEW.plan_expires_at := NULL;
    NEW.status := 'active';
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.plan_code IS DISTINCT FROM OLD.plan_code
       OR NEW.plan_expires_at IS DISTINCT FROM OLD.plan_expires_at
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
      RAISE EXCEPTION 'Only platform admins or service_role can modify plan_code, plan_expires_at, status, or owner_user_id'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_companies_security ON public.companies;
CREATE TRIGGER trg_enforce_companies_security
  BEFORE INSERT OR UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_companies_security();

-- Ensure RLS policies on public.companies include WITH CHECK on UPDATE
DROP POLICY IF EXISTS "Authenticated users can create companies" ON public.companies;
CREATE POLICY "Authenticated users can create companies"
ON public.companies FOR INSERT TO authenticated
WITH CHECK (auth.uid() = owner_user_id OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Owners, company admins and super admins can update companies" ON public.companies;
CREATE POLICY "Owners, company admins and super admins can update companies"
ON public.companies FOR UPDATE TO authenticated
USING (public.has_company_access(auth.uid(), id, ARRAY['company', 'owner', 'manager']))
WITH CHECK (public.has_company_access(auth.uid(), id, ARRAY['company', 'owner', 'manager']));

DROP POLICY IF EXISTS "Owners and super admins can delete companies" ON public.companies;
CREATE POLICY "Owners and super admins can delete companies"
ON public.companies FOR DELETE TO authenticated
USING (owner_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 4. Security definer helpers for public.company_members RLS
CREATE OR REPLACE FUNCTION public.can_insert_company_member(
  _actor_id uuid,
  _company_id uuid,
  _target_user_id uuid,
  _new_role text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_user_id uuid;
  v_is_owner_user boolean;
  v_actor_level integer;
  v_target_level integer;
BEGIN
  IF _actor_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.has_role(_actor_id, 'admin') THEN
    RETURN true;
  END IF;

  IF NOT public.has_company_access(_actor_id, _company_id, ARRAY['company', 'owner', 'manager']) THEN
    RETURN false;
  END IF;

  v_target_level := public.company_role_level(_new_role);
  IF v_target_level = 0 THEN
    RETURN false;
  END IF;

  SELECT c.owner_user_id INTO v_owner_user_id
  FROM public.companies c
  WHERE c.id = _company_id;

  v_is_owner_user := (v_owner_user_id IS NOT NULL AND _actor_id = v_owner_user_id);

  -- Owner of the company record (owner_user_id) can insert company/owner or any lower member
  IF v_is_owner_user THEN
    RETURN true;
  END IF;

  -- Non-owner_user_id members cannot insert/bootstrap a row for themselves
  IF _target_user_id = _actor_id THEN
    RETURN false;
  END IF;

  v_actor_level := public.get_actor_company_role_level(_actor_id, _company_id);

  -- Only company/owner (or owner_user_id/admin) can assign company or owner
  IF _new_role IN ('company', 'owner') AND v_actor_level < 80 THEN
    RETURN false;
  END IF;

  -- Strictly forbid assigning a role >= actor's own role level
  RETURN v_target_level < v_actor_level;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_modify_existing_company_member(
  _actor_id uuid,
  _company_id uuid,
  _target_user_id uuid,
  _existing_role text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_user_id uuid;
  v_actor_level integer;
BEGIN
  IF _actor_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.has_role(_actor_id, 'admin') THEN
    RETURN true;
  END IF;

  IF NOT public.has_company_access(_actor_id, _company_id, ARRAY['company', 'owner', 'manager']) THEN
    RETURN false;
  END IF;

  -- A member cannot modify their own row
  IF _target_user_id = _actor_id THEN
    RETURN false;
  END IF;

  SELECT c.owner_user_id INTO v_owner_user_id
  FROM public.companies c
  WHERE c.id = _company_id;

  -- Protect the company owner_user_id from modification by any company admin/manager
  IF v_owner_user_id IS NOT NULL AND _target_user_id = v_owner_user_id THEN
    RETURN false;
  END IF;

  IF v_owner_user_id IS NOT NULL AND _actor_id = v_owner_user_id THEN
    RETURN true;
  END IF;

  v_actor_level := public.get_actor_company_role_level(_actor_id, _company_id);
  RETURN public.company_role_level(_existing_role) < v_actor_level;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_assign_updated_company_member(
  _actor_id uuid,
  _company_id uuid,
  _target_user_id uuid,
  _new_role text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_user_id uuid;
  v_actor_level integer;
  v_target_level integer;
BEGIN
  IF _actor_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.has_role(_actor_id, 'admin') THEN
    RETURN true;
  END IF;

  IF NOT public.has_company_access(_actor_id, _company_id, ARRAY['company', 'owner', 'manager']) THEN
    RETURN false;
  END IF;

  -- A member cannot modify their own row
  IF _target_user_id = _actor_id THEN
    RETURN false;
  END IF;

  SELECT c.owner_user_id INTO v_owner_user_id
  FROM public.companies c
  WHERE c.id = _company_id;

  -- Protect the company owner_user_id from modification
  IF v_owner_user_id IS NOT NULL AND _target_user_id = v_owner_user_id THEN
    RETURN false;
  END IF;

  v_target_level := public.company_role_level(_new_role);
  IF v_target_level = 0 THEN
    RETURN false;
  END IF;

  IF v_owner_user_id IS NOT NULL AND _actor_id = v_owner_user_id THEN
    RETURN true;
  END IF;

  v_actor_level := public.get_actor_company_role_level(_actor_id, _company_id);

  -- Only company/owner (or owner_user_id/admin) can assign company or owner
  IF _new_role IN ('company', 'owner') AND v_actor_level < 80 THEN
    RETURN false;
  END IF;

  -- Strictly forbid assigning a role >= actor's own role level
  RETURN v_target_level < v_actor_level;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_delete_company_member(
  _actor_id uuid,
  _member_id uuid,
  _company_id uuid,
  _target_user_id uuid,
  _existing_role text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_user_id uuid;
  v_actor_level integer;
BEGIN
  IF _actor_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT c.owner_user_id INTO v_owner_user_id
  FROM public.companies c
  WHERE c.id = _company_id;

  -- Cannot delete the last active company/owner membership row
  IF _existing_role IN ('company', 'owner') AND NOT EXISTS (
    SELECT 1
    FROM public.company_members cm
    WHERE cm.company_id = _company_id
      AND cm.id <> _member_id
      AND cm.role IN ('company', 'owner')
      AND cm.status = 'active'
  ) THEN
    RETURN false;
  END IF;

  IF public.has_role(_actor_id, 'admin') THEN
    RETURN true;
  END IF;

  -- Company administrators cannot remove owner_user_id
  IF v_owner_user_id IS NOT NULL AND _target_user_id = v_owner_user_id THEN
    RETURN false;
  END IF;

  -- Non-owner member may leave the company
  IF _actor_id = _target_user_id THEN
    RETURN true;
  END IF;

  IF NOT public.has_company_access(_actor_id, _company_id, ARRAY['company', 'owner', 'manager']) THEN
    RETURN false;
  END IF;

  IF v_owner_user_id IS NOT NULL AND _actor_id = v_owner_user_id THEN
    RETURN true;
  END IF;

  v_actor_level := public.get_actor_company_role_level(_actor_id, _company_id);
  RETURN public.company_role_level(_existing_role) < v_actor_level;
END;
$$;

-- 5. Trigger on public.company_members enforcing invariants (owner_user_id, self-edit, last company/owner)
CREATE OR REPLACE FUNCTION public.enforce_company_members_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_exists boolean;
  v_owner_user_id uuid;
  v_other_admin_exists boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT true, c.owner_user_id
    INTO v_company_exists, v_owner_user_id
    FROM public.companies c
    WHERE c.id = OLD.company_id;

    -- Allow ON DELETE CASCADE when the parent company itself is being deleted
    IF NOT coalesce(v_company_exists, false) THEN
      RETURN OLD;
    END IF;

    IF NOT public.is_privileged_actor()
       AND v_owner_user_id IS NOT NULL
       AND OLD.user_id = v_owner_user_id THEN
      RAISE EXCEPTION 'Cannot remove the company owner_user_id from company_members'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.role IN ('company', 'owner') AND OLD.status = 'active' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.company_members cm
        WHERE cm.company_id = OLD.company_id
          AND cm.id <> OLD.id
          AND cm.role IN ('company', 'owner')
          AND cm.status = 'active'
      ) INTO v_other_admin_exists;

      IF NOT v_other_admin_exists THEN
        RAISE EXCEPTION 'Cannot delete the last company/owner membership row'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT public.is_privileged_actor() THEN
      IF NEW.company_id IS DISTINCT FROM OLD.company_id
         OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'Cannot reassign company_id or user_id on company_members'
          USING ERRCODE = '42501';
      END IF;

      IF auth.uid() IS NOT NULL AND OLD.user_id = auth.uid() THEN
        RAISE EXCEPTION 'Members cannot update their own company_members row'
          USING ERRCODE = '42501';
      END IF;

      SELECT c.owner_user_id INTO v_owner_user_id
      FROM public.companies c
      WHERE c.id = OLD.company_id;

      IF v_owner_user_id IS NOT NULL AND OLD.user_id = v_owner_user_id THEN
        RAISE EXCEPTION 'Cannot modify the company owner_user_id membership row'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF OLD.role IN ('company', 'owner')
       AND OLD.status = 'active'
       AND (NEW.role NOT IN ('company', 'owner') OR NEW.status <> 'active') THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.company_members cm
        WHERE cm.company_id = OLD.company_id
          AND cm.id <> OLD.id
          AND cm.role IN ('company', 'owner')
          AND cm.status = 'active'
      ) INTO v_other_admin_exists;

      IF NOT v_other_admin_exists THEN
        RAISE EXCEPTION 'Cannot demote or suspend the last company/owner membership row'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_company_members_security ON public.company_members;
CREATE TRIGGER trg_enforce_company_members_security
  BEFORE UPDATE OR DELETE ON public.company_members
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_company_members_security();

-- 6. Recreate RLS policies on public.company_members
DROP POLICY IF EXISTS "Company managers can insert teammates" ON public.company_members;
CREATE POLICY "Company managers can insert teammates"
ON public.company_members FOR INSERT TO authenticated
WITH CHECK (public.can_insert_company_member(auth.uid(), company_id, user_id, role));

DROP POLICY IF EXISTS "Company managers can update teammates" ON public.company_members;
CREATE POLICY "Company managers can update teammates"
ON public.company_members FOR UPDATE TO authenticated
USING (public.can_modify_existing_company_member(auth.uid(), company_id, user_id, role))
WITH CHECK (public.can_assign_updated_company_member(auth.uid(), company_id, user_id, role));

DROP POLICY IF EXISTS "Company managers can delete teammates" ON public.company_members;
CREATE POLICY "Company managers can delete teammates"
ON public.company_members FOR DELETE TO authenticated
USING (public.can_delete_company_member(auth.uid(), id, company_id, user_id, role));
