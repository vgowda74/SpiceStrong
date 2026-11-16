DO $checks$
DECLARE owner uuid:=gen_random_uuid(); customer uuid:=gen_random_uuid(); app uuid:=gen_random_uuid(); pid uuid; a partner_accounts; ticket jsonb; refused boolean;
BEGIN
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(owner,'offer-owner-'||owner||'@example.invalid',now()),(customer,'offer-customer-'||customer||'@example.invalid',now());
 INSERT INTO partner_applications(id,email,name) VALUES(app,'offer-owner-'||owner||'@example.invalid','Automatic offer test');
 pid:=partner_approve(app); SELECT * INTO a FROM partner_accounts WHERE id=pid;
 IF a.half_code !~ '^SS50[A-Z0-9]{8}$' THEN RAISE EXCEPTION 'Invalid generated half-price code'; END IF;
 IF NOT partner_begin_provision(pid) THEN RAISE EXCEPTION 'Initial provisioning lease unavailable'; END IF;
 IF partner_begin_provision(pid,true) THEN RAISE EXCEPTION 'Concurrent provisioning was not serialized'; END IF;
 UPDATE partner_provisioning SET lease_until=NULL,state='ready' WHERE partner_id=pid;
 IF partner_begin_provision(pid) THEN RAISE EXCEPTION 'Ready partner unnecessarily reprovisioned'; END IF;
 INSERT INTO partner_offers(partner_id,store,kind,code,redemption_url,store_reference,active,max_redemptions) VALUES
 (pid,'APP_STORE','half_price',a.half_code,'https://apps.apple.com/redeem','fixture-half',true,NULL),
 (pid,'PLAY_STORE','half_price',a.half_code,'https://play.google.com/store/apps/details?id=com.spicestrong.app','partner-first-month-half',true,NULL),
 (pid,'PLAY_STORE','free_month',a.free_code,'https://play.google.com/store/apps/details?id=com.spicestrong.app','partner-first-month-free',true,100);
 PERFORM partner_claim(customer,a.half_code);
 IF (SELECT code FROM partner_claims WHERE user_id=customer)<>a.half_code THEN RAISE EXCEPTION 'Half-price referral not associated'; END IF;
 refused:=false;
 BEGIN PERFORM partner_claim_free(customer,a.free_code,'PLAY_STORE'); EXCEPTION WHEN raise_exception THEN refused:=true; END;
 IF NOT refused THEN RAISE EXCEPTION 'Offer switching accepted'; END IF;
 DELETE FROM partner_claims WHERE user_id=customer;
 ticket:=partner_claim_free(customer,a.free_code,'PLAY_STORE');
 IF ticket->>'offer_id'<>'partner-first-month-free' OR ticket ? 'redemption_code' THEN RAISE EXCEPTION 'Google must receive a native offer, not a fake promo code'; END IF;
 IF (SELECT count(*) FROM partner_free_claims WHERE partner_id=pid)<>1 THEN RAISE EXCEPTION 'Google free month did not consume a shared place'; END IF;
 IF partner_claim_free(customer,a.free_code,'PLAY_STORE')<>ticket THEN RAISE EXCEPTION 'Repeated Google claim changed'; END IF;
 INSERT INTO partner_free_inventory(code,partner_id,store,redemption_url,expires_at,apple_batch_id)
 SELECT 'FIXTUREPOOL'||i,NULL,'APP_STORE','https://apps.apple.com/redeem',now()+interval '30 days','fixture-batch' FROM generate_series(1,100) i;
 IF NOT partner_reserve_inventory(pid) OR NOT partner_reserve_inventory(pid) THEN RAISE EXCEPTION 'Inventory reservation not idempotent'; END IF;
 IF (SELECT count(*) FROM partner_free_inventory WHERE partner_id=pid)<>100 THEN RAISE EXCEPTION 'Partner must receive exactly 100 private codes'; END IF;
 UPDATE partner_free_inventory SET assigned_user=customer WHERE code='FIXTUREPOOL1';
 PERFORM partner_record_event(jsonb_build_object('id','fixture-private-redemption','type','INITIAL_PURCHASE','store','APP_STORE','environment','PRODUCTION',
  'app_user_id','$RCAnonymousID:fixture-private','original_transaction_id','fixture-private-chain','transaction_id','fixture-private-tx',
  'product_id','com.spicestrong.premium.month','period_type','TRIAL','price',0,'offer_code','FIXTUREPOOL1','purchased_at_ms',extract(epoch FROM now())*1000));
 IF (SELECT partner_id FROM partner_chains WHERE original_id='APP_STORE:fixture-private-chain') IS DISTINCT FROM pid THEN RAISE EXCEPTION 'Legacy anonymous store redemption lost attribution'; END IF;
 IF has_table_privilege('authenticated','partner_provisioning','SELECT') OR has_function_privilege('anon','partner_reserve_inventory(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Private provisioning access exposed'; END IF;
END;
$checks$;
