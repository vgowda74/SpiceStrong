-- Executed inside a transaction that is always rolled back. No real emails or payments.
DO $checks$
DECLARE
 owner_id uuid:=gen_random_uuid(); subscriber_id uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid();
 application_id uuid:=gen_random_uuid(); pid uuid; code text; free_code text;
 uid uuid; ticket jsonb; summary jsonb; i integer; store_name text; refused boolean;
 event_base jsonb; payout uuid;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 (owner_id,'partner-owner-'||owner_id||'@example.invalid',now()),
 (subscriber_id,'partner-subscriber-'||subscriber_id||'@example.invalid',now()),
 (admin_id,'partner-admin-'||admin_id||'@example.invalid',now());
 INSERT INTO partner_admins VALUES(admin_id);
 INSERT INTO partner_applications(id,email,name) VALUES(application_id,'partner-owner-'||owner_id||'@example.invalid','Rollback fixture');
 pid:=partner_approve(application_id);
 IF partner_approve(application_id)<>pid THEN RAISE EXCEPTION 'Approval must be idempotent'; END IF;
 SELECT referral_code,a.free_code INTO code,free_code FROM partner_accounts a WHERE id=pid;
 refused:=false;
 BEGIN PERFORM partner_claim(owner_id,code); EXCEPTION WHEN raise_exception THEN refused:=true; END;
 IF NOT refused THEN RAISE EXCEPTION 'Self-referral accepted before dashboard account linking'; END IF;
 PERFORM partner_claim(subscriber_id,code);
 PERFORM partner_claim(subscriber_id,code);
 UPDATE partner_claims SET claimed_at=now()-interval '110 days' WHERE user_id=subscriber_id;
 INSERT INTO partner_products VALUES('APP_STORE','fixture.monthly');
 FOR i IN 1..3 LOOP
  event_base:=jsonb_build_object('id','fixture-event-'||i,'type',CASE WHEN i=1 THEN 'INITIAL_PURCHASE' ELSE 'RENEWAL' END,
   'store','APP_STORE','environment','PRODUCTION','app_user_id',subscriber_id,
   'original_transaction_id','fixture-chain','transaction_id','fixture-tx-'||i,
   'product_id','fixture.monthly','period_type','NORMAL','price',10,'tax_percentage',0.03,'commission_percentage',0.2,
   'purchased_at_ms',extract(epoch FROM now()-((130-i*30)||' days')::interval)*1000,
   'expiration_at_ms',extract(epoch FROM now()-((100-i*30)||' days')::interval)*1000);
  PERFORM partner_record_event(event_base);
  PERFORM partner_record_event(event_base);
 END LOOP;
 IF (SELECT count(*) FROM partner_transactions WHERE transaction_id LIKE 'APP_STORE:fixture-%')<>3 THEN RAISE EXCEPTION 'Webhook idempotency failed'; END IF;
 summary:=partner_summary(pid);
 IF (summary->>'eligible_usd')::numeric<>0 OR (summary->>'pending_usd')::numeric<>5.79 THEN RAISE EXCEPTION 'Unverified proceeds became payable or estimates incorrect: %',summary; END IF;
 FOR i IN 1..3 LOOP
  PERFORM partner_reconcile('APP_STORE:fixture-tx-'||i,7.2,'fixture-report',admin_id);
 END LOOP;
 summary:=partner_summary(pid);
 IF (summary->>'eligible_usd')::numeric<>5.4 THEN RAISE EXCEPTION 'Three completed verified months not eligible: %',summary; END IF;
 refused:=false;
 BEGIN PERFORM partner_record_payout(pid,ARRAY['APP_STORE:fixture-tx-1'],1.8,'fixture-paypal',subscriber_id);
 EXCEPTION WHEN raise_exception THEN refused:=true; END;
 IF NOT refused THEN RAISE EXCEPTION 'Non-admin recorded payout'; END IF;
 INSERT INTO partner_payout_profiles VALUES(pid,'payout@example.invalid','US',now());
 payout:=partner_record_payout(pid,ARRAY['APP_STORE:fixture-tx-1','APP_STORE:fixture-tx-2','APP_STORE:fixture-tx-3'],5.4,'fixture-paypal-reference',admin_id);
 IF payout IS NULL OR (partner_summary(pid)->>'paid_usd')::numeric<>5.4 THEN RAISE EXCEPTION 'Payout summary incorrect'; END IF;
 refused:=false;
 BEGIN PERFORM partner_record_payout(pid,ARRAY['APP_STORE:fixture-tx-1'],1.8,'fixture-duplicate-paypal',admin_id);
 EXCEPTION WHEN raise_exception THEN refused:=true; END;
 IF NOT refused THEN RAISE EXCEPTION 'Duplicate payout accepted'; END IF;
 PERFORM partner_record_event(event_base||jsonb_build_object('id','fixture-refund','type','CANCELLATION','cancel_reason','CUSTOMER_SUPPORT'));
 IF (partner_summary(pid)->>'adjustments_usd')::numeric<>1.8 THEN RAISE EXCEPTION 'Post-payout refund adjustment missing'; END IF;
 -- Refund arrives before purchase. The tombstone must survive and mark the future purchase.
 PERFORM partner_record_event(event_base||jsonb_build_object('id','fixture-early-refund','type','CANCELLATION','cancel_reason','CUSTOMER_SUPPORT','transaction_id','fixture-late-tx'));
 PERFORM partner_record_event(event_base||jsonb_build_object('id','fixture-late-purchase','type','RENEWAL','transaction_id','fixture-late-tx'));
 IF NOT (SELECT refunded FROM partner_transactions WHERE transaction_id='APP_STORE:fixture-late-tx') THEN RAISE EXCEPTION 'Out-of-order refund lost'; END IF;
 -- Sandbox events must never contribute production earnings.
 PERFORM partner_record_event(event_base||jsonb_build_object('id','fixture-sandbox','environment','SANDBOX','transaction_id','fixture-sandbox'));
 IF EXISTS(SELECT 1 FROM partner_events WHERE id='fixture-sandbox') THEN RAISE EXCEPTION 'Sandbox event accepted'; END IF;
 -- A shared campaign, two stores, and 100 concurrent-safe places.
 INSERT INTO partner_offers(partner_id,store,kind,code,redemption_url,store_reference,active,max_redemptions) VALUES
 (pid,'APP_STORE','free_month','fixture-apple','https://apps.apple.com/redeem','fixture-reference',true,100),
 (pid,'PLAY_STORE','free_month','fixture-google','https://play.google.com/redeem','fixture-reference',true,100);
 FOR i IN 1..101 LOOP
  uid:=gen_random_uuid();
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(uid,'partner-claim-'||uid||'@example.invalid',now());
  store_name:=CASE WHEN i%2=0 THEN 'APP_STORE' ELSE 'PLAY_STORE' END;
  INSERT INTO partner_free_inventory(code,partner_id,store,redemption_url,expires_at)
   VALUES('fixture-code-'||i,pid,store_name,'https://apps.apple.com/redeem',now()+interval '10 days');
  IF i<=100 THEN
   ticket:=partner_claim_free(uid,free_code,store_name);
   IF partner_claim_free(uid,free_code,store_name)<>ticket THEN RAISE EXCEPTION 'Repeated claim issued a different code'; END IF;
  ELSE
   refused:=false;
   BEGIN PERFORM partner_claim_free(uid,free_code,store_name); EXCEPTION WHEN raise_exception THEN refused:=true; END;
   IF NOT refused THEN RAISE EXCEPTION '101st cross-platform claim accepted'; END IF;
  END IF;
 END LOOP;
 IF (SELECT count(*) FROM partner_free_claims WHERE partner_id=pid)<>100 THEN RAISE EXCEPTION 'Shared claim count incorrect'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relname LIKE 'partner_%' AND c.relkind='r' AND NOT c.relrowsecurity)
 THEN RAISE EXCEPTION 'Partner table missing RLS'; END IF;
 IF has_table_privilege('anon','partner_accounts','SELECT') OR has_table_privilege('authenticated','partner_payout_profiles','SELECT')
 OR has_function_privilege('authenticated','partner_record_event(jsonb)','EXECUTE')
 OR has_function_privilege('anon','partner_claim_free(uuid,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Private partner privileges exposed'; END IF;
END;
$checks$;
SELECT 'approval, self-referral, attribution, idempotency, estimates, verification, payouts, refunds, sandbox exclusion, shared first-100 cap, private privileges' AS passed;
