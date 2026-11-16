BEGIN;

CREATE TABLE public.partner_admins(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE);
CREATE TABLE public.partner_applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE CHECK(email=lower(email)),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120), details text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined')),
 consent_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.partner_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), application_id uuid NOT NULL UNIQUE REFERENCES partner_applications(id),
 user_id uuid UNIQUE REFERENCES auth.users(id), email text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
 referral_code text NOT NULL UNIQUE DEFAULT ('SS-'||upper(substring(replace(gen_random_uuid()::text,'-','') FROM 1 FOR 16))),
 created_at timestamptz NOT NULL DEFAULT now()
);
-- Offers are provisioned in the stores first. Never advertise an unconfigured discount.
CREATE TABLE public.partner_offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), partner_id uuid NOT NULL REFERENCES partner_accounts(id),
 store text NOT NULL CHECK(store IN ('APP_STORE','PLAY_STORE')),
 kind text NOT NULL CHECK(kind IN ('free_month','half_price')),
 code text NOT NULL UNIQUE CHECK(code ~ '^[A-Za-z0-9_-]{1,100}$'),
 redemption_url text NOT NULL CHECK(redemption_url ~ '^https://'),
 store_reference text NOT NULL CHECK(length(store_reference)>3),
 active boolean NOT NULL DEFAULT false, max_redemptions integer,
 CHECK(kind<>'free_month' OR max_redemptions=100), UNIQUE(partner_id,store,kind)
);
CREATE TABLE public.partner_claims (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 partner_id uuid NOT NULL REFERENCES partner_accounts(id), code text NOT NULL,
 claimed_at timestamptz NOT NULL DEFAULT now(), consumed_at timestamptz
);
CREATE TABLE public.partner_products (
 store text NOT NULL CHECK(store IN ('APP_STORE','PLAY_STORE')),
 product_id text NOT NULL, PRIMARY KEY(store,product_id)
);
CREATE TABLE public.partner_events(id text PRIMARY KEY,event_type text NOT NULL, received_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.partner_chains (
 original_id text PRIMARY KEY, app_user_id text NOT NULL,
 partner_id uuid REFERENCES partner_accounts(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.partner_transactions (
 transaction_id text PRIMARY KEY, original_id text NOT NULL,
 product_id text NOT NULL, store text NOT NULL, purchased_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL, gross_usd numeric(14,4) NOT NULL CHECK(gross_usd>0),
 estimated_net_usd numeric(14,4), verified_net_usd numeric(14,4) CHECK(verified_net_usd>=0),
 refunded boolean NOT NULL DEFAULT false, CHECK(expires_at>purchased_at)
);
CREATE INDEX partner_transactions_chain ON partner_transactions(original_id,purchased_at);
CREATE INDEX partner_chains_account ON partner_chains(partner_id);
CREATE TABLE public.partner_refunds(transaction_id text PRIMARY KEY);
CREATE TABLE public.partner_reconciliations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), transaction_id text NOT NULL REFERENCES partner_transactions(transaction_id),
 net_usd numeric(14,4) NOT NULL CHECK(net_usd>=0), reference text NOT NULL,
 admin_id uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.partner_payout_profiles (
 partner_id uuid PRIMARY KEY REFERENCES partner_accounts(id), paypal_email text NOT NULL,
 country text NOT NULL CHECK(country ~ '^[A-Z]{2}$'), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.partner_payouts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), partner_id uuid NOT NULL REFERENCES partner_accounts(id),
 amount_usd numeric(14,2) NOT NULL CHECK(amount_usd>0), payment_reference text NOT NULL UNIQUE,
 paypal_email text NOT NULL,country text NOT NULL, admin_id uuid NOT NULL REFERENCES auth.users(id),
 paid_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.partner_payout_items (
 transaction_id text PRIMARY KEY REFERENCES partner_transactions(transaction_id),
 payout_id uuid NOT NULL REFERENCES partner_payouts(id), amount_usd numeric(14,2) NOT NULL CHECK(amount_usd>=0)
);
CREATE TABLE public.partner_rate_limits(key text NOT NULL,bucket timestamptz NOT NULL,hits integer NOT NULL,PRIMARY KEY(key,bucket));

CREATE FUNCTION public.partner_rate_limit(p_key text,p_limit integer) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 DELETE FROM partner_rate_limits WHERE bucket<now()-interval '2 days';
 INSERT INTO partner_rate_limits VALUES(p_key,date_trunc('hour',now()),1)
 ON CONFLICT(key,bucket) DO UPDATE SET hits=partner_rate_limits.hits+1 RETURNING hits INTO n;
 RETURN n<=p_limit;
END;$$;

CREATE FUNCTION public.partner_approve(p_application uuid) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a partner_applications; result uuid;
BEGIN
 SELECT * INTO STRICT a FROM partner_applications WHERE id=p_application FOR UPDATE;
 IF a.status NOT IN ('pending','approved') THEN RAISE EXCEPTION 'Application cannot be approved'; END IF;
 INSERT INTO partner_accounts(application_id,email) VALUES(a.id,a.email) ON CONFLICT(application_id) DO NOTHING;
 UPDATE partner_applications SET status='approved' WHERE id=a.id;
 SELECT id INTO result FROM partner_accounts WHERE application_id=a.id AND status='active';
 IF result IS NULL THEN RAISE EXCEPTION 'Partner is suspended'; END IF;
 RETURN result;
END;$$;

CREATE FUNCTION public.partner_claim(p_user uuid,p_code text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pid uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext(p_user::text));
 IF EXISTS(SELECT 1 FROM partner_chains WHERE app_user_id=p_user::text)
 THEN RAISE EXCEPTION 'Referral codes must be entered before the first subscription'; END IF;
 SELECT id INTO pid FROM partner_accounts WHERE referral_code=p_code AND status='active' AND user_id IS DISTINCT FROM p_user
 AND email IS DISTINCT FROM (SELECT lower(email) FROM auth.users WHERE id=p_user);
 IF pid IS NULL THEN RAISE EXCEPTION 'Referral code is unavailable'; END IF;
 IF EXISTS(SELECT 1 FROM partner_claims WHERE user_id=p_user AND (code<>p_code OR consumed_at IS NOT NULL))
 THEN RAISE EXCEPTION 'A referral is already associated with this account'; END IF;
 INSERT INTO partner_claims(user_id,partner_id,code) VALUES(p_user,pid,p_code)
 ON CONFLICT(user_id) DO NOTHING;
END;$$;

-- Only authenticated RevenueCat webhooks reach this service-role-only function.
CREATE FUNCTION public.partner_record_event(e jsonb) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE original text; tx text; uid text; pid uuid; price numeric; tax numeric; commission numeric;
BEGIN
 IF coalesce(e->>'store','') NOT IN ('APP_STORE','PLAY_STORE') OR coalesce(e->>'environment','')<>'PRODUCTION'
 OR coalesce(e->>'is_family_share','false')='true' THEN RETURN; END IF;
 IF coalesce(e->>'type','') NOT IN ('INITIAL_PURCHASE','RENEWAL','CANCELLATION') THEN RETURN; END IF;
 IF coalesce(e->>'id','')='' OR coalesce(e->>'original_transaction_id','')='' OR coalesce(e->>'transaction_id','')=''
 OR coalesce(e->>'app_user_id','')='' THEN RAISE EXCEPTION 'Missing event identifiers'; END IF;
 uid:=e->>'app_user_id'; original:=(e->>'store')||':'||(e->>'original_transaction_id');
 tx:=(e->>'store')||':'||(e->>'transaction_id');
 -- Serialize refunds with reconciliation/payout so a refund cannot race a payment.
 PERFORM pg_advisory_xact_lock(hashtext('partner-finances'));
 PERFORM pg_advisory_xact_lock(hashtext(uid));
 PERFORM pg_advisory_xact_lock(hashtext(original));
 INSERT INTO partner_events(id,event_type) VALUES(e->>'id',e->>'type') ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 IF e->>'type'='INITIAL_PURCHASE' THEN
  SELECT c.partner_id INTO pid FROM partner_claims c JOIN partner_accounts a ON a.id=c.partner_id
  WHERE c.user_id::text=uid AND c.consumed_at IS NULL AND a.status='active'
  AND a.user_id IS DISTINCT FROM c.user_id
  AND to_timestamp((e->>'purchased_at_ms')::numeric/1000)>=c.claimed_at-interval '2 minutes';
  -- A configured store offer also attributes the subscription without an in-app claim.
  IF pid IS NULL THEN
   SELECT o.partner_id INTO pid FROM partner_offers o JOIN partner_accounts a ON a.id=o.partner_id
   WHERE o.code=e->>'offer_code' AND o.store=e->>'store' AND o.active AND a.status='active'
   AND coalesce(a.user_id::text,'')<>uid;
  END IF;
  IF EXISTS(SELECT 1 FROM partner_chains WHERE app_user_id=uid AND original_id<>original) THEN pid:=NULL; END IF;
  INSERT INTO partner_chains(original_id,app_user_id,partner_id) VALUES(original,uid,pid) ON CONFLICT DO NOTHING;
  IF pid IS NOT NULL THEN UPDATE partner_claims SET consumed_at=now() WHERE user_id::text=uid; END IF;
 END IF;
 IF e->>'type'='CANCELLATION' AND e->>'cancel_reason'='CUSTOMER_SUPPORT' THEN
  INSERT INTO partner_refunds VALUES(tx) ON CONFLICT DO NOTHING;
  UPDATE partner_transactions SET refunded=true WHERE transaction_id=tx;
  RETURN;
 END IF;
 IF e->>'type' NOT IN ('INITIAL_PURCHASE','RENEWAL') OR e->>'period_type'='TRIAL' THEN RETURN; END IF;
 price:=(e->>'price')::numeric; IF price IS NULL OR price<=0 THEN RETURN; END IF;
 tax:=(e->>'tax_percentage')::numeric; commission:=(e->>'commission_percentage')::numeric;
 INSERT INTO partner_transactions(transaction_id,original_id,product_id,store,purchased_at,expires_at,gross_usd,estimated_net_usd,refunded)
 VALUES(tx,original,e->>'product_id',e->>'store',to_timestamp((e->>'purchased_at_ms')::numeric/1000),
 to_timestamp((e->>'expiration_at_ms')::numeric/1000),price,
 CASE WHEN tax BETWEEN 0 AND 1 AND commission BETWEEN 0 AND 1 AND tax+commission<=1 THEN price*(1-tax-commission) END,
 EXISTS(SELECT 1 FROM partner_refunds WHERE transaction_id=tx)) ON CONFLICT DO NOTHING;
END;$$;

CREATE VIEW public.partner_ledger WITH(security_invoker=true) AS
WITH ranked AS (
 SELECT t.*,row_number() OVER(PARTITION BY original_id ORDER BY purchased_at,transaction_id) AS paid_month
 FROM partner_transactions t
), completion AS (
 SELECT original_id,count(*) FILTER(WHERE paid_month<=3 AND NOT refunded AND EXISTS(
  SELECT 1 FROM partner_products p WHERE p.store=r.store AND p.product_id=r.product_id)) AS months,
 max(expires_at) FILTER(WHERE paid_month<=3) AS completion_date,
 bool_and(verified_net_usd IS NOT NULL) FILTER(WHERE paid_month<=3) AS verified
 FROM ranked r GROUP BY original_id
)
SELECT t.*,c.partner_id,round(coalesce(t.verified_net_usd,t.estimated_net_usd)*0.25,2) AS reward_usd,
 CASE WHEN t.refunded THEN 'refunded'
 WHEN t.paid_month>3 OR NOT EXISTS(SELECT 1 FROM partner_products p WHERE p.store=t.store AND p.product_id=t.product_id) THEN 'excluded'
 WHEN c.partner_id IS NULL THEN 'unattributed'
 WHEN i.transaction_id IS NOT NULL THEN 'paid'
 WHEN s.months=3 AND s.completion_date<=now() AND s.verified THEN 'eligible'
 ELSE 'pending' END AS reward_status
FROM ranked t LEFT JOIN partner_chains c USING(original_id) JOIN completion s USING(original_id)
LEFT JOIN partner_payout_items i USING(transaction_id);

CREATE FUNCTION public.partner_summary(p_partner uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object(
 'referred_subscribers',(SELECT count(*) FROM partner_chains WHERE partner_id=p_partner),
 'pending_usd',coalesce(sum(reward_usd) FILTER(WHERE reward_status='pending'),0),
 'eligible_usd',coalesce(sum(reward_usd) FILTER(WHERE reward_status='eligible'),0),
 'paid_usd',(SELECT coalesce(sum(amount_usd),0) FROM partner_payouts WHERE partner_id=p_partner),
 'unknown_proceeds',coalesce(bool_or(reward_status='pending' AND reward_usd IS NULL),false),
 'adjustments_usd',coalesce((SELECT sum(i.amount_usd) FROM partner_payout_items i JOIN partner_ledger l USING(transaction_id)
 WHERE l.partner_id=p_partner AND l.refunded),0)) FROM partner_ledger WHERE partner_id=p_partner;
$$;

CREATE FUNCTION public.partner_reconcile(p_transaction text,p_net numeric,p_reference text,p_admin uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM partner_admins WHERE user_id=p_admin) THEN RAISE EXCEPTION 'Administrator required'; END IF;
 IF p_net IS NULL OR p_net<0 OR length(trim(p_reference))<5 THEN RAISE EXCEPTION 'Invalid reconciliation'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('partner-finances'));
 IF EXISTS(SELECT 1 FROM partner_payout_items WHERE transaction_id=p_transaction) THEN RAISE EXCEPTION 'Already paid; use an audited adjustment'; END IF;
 UPDATE partner_transactions SET verified_net_usd=p_net WHERE transaction_id=p_transaction;
 IF NOT FOUND THEN RAISE EXCEPTION 'Transaction not found'; END IF;
 INSERT INTO partner_reconciliations(transaction_id,net_usd,reference,admin_id) VALUES(p_transaction,p_net,p_reference,p_admin);
END;$$;

-- This records an already completed PayPal payment; it does not send money.
CREATE FUNCTION public.partner_record_payout(p_partner uuid,p_transactions text[],p_amount numeric,p_reference text,p_admin uuid) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE amount numeric; n integer; result uuid; profile partner_payout_profiles;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM partner_admins WHERE user_id=p_admin) THEN RAISE EXCEPTION 'Administrator required'; END IF;
 IF length(trim(p_reference))<5 OR cardinality(p_transactions)<1 OR p_amount IS NULL THEN RAISE EXCEPTION 'Payment details required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('partner-finances'));
 SELECT * INTO STRICT profile FROM partner_payout_profiles WHERE partner_id=p_partner;
 IF EXISTS(SELECT 1 FROM partner_payout_items i JOIN partner_transactions t USING(transaction_id)
 JOIN partner_chains c USING(original_id) WHERE c.partner_id=p_partner AND t.refunded)
 THEN RAISE EXCEPTION 'Resolve refunded paid rewards before recording another payout'; END IF;
 SELECT sum(reward_usd),count(*) INTO amount,n FROM partner_ledger
 WHERE partner_id=p_partner AND reward_status='eligible' AND transaction_id=ANY(p_transactions);
 IF n<>cardinality(p_transactions) OR amount IS NULL OR amount<=0 OR amount<>p_amount
 THEN RAISE EXCEPTION 'Select eligible unpaid transactions matching the completed payment amount'; END IF;
 INSERT INTO partner_payouts(partner_id,amount_usd,payment_reference,paypal_email,country,admin_id)
 VALUES(p_partner,amount,trim(p_reference),profile.paypal_email,profile.country,p_admin) RETURNING id INTO result;
 INSERT INTO partner_payout_items(transaction_id,payout_id,amount_usd)
 SELECT transaction_id,result,reward_usd FROM partner_ledger WHERE transaction_id=ANY(p_transactions);
 RETURN result;
END;$$;

DO $$ DECLARE n text; BEGIN
 FOREACH n IN ARRAY ARRAY['partner_admins','partner_applications','partner_accounts','partner_offers','partner_claims',
 'partner_products','partner_events','partner_chains','partner_transactions','partner_refunds','partner_reconciliations',
 'partner_payout_profiles','partner_payouts','partner_payout_items','partner_rate_limits'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',n);
  EXECUTE format('GRANT ALL ON public.%I TO service_role',n);
 END LOOP;
 FOREACH n IN ARRAY ARRAY['partner_rate_limit(text,integer)','partner_approve(uuid)','partner_claim(uuid,text)',
 'partner_record_event(jsonb)','partner_summary(uuid)','partner_reconcile(text,numeric,text,uuid)',
 'partner_record_payout(uuid,text[],numeric,text,uuid)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION public.'||n||' FROM PUBLIC,anon,authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.'||n||' TO service_role';
 END LOOP;
END;$$;
REVOKE ALL ON partner_ledger FROM PUBLIC,anon,authenticated;
GRANT SELECT ON partner_ledger TO service_role;
COMMIT;
