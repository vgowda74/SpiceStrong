BEGIN;
ALTER TABLE public.partner_accounts ADD COLUMN free_code text NOT NULL UNIQUE
 DEFAULT ('SS-FREE-'||upper(substring(replace(gen_random_uuid()::text,'-','') FROM 1 FOR 16)));
CREATE TABLE public.partner_free_inventory (
 code text PRIMARY KEY, partner_id uuid NOT NULL REFERENCES partner_accounts(id),
 store text NOT NULL CHECK(store IN ('APP_STORE','PLAY_STORE')),
 redemption_url text NOT NULL, expires_at timestamptz NOT NULL,
 assigned_user uuid UNIQUE REFERENCES auth.users(id), assigned_at timestamptz
);
CREATE TABLE public.partner_free_claims (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id), partner_id uuid NOT NULL REFERENCES partner_accounts(id),
 store text NOT NULL, code text NOT NULL UNIQUE REFERENCES partner_free_inventory(code),
 claimed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX partner_free_claims_owner ON partner_free_claims(partner_id);
CREATE FUNCTION public.partner_claim_free(p_user uuid,p_code text,p_store text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a partner_accounts; ticket partner_free_inventory; existing partner_free_claims;
BEGIN
 IF p_store NOT IN ('APP_STORE','PLAY_STORE') THEN RAISE EXCEPTION 'Unsupported store'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_user::text));
 -- This account row serializes all iOS and Android claims for the same 100 places.
 SELECT * INTO a FROM partner_accounts WHERE free_code=p_code AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Free-month offer unavailable'; END IF;
 SELECT * INTO existing FROM partner_free_claims WHERE user_id=p_user;
 IF FOUND THEN
  IF existing.partner_id<>a.id OR existing.store<>p_store THEN RAISE EXCEPTION 'A free-month offer is already associated with this account'; END IF;
  SELECT * INTO STRICT ticket FROM partner_free_inventory WHERE code=existing.code;
  IF ticket.expires_at<=now() THEN RAISE EXCEPTION 'Your reserved store code has expired; contact support'; END IF;
  RETURN jsonb_build_object('redemption_code',ticket.code,'redemption_url',ticket.redemption_url);
 END IF;
 IF EXISTS(SELECT 1 FROM partner_claims WHERE user_id=p_user) THEN RAISE EXCEPTION 'A referral offer is already associated with this account'; END IF;
 IF NOT EXISTS(SELECT 1 FROM partner_offers WHERE partner_id=a.id AND store=p_store AND kind='free_month' AND active)
 THEN RAISE EXCEPTION 'This free-month store offer is not active'; END IF;
 IF (SELECT count(*) FROM partner_free_claims WHERE partner_id=a.id)>=100
 THEN RAISE EXCEPTION 'All 100 free-month places are claimed. Use the 50%% off offer instead'; END IF;
 SELECT * INTO ticket FROM partner_free_inventory WHERE partner_id=a.id AND store=p_store
 AND assigned_user IS NULL AND expires_at>now()+interval '1 day' ORDER BY expires_at,code LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RAISE EXCEPTION 'Free-month codes are being refreshed; please try again later'; END IF;
 -- Reuse the same new-subscriber, self-referral and immutable-attribution checks.
 PERFORM partner_claim(p_user,a.referral_code);
 UPDATE partner_free_inventory SET assigned_user=p_user,assigned_at=now() WHERE code=ticket.code;
 INSERT INTO partner_free_claims(user_id,partner_id,store,code) VALUES(p_user,a.id,p_store,ticket.code);
 RETURN jsonb_build_object('redemption_code',ticket.code,'redemption_url',ticket.redemption_url);
END;$$;
ALTER TABLE public.partner_free_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_free_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_free_inventory,public.partner_free_claims FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.partner_free_inventory,public.partner_free_claims TO service_role;
REVOKE ALL ON FUNCTION public.partner_claim_free(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.partner_claim_free(uuid,text,text) TO service_role;
COMMIT;
