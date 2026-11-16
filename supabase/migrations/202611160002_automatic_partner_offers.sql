BEGIN;
ALTER TABLE partner_accounts ADD COLUMN half_code text NOT NULL UNIQUE
 DEFAULT ('SS50'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)));
ALTER TABLE partner_offers DROP CONSTRAINT partner_offers_code_key;
ALTER TABLE partner_offers ADD CONSTRAINT partner_store_code UNIQUE(store,code);
ALTER TABLE partner_free_inventory ALTER COLUMN partner_id DROP NOT NULL;
ALTER TABLE partner_free_inventory ADD COLUMN apple_batch_id text;
ALTER TABLE partner_free_claims ALTER COLUMN code DROP NOT NULL;
ALTER TABLE partner_free_claims ADD COLUMN google_offer_id text;
CREATE TABLE partner_provisioning (
 partner_id uuid PRIMARY KEY REFERENCES partner_accounts(id),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','ready')),
 last_error text, lease_until timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE partner_inventory_job(id boolean PRIMARY KEY DEFAULT true CHECK(id),lease_until timestamptz);
INSERT INTO partner_inventory_job(id) VALUES(true);
ALTER TABLE partner_provisioning ENABLE ROW LEVEL SECURITY;
ALTER TABLE partner_inventory_job ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON partner_provisioning,partner_inventory_job FROM PUBLIC,anon,authenticated;
GRANT ALL ON partner_provisioning,partner_inventory_job TO service_role;

CREATE FUNCTION partner_begin_provision(p_partner uuid,p_force boolean DEFAULT false) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO partner_provisioning(partner_id,updated_at) VALUES(p_partner,now()-interval '1 minute') ON CONFLICT DO NOTHING;
 UPDATE partner_provisioning SET lease_until=now()+interval '3 minutes',updated_at=now()
 WHERE partner_id=p_partner AND (lease_until IS NULL OR lease_until<now())
 AND (p_force OR state='pending' AND updated_at<now()-interval '20 seconds');
 RETURN FOUND;
END;$$;

-- App Store receipts can arrive under a legacy anonymous RevenueCat ID. A private
-- redeemed code still identifies its assigned partner without trusting client input.
DO $$ DECLARE definition text; marker text := 'IF EXISTS(SELECT 1 FROM partner_chains WHERE app_user_id=uid AND original_id<>original) THEN pid:=NULL; END IF;'; BEGIN
 SELECT pg_get_functiondef('public.partner_record_event(jsonb)'::regprocedure) INTO definition;
 IF position(marker IN definition)=0 THEN RAISE EXCEPTION 'Unexpected reward event function; no migration applied'; END IF;
 definition:=replace(definition,marker,$insert$
 IF pid IS NULL THEN
  SELECT i.partner_id INTO pid FROM partner_free_inventory i JOIN partner_accounts a ON a.id=i.partner_id
  WHERE i.code=e->>'offer_code' AND i.store=e->>'store' AND i.assigned_user IS NOT NULL
  AND a.status='active' AND coalesce(a.user_id::text,'')<>uid;
 END IF;
 IF EXISTS(SELECT 1 FROM partner_chains WHERE app_user_id=uid AND original_id<>original) THEN pid:=NULL; END IF;
 $insert$);
 EXECUTE definition;
END;$$;
CREATE FUNCTION partner_inventory_lease(p_release boolean) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_release THEN UPDATE partner_inventory_job SET lease_until=NULL WHERE id; RETURN true; END IF;
 UPDATE partner_inventory_job SET lease_until=now()+interval '2 minutes' WHERE id AND (lease_until IS NULL OR lease_until<now());
 RETURN FOUND;
END;$$;
CREATE FUNCTION partner_reserve_inventory(p_partner uuid) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE needed integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('partner-free-inventory'));
 SELECT greatest(0,100-count(*)) INTO needed FROM partner_free_inventory WHERE partner_id=p_partner AND store='APP_STORE' AND expires_at>now()+interval '1 day';
 IF (SELECT count(*) FROM partner_free_inventory WHERE partner_id IS NULL AND store='APP_STORE' AND expires_at>now()+interval '1 day' AND assigned_user IS NULL)<needed THEN RETURN false; END IF;
 UPDATE partner_free_inventory SET partner_id=p_partner WHERE code IN(
  SELECT code FROM partner_free_inventory WHERE partner_id IS NULL AND store='APP_STORE' AND expires_at>now()+interval '1 day'
  AND assigned_user IS NULL ORDER BY expires_at,code LIMIT needed FOR UPDATE);
 RETURN true;
END;$$;

CREATE OR REPLACE FUNCTION partner_claim(p_user uuid,p_code text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pid uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext(p_user::text));
 IF EXISTS(SELECT 1 FROM partner_chains WHERE app_user_id=p_user::text) THEN RAISE EXCEPTION 'Referral codes must be entered before the first subscription'; END IF;
 SELECT id INTO pid FROM partner_accounts a WHERE (referral_code=p_code OR half_code=p_code AND EXISTS(SELECT 1 FROM partner_offers o WHERE o.partner_id=a.id AND o.kind='half_price' AND o.active))
 AND status='active' AND user_id IS DISTINCT FROM p_user AND email IS DISTINCT FROM (SELECT lower(email) FROM auth.users WHERE id=p_user);
 IF pid IS NULL THEN RAISE EXCEPTION 'Referral code is unavailable'; END IF;
 IF EXISTS(SELECT 1 FROM partner_claims WHERE user_id=p_user AND (code<>p_code OR consumed_at IS NOT NULL)) THEN RAISE EXCEPTION 'A referral is already associated with this account'; END IF;
 INSERT INTO partner_claims(user_id,partner_id,code) VALUES(p_user,pid,p_code) ON CONFLICT(user_id) DO NOTHING;
END;$$;

CREATE OR REPLACE FUNCTION partner_claim_free(p_user uuid,p_code text,p_store text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a partner_accounts; ticket partner_free_inventory; existing partner_free_claims;
BEGIN
 IF p_store NOT IN('APP_STORE','PLAY_STORE') THEN RAISE EXCEPTION 'Unsupported store'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_user::text));
 SELECT * INTO a FROM partner_accounts WHERE free_code=p_code AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Free-month offer unavailable'; END IF;
 SELECT * INTO existing FROM partner_free_claims WHERE user_id=p_user;
 IF FOUND THEN
  IF existing.partner_id<>a.id OR existing.store<>p_store THEN RAISE EXCEPTION 'A free-month offer is already associated with this account'; END IF;
  IF p_store='PLAY_STORE' THEN RETURN jsonb_build_object('offer_id',existing.google_offer_id); END IF;
  SELECT * INTO STRICT ticket FROM partner_free_inventory WHERE code=existing.code;
  IF ticket.expires_at<=now() THEN RAISE EXCEPTION 'Your reserved store code has expired; contact support'; END IF;
  RETURN jsonb_build_object('redemption_code',ticket.code,'redemption_url',ticket.redemption_url);
 END IF;
 IF EXISTS(SELECT 1 FROM partner_claims WHERE user_id=p_user) THEN RAISE EXCEPTION 'A referral offer is already associated with this account'; END IF;
 IF NOT EXISTS(SELECT 1 FROM partner_offers WHERE partner_id=a.id AND store=p_store AND kind='free_month' AND active) THEN RAISE EXCEPTION 'This free-month store offer is not active'; END IF;
 IF (SELECT count(*) FROM partner_free_claims WHERE partner_id=a.id)>=100 THEN RAISE EXCEPTION 'All 100 free-month places are claimed. Use the 50%% off offer instead'; END IF;
 PERFORM partner_claim(p_user,a.referral_code);
 IF p_store='PLAY_STORE' THEN
  INSERT INTO partner_free_claims(user_id,partner_id,store,google_offer_id) VALUES(p_user,a.id,p_store,'partner-first-month-free');
  RETURN jsonb_build_object('offer_id','partner-first-month-free');
 END IF;
 SELECT * INTO ticket FROM partner_free_inventory WHERE partner_id=a.id AND store=p_store AND assigned_user IS NULL
 AND expires_at>now()+interval '1 day' ORDER BY expires_at,code LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RAISE EXCEPTION 'Free-month codes are being refreshed; please try again later'; END IF;
 UPDATE partner_free_inventory SET assigned_user=p_user,assigned_at=now() WHERE code=ticket.code;
 INSERT INTO partner_free_claims(user_id,partner_id,store,code) VALUES(p_user,a.id,p_store,ticket.code);
 RETURN jsonb_build_object('redemption_code',ticket.code,'redemption_url',ticket.redemption_url);
END;$$;

DO $$ DECLARE n text; BEGIN
 FOREACH n IN ARRAY ARRAY['partner_begin_provision(uuid,boolean)','partner_inventory_lease(boolean)','partner_reserve_inventory(uuid)'] LOOP
 EXECUTE 'REVOKE ALL ON FUNCTION public.'||n||' FROM PUBLIC,anon,authenticated';
 EXECUTE 'GRANT EXECUTE ON FUNCTION public.'||n||' TO service_role';
 END LOOP;
END;$$;
COMMIT;
