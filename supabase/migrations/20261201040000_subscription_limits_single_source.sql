-- Phase 3: Single source of truth for subscription limits & quotas from subscription_plans + subscriptions
-- Idempotent migration (timestamped after 20261201030000)

-- 1. Lookup helpers reading subscription_plans (respecting NULL = unlimited when plan row exists)
CREATE OR REPLACE FUNCTION public.plan_vehicle_limit(_plan text)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer;
BEGIN
  SELECT max_vehicles INTO v_limit
  FROM public.subscription_plans
  WHERE code = _plan
  LIMIT 1;

  IF FOUND THEN
    RETURN v_limit;
  END IF;

  RETURN CASE _plan
    WHEN 'essentiel' THEN 2
    WHEN 'pro' THEN 5
    WHEN 'flotte' THEN NULL
    ELSE 1
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.plan_driver_limit(_plan text)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer;
BEGIN
  SELECT max_drivers INTO v_limit
  FROM public.subscription_plans
  WHERE code = _plan
  LIMIT 1;

  IF FOUND THEN
    RETURN v_limit;
  END IF;

  RETURN CASE _plan
    WHEN 'essentiel' THEN 4
    WHEN 'pro' THEN 12
    WHEN 'flotte' THEN NULL
    ELSE 2
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.plan_user_limit(_plan text)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer;
BEGIN
  SELECT max_users INTO v_limit
  FROM public.subscription_plans
  WHERE code = _plan
  LIMIT 1;

  IF FOUND THEN
    RETURN v_limit;
  END IF;

  RETURN CASE _plan
    WHEN 'essentiel' THEN 5
    WHEN 'pro' THEN 15
    WHEN 'flotte' THEN NULL
    ELSE 2
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.plan_company_limit(_plan text)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer;
BEGIN
  SELECT max_companies INTO v_limit
  FROM public.subscription_plans
  WHERE code = _plan
  LIMIT 1;

  IF FOUND THEN
    RETURN v_limit;
  END IF;

  RETURN CASE _plan
    WHEN 'essentiel' THEN 1
    WHEN 'pro' THEN 3
    WHEN 'flotte' THEN NULL
    ELSE 1
  END;
END;
$$;

-- 2. Enforce vehicle limit (single source: effective_plan + subscription_plans)
CREATE OR REPLACE FUNCTION public.enforce_vehicle_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_owner_id uuid;
  v_lim integer;
  v_cnt integer;
BEGIN
  IF public.is_privileged_actor() THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS NOT NULL THEN
    SELECT COALESCE(c.owner_user_id, NEW.user_id)
    INTO v_plan_owner_id
    FROM public.companies c
    WHERE c.id = NEW.company_id;
  ELSE
    v_plan_owner_id := NEW.user_id;
  END IF;

  v_plan_owner_id := COALESCE(v_plan_owner_id, NEW.user_id, auth.uid());

  IF public.has_role(NEW.user_id, 'admin')
     OR (v_plan_owner_id IS NOT NULL AND public.has_role(v_plan_owner_id, 'admin')) THEN
    RETURN NEW;
  END IF;

  v_lim := public.plan_vehicle_limit(public.effective_plan(v_plan_owner_id));
  IF v_lim IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS NOT NULL THEN
    SELECT count(*) INTO v_cnt FROM public.vehicles WHERE company_id = NEW.company_id;
  ELSE
    SELECT count(*) INTO v_cnt FROM public.vehicles WHERE user_id = NEW.user_id AND company_id IS NULL;
  END IF;

  IF v_cnt >= v_lim THEN
    RAISE EXCEPTION 'PLAN_LIMIT_VEHICLES: votre forfait autorise % véhicule(s)', v_lim
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS vehicles_plan_limit ON public.vehicles;
CREATE TRIGGER vehicles_plan_limit
  BEFORE INSERT ON public.vehicles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_vehicle_limit();

-- 3. Enforce driver limit
CREATE OR REPLACE FUNCTION public.enforce_driver_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_owner_id uuid;
  v_lim integer;
  v_cnt integer;
BEGIN
  IF public.is_privileged_actor() THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS NOT NULL THEN
    SELECT COALESCE(c.owner_user_id, NEW.user_id)
    INTO v_plan_owner_id
    FROM public.companies c
    WHERE c.id = NEW.company_id;
  ELSE
    v_plan_owner_id := NEW.user_id;
  END IF;

  v_plan_owner_id := COALESCE(v_plan_owner_id, NEW.user_id, auth.uid());

  IF public.has_role(NEW.user_id, 'admin')
     OR (v_plan_owner_id IS NOT NULL AND public.has_role(v_plan_owner_id, 'admin')) THEN
    RETURN NEW;
  END IF;

  v_lim := public.plan_driver_limit(public.effective_plan(v_plan_owner_id));
  IF v_lim IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS NOT NULL THEN
    SELECT count(*) INTO v_cnt FROM public.drivers WHERE company_id = NEW.company_id;
  ELSE
    SELECT count(*) INTO v_cnt FROM public.drivers WHERE user_id = NEW.user_id AND company_id IS NULL;
  END IF;

  IF v_cnt >= v_lim THEN
    RAISE EXCEPTION 'PLAN_LIMIT_DRIVERS: votre forfait autorise % conducteur(s)', v_lim
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS drivers_plan_limit ON public.drivers;
CREATE TRIGGER drivers_plan_limit
  BEFORE INSERT ON public.drivers
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_driver_limit();

-- 4. Enforce company user limit (company_members.max_users)
CREATE OR REPLACE FUNCTION public.enforce_company_user_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_owner_id uuid;
  v_lim integer;
  v_cnt integer;
BEGIN
  IF public.is_privileged_actor() THEN
    RETURN NEW;
  END IF;

  SELECT c.owner_user_id
  INTO v_plan_owner_id
  FROM public.companies c
  WHERE c.id = NEW.company_id;

  v_plan_owner_id := COALESCE(v_plan_owner_id, auth.uid(), NEW.user_id);

  IF v_plan_owner_id IS NOT NULL AND public.has_role(v_plan_owner_id, 'admin') THEN
    RETURN NEW;
  END IF;

  v_lim := public.plan_user_limit(public.effective_plan(v_plan_owner_id));
  IF v_lim IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_cnt
  FROM public.company_members
  WHERE company_id = NEW.company_id
    AND status IN ('active', 'invited');

  IF v_cnt >= v_lim THEN
    RAISE EXCEPTION 'PLAN_LIMIT_USERS: votre forfait autorise % utilisateur(s)', v_lim
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS company_members_plan_limit ON public.company_members;
CREATE TRIGGER company_members_plan_limit
  BEFORE INSERT ON public.company_members
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_company_user_limit();

-- 5. Enforce companies count limit (companies.max_companies)
CREATE OR REPLACE FUNCTION public.enforce_company_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_owner_id uuid;
  v_lim integer;
  v_cnt integer;
BEGIN
  IF public.is_privileged_actor() THEN
    RETURN NEW;
  END IF;

  v_plan_owner_id := COALESCE(NEW.owner_user_id, auth.uid());

  IF v_plan_owner_id IS NOT NULL AND public.has_role(v_plan_owner_id, 'admin') THEN
    RETURN NEW;
  END IF;

  v_lim := public.plan_company_limit(public.effective_plan(v_plan_owner_id));
  IF v_lim IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_cnt
  FROM public.companies
  WHERE owner_user_id = v_plan_owner_id;

  IF v_cnt >= v_lim THEN
    RAISE EXCEPTION 'PLAN_LIMIT_COMPANIES: votre forfait autorise % société(s)', v_lim
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS companies_plan_limit ON public.companies;
CREATE TRIGGER companies_plan_limit
  BEFORE INSERT ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_company_limit();
