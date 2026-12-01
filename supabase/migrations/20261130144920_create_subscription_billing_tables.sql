-- Ensure billing tables exist in the Supabase migration stream before
-- atomic_cinetpay_settlement references them. These objects were historically
-- created through Drizzle migrations, which are not applied by supabase db reset.
-- IF NOT EXISTS keeps this bridge safe for projects where the Drizzle schema
-- has already been provisioned.

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','essentiel','pro','flotte')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','cancelled')),
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  transaction_id text NOT NULL UNIQUE,
  plan text NOT NULL,
  months integer NOT NULL DEFAULT 1,
  amount integer NOT NULL,
  currency text NOT NULL DEFAULT 'XOF',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed')),
  provider_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.subscriptions TO authenticated;
GRANT ALL ON public.subscriptions TO service_role;
GRANT SELECT ON public.subscription_payments TO authenticated;
GRANT ALL ON public.subscription_payments TO service_role;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own subscription readable" ON public.subscriptions;
CREATE POLICY "Own subscription readable" ON public.subscriptions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Own payments readable" ON public.subscription_payments;
CREATE POLICY "Own payments readable" ON public.subscription_payments
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.effective_plan(_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE((
    SELECT plan
    FROM public.subscriptions
    WHERE user_id = _user_id
      AND status = 'active'
      AND (plan = 'free' OR current_period_end > now())
  ), 'free');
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

CREATE OR REPLACE FUNCTION public.enforce_vehicle_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  lim integer;
  cnt integer;
BEGIN
  -- Trigger execution may originate from the service-role API, where
  -- auth.uid() is NULL. Resolve the persisted owner's plan directly here;
  -- public.effective_plan remains restricted to self/admin RPC callers.
  IF EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = NEW.user_id AND role = 'admin'::public.app_role
  ) THEN
    RETURN NEW;
  END IF;

  SELECT public.plan_vehicle_limit(
    CASE
      WHEN s.status = 'active'
       AND (s.plan = 'free' OR s.current_period_end > now())
      THEN s.plan
      ELSE 'free'
    END
  )
  INTO lim
  FROM public.subscriptions AS s
  WHERE s.user_id = NEW.user_id;

  IF NOT FOUND THEN
    lim := 1;
  END IF;
  IF lim IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO cnt
  FROM public.vehicles
  WHERE user_id = NEW.user_id;

  IF cnt >= lim THEN
    RAISE EXCEPTION 'PLAN_LIMIT_VEHICLES: votre forfait autorise % véhicule(s)', lim;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS vehicles_plan_limit ON public.vehicles;
CREATE TRIGGER vehicles_plan_limit
BEFORE INSERT ON public.vehicles
FOR EACH ROW
EXECUTE FUNCTION public.enforce_vehicle_limit();

-- These functions are trigger internals, not public RPC endpoints.
REVOKE ALL ON FUNCTION public.effective_plan(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.plan_vehicle_limit(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_vehicle_limit() FROM PUBLIC, anon, authenticated;
