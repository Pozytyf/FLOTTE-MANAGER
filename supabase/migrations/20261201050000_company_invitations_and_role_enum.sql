-- Phase 4: Company invitations table with RLS + app_role alignment documentation
-- Idempotent migration (timestamped after 20261201040000)

-- 1. Create company_invitations table
CREATE TABLE IF NOT EXISTS public.company_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'driver' CHECK (role IN ('company', 'owner', 'manager', 'supervisor', 'accountant', 'driver')),
  token_hash text NOT NULL UNIQUE,
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  accepted_at timestamptz,
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS company_invitations_company_status_idx
  ON public.company_invitations (company_id, status);

CREATE INDEX IF NOT EXISTS company_invitations_email_status_idx
  ON public.company_invitations (lower(email), status);

CREATE UNIQUE INDEX IF NOT EXISTS company_invitations_pending_unique_idx
  ON public.company_invitations (company_id, lower(email))
  WHERE status = 'pending';

ALTER TABLE public.company_invitations ENABLE ROW LEVEL SECURITY;

-- 2. Role-hierarchy helper for invitation management
CREATE OR REPLACE FUNCTION public.can_manage_company_invitation(
  _actor_id uuid,
  _company_id uuid,
  _target_role text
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

  v_target_level := public.company_role_level(_target_role);
  IF v_target_level = 0 THEN
    RETURN false;
  END IF;

  SELECT c.owner_user_id INTO v_owner_user_id
  FROM public.companies c
  WHERE c.id = _company_id;

  IF v_owner_user_id IS NOT NULL AND _actor_id = v_owner_user_id THEN
    RETURN true;
  END IF;

  v_actor_level := public.get_actor_company_role_level(_actor_id, _company_id);

  IF _target_role IN ('company', 'owner') AND v_actor_level < 80 THEN
    RETURN false;
  END IF;

  RETURN v_target_level < v_actor_level;
END;
$$;

-- 3. Trigger enforcing email normalization, invitation invariants, and plan user limit
CREATE OR REPLACE FUNCTION public.enforce_company_invitations_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_owner_id uuid;
  v_lim integer;
  v_member_cnt integer;
  v_invite_cnt integer;
BEGIN
  NEW.email := lower(trim(coalesce(NEW.email, '')));
  IF NEW.email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'INVALID_INVITATION_EMAIL: adresse e-mail invalide'
      USING ERRCODE = '22023';
  END IF;

  NEW.updated_at := now();

  IF public.is_privileged_actor() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pending';
    NEW.accepted_at := NULL;
    NEW.accepted_by := NULL;
    NEW.invited_by := COALESCE(auth.uid(), NEW.invited_by);

    IF NEW.expires_at IS NULL OR NEW.expires_at <= now() THEN
      NEW.expires_at := now() + interval '7 days';
    END IF;

    SELECT c.owner_user_id
    INTO v_plan_owner_id
    FROM public.companies c
    WHERE c.id = NEW.company_id;

    v_plan_owner_id := COALESCE(v_plan_owner_id, auth.uid());

    IF v_plan_owner_id IS NULL OR NOT public.has_role(v_plan_owner_id, 'admin') THEN
      v_lim := public.plan_user_limit(public.effective_plan(v_plan_owner_id));
      IF v_lim IS NOT NULL THEN
        SELECT count(*) INTO v_member_cnt
        FROM public.company_members
        WHERE company_id = NEW.company_id
          AND status IN ('active', 'invited');

        SELECT count(*) INTO v_invite_cnt
        FROM public.company_invitations
        WHERE company_id = NEW.company_id
          AND status = 'pending'
          AND expires_at > now();

        IF (v_member_cnt + v_invite_cnt) >= v_lim THEN
          RAISE EXCEPTION 'PLAN_LIMIT_USERS: votre forfait autorise % utilisateur(s)', v_lim
            USING ERRCODE = 'P0001';
        END IF;
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
       OR NEW.invited_by IS DISTINCT FROM OLD.invited_by
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.accepted_at IS DISTINCT FROM OLD.accepted_at
       OR NEW.accepted_by IS DISTINCT FROM OLD.accepted_by THEN
      RAISE EXCEPTION 'Cannot mutate immutable invitation fields'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.status <> 'pending' OR NEW.status <> 'revoked' THEN
      RAISE EXCEPTION 'Only pending invitations can be revoked by company managers'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_company_invitations_security ON public.company_invitations;
CREATE TRIGGER trg_enforce_company_invitations_security
  BEFORE INSERT OR UPDATE ON public.company_invitations
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_company_invitations_security();

-- 4. RLS policies for company_invitations
DROP POLICY IF EXISTS "Company managers and invitees can view invitations" ON public.company_invitations;
CREATE POLICY "Company managers and invitees can view invitations"
ON public.company_invitations FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager'])
  OR (
    status = 'pending'
    AND expires_at > now()
    AND lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);

DROP POLICY IF EXISTS "Company managers can create invitations" ON public.company_invitations;
CREATE POLICY "Company managers can create invitations"
ON public.company_invitations FOR INSERT TO authenticated
WITH CHECK (public.can_manage_company_invitation(auth.uid(), company_id, role));

DROP POLICY IF EXISTS "Company managers can revoke invitations" ON public.company_invitations;
CREATE POLICY "Company managers can revoke invitations"
ON public.company_invitations FOR UPDATE TO authenticated
USING (public.can_manage_company_invitation(auth.uid(), company_id, role))
WITH CHECK (public.can_manage_company_invitation(auth.uid(), company_id, role));

DROP POLICY IF EXISTS "Company managers can delete invitations" ON public.company_invitations;
CREATE POLICY "Company managers can delete invitations"
ON public.company_invitations FOR DELETE TO authenticated
USING (public.can_manage_company_invitation(auth.uid(), company_id, role));

-- 5. Document platform enum vs multi-company role separation
COMMENT ON TYPE public.app_role IS
  'Rôles globaux de plateforme uniquement (admin, driver). Les rôles métier multi-société (company, owner, manager, supervisor, accountant, driver) vivent exclusivement dans public.company_members et public.company_invitations.';

COMMENT ON COLUMN public.company_members.role IS
  'Rôle hiérarchique dans la société (company=85, owner=80, manager=60, supervisor=45, accountant=40, driver=20), distinct de public.app_role.';
