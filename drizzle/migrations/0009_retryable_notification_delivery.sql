-- Retryable, concurrency-safe notification delivery claims.
ALTER TABLE public.notification_log
  DROP CONSTRAINT IF EXISTS notification_log_status_check;

ALTER TABLE public.notification_log
  ADD CONSTRAINT notification_log_status_check
  CHECK (status IN ('pending', 'sent', 'failed'));

ALTER TABLE public.notification_log
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz;

ALTER TABLE public.notification_log
  ADD CONSTRAINT notification_log_attempts_nonnegative
  CHECK (attempts >= 0);

CREATE OR REPLACE FUNCTION public.claim_notification_delivery(
  p_user_id uuid,
  p_channel text,
  p_kind text,
  p_ref_key text,
  p_lease_seconds integer DEFAULT 300
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_lease_seconds integer := greatest(30, least(coalesce(p_lease_seconds, 300), 3600));
BEGIN
  IF p_user_id IS NULL
     OR p_channel NOT IN ('whatsapp', 'email')
     OR p_kind IS NULL OR length(p_kind) = 0 OR length(p_kind) > 80
     OR p_ref_key IS NULL OR length(p_ref_key) = 0 OR length(p_ref_key) > 255 THEN
    RAISE EXCEPTION 'invalid_notification_claim' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.notification_log (
    user_id, channel, kind, ref_key, status, attempts, claimed_at
  ) VALUES (
    p_user_id, p_channel, p_kind, p_ref_key, 'pending', 1, now()
  )
  ON CONFLICT (user_id, channel, kind, ref_key) DO UPDATE
    SET status = 'pending',
        attempts = public.notification_log.attempts + 1,
        claimed_at = now(),
        error = NULL
    WHERE public.notification_log.status = 'failed'
       OR (
         public.notification_log.status = 'pending'
         AND public.notification_log.claimed_at <
           now() - make_interval(secs => v_lease_seconds)
       )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_notification_delivery(uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_delivery(uuid, text, text, text, integer) TO service_role;
