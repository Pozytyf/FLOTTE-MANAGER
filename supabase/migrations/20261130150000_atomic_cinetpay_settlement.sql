-- Atomic and idempotent CinetPay payment settlement.
-- The Edge Function verifies the provider status and exact amount first.
-- This SECURITY DEFINER RPC is callable only by the trusted service role.
CREATE OR REPLACE FUNCTION public.process_cinetpay_payment(
  p_transaction_id text,
  p_provider_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_payment public.subscription_payments%ROWTYPE;
  v_period_end timestamptz;
  v_base timestamptz;
  v_new_period_end timestamptz;
BEGIN
  IF p_transaction_id IS NULL OR p_transaction_id !~ '^VTC[0-9]{10,32}$' THEN
    RAISE EXCEPTION 'invalid_transaction_id' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
    FROM public.subscription_payments
   WHERE transaction_id = p_transaction_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_payment.status = 'paid' THEN
    RETURN jsonb_build_object('status', 'already_paid', 'transaction_id', p_transaction_id);
  END IF;

  IF v_payment.status <> 'pending' THEN
    RAISE EXCEPTION 'payment_not_pending' USING ERRCODE = '22023';
  END IF;

  IF v_payment.plan NOT IN ('essentiel', 'pro', 'flotte')
     OR v_payment.months NOT IN (1, 3, 12)
     OR v_payment.amount <= 0 THEN
    RAISE EXCEPTION 'invalid_payment_record' USING ERRCODE = '22023';
  END IF;

  -- Serialize settlements for one customer, including the first subscription
  -- creation where there is not yet a row available to lock.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_payment.user_id::text, 0));

  SELECT current_period_end INTO v_period_end
    FROM public.subscriptions
   WHERE user_id = v_payment.user_id
   FOR UPDATE;

  v_base := CASE
    WHEN FOUND
      AND EXISTS (
        SELECT 1 FROM public.subscriptions
         WHERE user_id = v_payment.user_id
           AND plan = v_payment.plan
           AND status = 'active'
           AND current_period_end > now()
      )
    THEN v_period_end
    ELSE now()
  END;
  v_new_period_end := v_base + make_interval(months => v_payment.months);

  INSERT INTO public.subscriptions (
    user_id, plan, status, current_period_end, updated_at
  ) VALUES (
    v_payment.user_id, v_payment.plan, 'active', v_new_period_end, now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    plan = EXCLUDED.plan,
    status = 'active',
    current_period_end = EXCLUDED.current_period_end,
    updated_at = now();

  UPDATE public.subscription_payments
     SET status = 'paid',
         provider_payload = p_provider_payload,
         updated_at = now()
   WHERE id = v_payment.id
     AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_state_changed' USING ERRCODE = '40001';
  END IF;

  RETURN jsonb_build_object(
    'status', 'paid',
    'transaction_id', p_transaction_id,
    'subscription_period_end', v_new_period_end
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_cinetpay_payment(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_cinetpay_payment(text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public.process_cinetpay_payment(text, jsonb) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.process_cinetpay_payment(text, jsonb) TO service_role;
