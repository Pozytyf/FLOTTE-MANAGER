CREATE TABLE IF NOT EXISTS public.demo_login_rate_limits (
  key_hash text PRIMARY KEY CHECK (key_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public.demo_login_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.demo_login_rate_limits TO service_role;
ALTER TABLE public.demo_login_rate_limits ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS demo_login_rate_limits_window_idx ON public.demo_login_rate_limits (window_started_at);

CREATE OR REPLACE FUNCTION public.consume_demo_login_rate_limit(
  p_key_hash text,
  p_limit integer DEFAULT 30,
  p_window_seconds integer DEFAULT 600
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_count integer;
BEGIN
  -- Keep pseudonymous client keys only for a short period.
  DELETE FROM public.demo_login_rate_limits
   WHERE window_started_at < now() - interval '1 day';

  IF p_key_hash IS NULL OR p_key_hash !~ '^[a-f0-9]{64}$'
     OR p_limit < 1 OR p_limit > 100
     OR p_window_seconds < 60 OR p_window_seconds > 3600 THEN
    RAISE EXCEPTION 'invalid_rate_limit_arguments' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.demo_login_rate_limits AS current_limit (
    key_hash, window_started_at, request_count, updated_at
  ) VALUES (p_key_hash, now(), 1, now())
  ON CONFLICT (key_hash) DO UPDATE SET
    window_started_at = CASE
      WHEN current_limit.window_started_at <= now() - make_interval(secs => p_window_seconds) THEN now()
      ELSE current_limit.window_started_at
    END,
    request_count = CASE
      WHEN current_limit.window_started_at <= now() - make_interval(secs => p_window_seconds) THEN 1
      ELSE current_limit.request_count + 1
    END,
    updated_at = now()
  RETURNING request_count INTO v_count;

  RETURN v_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_demo_login_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_demo_login_rate_limit(text, integer, integer) TO service_role;


-- Serialize shared demo-account password rotations and data resets.
CREATE TABLE IF NOT EXISTS public.demo_login_lock (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  lock_token uuid NOT NULL,
  lock_until timestamptz NOT NULL
);
ALTER TABLE public.demo_login_lock ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.demo_login_lock FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.demo_login_lock TO service_role;

CREATE OR REPLACE FUNCTION public.acquire_demo_login_lock(
  p_lock_token uuid,
  p_lease_seconds integer DEFAULT 60
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_acquired boolean := false;
BEGIN
  IF p_lock_token IS NULL OR p_lease_seconds < 10 OR p_lease_seconds > 180 THEN
    RAISE EXCEPTION 'invalid_demo_lock_arguments' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.demo_login_lock AS current_lock (singleton, lock_token, lock_until)
  VALUES (true, p_lock_token, now() + make_interval(secs => p_lease_seconds))
  ON CONFLICT (singleton) DO UPDATE SET
    lock_token = EXCLUDED.lock_token,
    lock_until = EXCLUDED.lock_until
  WHERE current_lock.lock_until < now()
  RETURNING true INTO v_acquired;

  RETURN coalesce(v_acquired, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_demo_login_lock(p_lock_token uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_lock_token IS NULL THEN RETURN false; END IF;
  DELETE FROM public.demo_login_lock WHERE singleton = true AND lock_token = p_lock_token;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.acquire_demo_login_lock(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_demo_login_lock(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_demo_login_lock(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_demo_login_lock(uuid) TO service_role;
