# SpiceStrong promotion partners

Implementation based on SpiceChef's promotion partner flow. Website source lives in the nested `spicestrong-website` Git repository and is published at https://spicestrong.app. The sibling checkout with the same name is a separate checkout and has not been changed.

## Routes and behavior

- `/partners`: public partner application, reward terms and email sign-in.
- `/partner`: approved partner dashboard with store coupon cards, referral code, full-history totals, editable PayPal email/country, latest 100 purchases and latest 100 payments.
- `/admin`: separate administrator sign-in and server-authorized application approval/decline, resend invitation, account suspension, store offer configuration, proceeds reconciliation and completed-payment recording. Administrator emails point to `/admin`; partner emails point to `/partner`. Signing in never grants an administrator role.
- The monthly mobile paywall accepts a referral code before purchase. RevenueCat is identified with the signed-in Supabase user ID before checkout or iOS code redemption. The selected billing period never silently falls back to another period.

Each partner has one free-month campaign code and one half-price code shared across both platforms. The free-month campaign atomically reserves at most 100 places across both platforms, issuing a private Apple single-use code or a saved Google native subscription offer. The optional tracking-only code gives no discount. Coupon setup runs automatically after administrator approval and retries pending setup from dashboard requests; an administrator can force a retry. Only verified active store offers are displayed. Apple private inventory is replenished in batches and reserved per partner without exposing it publicly.

## Activation

1. The migrations `202611150001_partner_program.sql`, `202611150002_partner_admin_login.sql`, `202611150003_shared_free_month.sql`, `202611160001_partner_admin_lookup.sql`, and `202611160002_automatic_partner_offers.sql` are applied to **SpiceStrong's** Supabase project and recorded in migration history. The admin email view exposes only administrator addresses to the portal server; the service role has no unrestricted access to `auth.users`. Do not apply SpiceChef migrations here.
2. Create/sign in the desired administrator in Supabase Auth. Add its UUID to `public.partner_admins` using trusted SQL. Mobile device-admin flags do not authorize this portal.

   ```sql
   insert into public.partner_admins(user_id) values ('YOUR_AUTH_USER_UUID');
   ```

3. Add the exact RevenueCat monthly product identifiers to `partner_products`. Include the Google base-plan suffix as sent in webhooks; do not guess identifiers or include yearly products. Nothing earns rewards until its product/store pair is allowlisted.

   ```sql
   insert into public.partner_products(store, product_id)
   values ('APP_STORE', 'EXACT_MONTHLY_PRODUCT_ID'),
          ('PLAY_STORE', 'EXACT_MONTHLY_PRODUCT_AND_BASE_PLAN_ID');
   ```

4. Configure Edge Function secrets: `PARTNER_SITE_URL=https://spicestrong.app`, `RESEND_API_KEY`, `PARTNER_EMAIL_FROM` (verified sender), and a new random `PARTNER_REWARDS_WEBHOOK_SECRET`. Supabase supplies its server URL and service-role key. Never place these secrets in website code.
5. Deploy `partner-portal` and `partner-rewards-webhook` using the checked-in function JWT settings. The portal verifies user JWTs internally, with public apply/login actions. The webhook requires `Authorization: Bearer <PARTNER_REWARDS_WEBHOOK_SECRET>` independently of Supabase JWT auth.
6. Configure a RevenueCat webhook pointing to `/functions/v1/partner-rewards-webhook` with that authorization header. Include initial purchases, renewals and cancellations/refunds. Only production App Store/Google Play events are counted. Trials establish attribution but earn nothing.
7. Run `node scripts/configure-partner-website.cjs` to write **only public** Supabase browser credentials and directory route source. Publish the nested website through its existing hosting workflow. Add the partner origin to Supabase Auth's allowed redirects. No Sites project or new hosting destination is required.
8. Create the real monthly offers in the stores, then use `/admin` to activate each partner's offer configuration and official redemption URL. Configure new-subscriber eligibility, one-month duration, 50% pricing or free pricing and regular renewal pricing in the store itself. For the free campaign, import unused **single-use** store codes using the private inventory form before activating the offer. Do not use reusable promotional codes for this inventory. The dashboard shares `SS-FREE-…`, not the underlying store offer code. The database serializes claims across both stores, reserves at most 100 places per partner, and never reassigns a personal redemption code. An account can recover its same reserved code by entering the campaign code again. Expired or abandoned reservations are not recycled, ensuring the cap cannot be exceeded. Store eligibility checks still apply at redemption. Automatic store code generation and inventory refresh require a separate store API integration; import fresh inventory through the administrator form.
9. Release the mobile source through the normal app-store build process after validation. Older app versions do not have referral entry or the new RevenueCat identity binding.

## Earnings and payouts

The reward rate is 25% of verified USD net proceeds from the first three paid monthly periods, eligible only after all three finish. Trials, zero-price purchases, family shares, yearly products and refunded purchases do not earn rewards. Missing proceeds remain pending; they never become payable by guessing store fees. Summary amounts use the full ledger, independently of the dashboard's latest-100 display.

Verify each purchase against actual store financial reports in `/admin`. Then select eligible purchases, send a PayPal payment outside the portal, and record the actual amount and unique PayPal reference. The database atomically checks eligibility and prevents duplicate payment allocation. The destination email/country are captured on the payment record. Recording a payment does not transfer money.

Refunds are retained even when they arrive before the purchase event. Webhook event IDs and store-prefixed transaction IDs are idempotent. Paid refunds appear as adjustments and block further payout recording until handled; automatic PayPal recovery and an adjustment-resolution UI are not implemented. Financial records are private with RLS and service-role-only access. Admin membership is checked server-side. Partners can only view their own approved account or change their own payout destination.

## Verification status and release checks

The user authorized backend deployment and website publication. All four migrations are deployed to SpiceStrong (`dqghnktxrhsvdkgcjsmc`), both Edge Functions are active, `vgowda@gmail.com` is registered as an administrator, and the website is published through the existing Netlify/GitHub integration. The Resend sender is configured as `SpiceStrong Partners <partners@spicestrong.app>`. Credentials remain server-side or outside the repository.

RevenueCat project `proj61ac6818` has one production webhook covering both stores. Apple `com.spicestrong.premium.month` and Google `premium_monthly:monthly` are allowlisted; the Google monthly product is attached to the existing monthly package and premium entitlement, preserving Apple mappings. Both global store campaigns are active. Apple first-month pricing is at least 50% below each territory's standard price (USA $2.49 after a $4.99 standard month), with one promotional month and normal automatic renewals. Free-month inventory is private; the current partner has 100 codes reserved and the shared pool has 400 remaining. Public coupon codes are identical across stores for each offer.

`/redeem?code=…` lets a customer sign in by email and claim their own offer without partner/admin access. Apple users receive a personal store redemption link; Google users must sign into the updated app with the same email before monthly checkout. Android checkout requests the saved server-side offer and purchases its exact native subscription option; if the option is missing, it blocks the purchase instead of charging full price. Android redemption requires releasing the updated mobile source. Provisioning credentials remain server-side; new Google subscriber eligibility is checked against RevenueCat production subscription history.

Validation performed: JavaScript syntax parsing, HTTP 200/content checks for public/admin/partner routes and assets, transactional PostgreSQL fixtures rolled back after testing approval idempotency, self-referral rejection, duplicate webhook handling, proceeds calculations, payout permissions/duplicate rejection, refund ordering, sandbox exclusion, shared 100-place allocation and private privileges. A real administrator authentication session could read the application list; unauthenticated requests were rejected. The test session was logged out locally. A live sign-in email request was accepted by the configured provider. Browser rendering and on-device mobile checks have not been performed.

Before production activation, validate against a dedicated Supabase project and store sandbox: apply/approve/resend, expired and replayed magic links, partner isolation and admin authorization, monthly referral entry, trials/renewals/refunds arriving out of order, excluded annual products, proceeds verification, duplicate payout attempts, payout-detail editing and both static-host route forms. Sandbox purchases are intentionally ignored by the production earnings function; use an isolated test fixture with production-shaped events rather than changing that filter in production.
