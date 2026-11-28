BEGIN;

-- Counts requests for signed preview links only; no account IDs or raw IPs.
CREATE TABLE public.movekit_preview_budgets (
  budget_key text NOT NULL CHECK (budget_key = 'global' OR budget_key ~ '^ip:[0-9a-f]{64}$'),
  bucket timestamptz NOT NULL,
  hits integer NOT NULL CHECK (hits BETWEEN 0 AND 600),
  PRIMARY KEY (budget_key, bucket)
);
ALTER TABLE public.movekit_preview_budgets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.movekit_preview_budgets FROM PUBLIC, anon, authenticated;

-- The edge function supplies an HMAC of a gateway-verified client address.
-- Fixed limits cannot be increased by a request body or RPC argument.
CREATE FUNCTION public.consume_movekit_preview_budget(p_client_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_bucket timestamptz := pg_catalog.date_trunc('hour', pg_catalog.transaction_timestamp());
  global_hits integer;
  client_hits integer;
BEGIN
  IF p_client_hash IS NULL OR p_client_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;

  DELETE FROM public.movekit_preview_budgets
    WHERE bucket < current_bucket - INTERVAL '2 hours';

  -- Every admission in this hour holds the same lock. Concurrent requests
  -- cannot spend either budget based on an earlier counter snapshot.
  INSERT INTO public.movekit_preview_budgets (budget_key, bucket, hits)
    VALUES ('global', current_bucket, 0)
  ON CONFLICT (budget_key, bucket) DO NOTHING;
  SELECT hits INTO global_hits FROM public.movekit_preview_budgets
    WHERE budget_key = 'global' AND bucket = current_bucket FOR UPDATE;

  SELECT hits INTO client_hits FROM public.movekit_preview_budgets
    WHERE budget_key = 'ip:' || p_client_hash AND bucket = current_bucket;
  IF COALESCE(client_hits, 0) >= 60 THEN
    RETURN false;
  END IF;
  -- Refuse before creating another identity row once the global cap is spent.
  IF global_hits >= 600 THEN
    RETURN false;
  END IF;

  UPDATE public.movekit_preview_budgets SET hits = hits + 1
    WHERE budget_key = 'global' AND bucket = current_bucket;

  INSERT INTO public.movekit_preview_budgets AS budgets (budget_key, bucket, hits)
    VALUES ('ip:' || p_client_hash, current_bucket, 1)
  ON CONFLICT (budget_key, bucket) DO UPDATE
    SET hits = budgets.hits + 1;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_movekit_preview_budget(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_movekit_preview_budget(text) TO service_role;

-- Private MoveKit storage policies are intentionally not modified here.
COMMIT;
