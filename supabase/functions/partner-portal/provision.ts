import { appleToken, googleToken } from './storeTokens.ts';
const APP = '6760333811', SUB = '6763487225';
function checked(result: any) { if (result.error) throw Error('Offer setup could not be saved.'); return result.data; }
async function store(url: string, token: string, body?: unknown) {
  const response = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error(url.includes('apple.com') ? 'Apple offer setup is awaiting completion.' : 'Google Play offer setup is awaiting completion.');
  return response.json();
}
async function applePages(path: string, token: string) {
  const data: any[] = [];
  for (let url = 'https://api.appstoreconnect.apple.com/v1' + path, page = 0; url; page++) {
    if (page > 50 || new URL(url).origin !== 'https://api.appstoreconnect.apple.com') throw Error('Store offer lookup is incomplete.');
    const response = await store(url, token); data.push(...response.data); url = response.links?.next || '';
  }
  return data;
}
async function reserveInventory(db: any, partnerId: string, freeOffer: string, token: string) {
  if (checked(await db.rpc('partner_reserve_inventory', { p_partner: partnerId }))) return;
  if (!checked(await db.rpc('partner_inventory_lease', { p_release: false }))) throw Error('Free-month inventory is being prepared. Please retry shortly.');
  try {
    if (checked(await db.rpc('partner_reserve_inventory', { p_partner: partnerId }))) return;
    const batches = await applePages(`/subscriptionOfferCodes/${freeOffer}/oneTimeUseCodes?limit=100`, token);
    let batch;
    for (const item of batches) {
      if (!item.attributes.active || Date.parse(item.attributes.expirationDate) < Date.now() + 7 * 86400000) continue;
      const count = await db.from('partner_free_inventory').select('code', { count: 'exact', head: true }).eq('apple_batch_id', item.id);
      checked(count); if (!count.count) { batch = item; break; }
    }
    if (!batch) batch = (await store('https://api.appstoreconnect.apple.com/v1/subscriptionOfferCodeOneTimeUseCodes', token, { data: {
      type: 'subscriptionOfferCodeOneTimeUseCodes', attributes: { numberOfCodes: 500, expirationDate: new Date(Date.now() + 150 * 86400000).toISOString().slice(0, 10) },
      relationships: { offerCode: { data: { type: 'subscriptionOfferCodes', id: freeOffer } } },
    } })).data;
    const response = await fetch(`https://api.appstoreconnect.apple.com/v1/subscriptionOfferCodeOneTimeUseCodes/${batch.id}/values`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('Apple code inventory is still processing. Please retry shortly.');
    const codes = (await response.text()).split(/\r?\n/).map(line => line.split(',').map(part => part.trim().replace(/^"|"$/g, '')).find(part => /^[A-Z0-9]{8,64}$/.test(part))).filter(Boolean) as string[];
    if (codes.length < 500 || new Set(codes).size !== codes.length) throw Error('Apple code inventory is incomplete.');
    checked(await db.from('partner_free_inventory').upsert(codes.map(code => ({ code, store: 'APP_STORE', partner_id: null,
      apple_batch_id: batch.id, expires_at: batch.attributes.expirationDate,
      redemption_url: `https://apps.apple.com/redeem?ctx=offercodes&id=${APP}&code=${code}` })), { onConflict: 'code', ignoreDuplicates: true }));
    if (!checked(await db.rpc('partner_reserve_inventory', { p_partner: partnerId }))) throw Error('Free-month inventory is being reserved. Please retry shortly.');
  } finally { checked(await db.rpc('partner_inventory_lease', { p_release: true })); }
}

/** Called after approval and retried from dashboards; persisted codes make store writes idempotent. */
export async function provisionPartner(db: any, partnerId: string, force = false) {
  if (!checked(await db.rpc('partner_begin_provision', { p_partner: partnerId, p_force: force }))) return;
  let failure: string | null = null;
  try {
    const account = checked(await db.from('partner_accounts').select('*').eq('id', partnerId).eq('status', 'active').single());
    const halfOffer = Deno.env.get('PARTNER_APPLE_HALF_OFFER_ID'), freeOffer = Deno.env.get('PARTNER_APPLE_FREE_OFFER_ID');
    if (!halfOffer || !freeOffer || !/^[A-Z0-9]{12}$/.test(account.half_code)) throw Error('Monthly store offer configuration is pending.');
    const token = await appleToken();
    const campaigns = await applePages(`/subscriptions/${SUB}/offerCodes?limit=100`, token);
    for (const [id, mode] of [[halfOffer, 'PAY_AS_YOU_GO'], [freeOffer, 'FREE_TRIAL']]) {
      const offer = campaigns.find(item => item.id === id)?.attributes;
      if (!offer?.active || offer.duration !== 'ONE_MONTH' || offer.numberOfPeriods !== 1 || offer.offerMode !== mode
        || offer.offerEligibility !== 'REPLACE_INTRO_OFFERS' || offer.customerEligibilities?.join(',') !== 'NEW') throw Error('Apple campaign verification is pending.');
    }
    let custom = (await applePages(`/subscriptionOfferCodes/${halfOffer}/customCodes?limit=200`, token)).find(item => item.attributes.customCode === account.half_code);
    if (!custom) {
      try { custom = (await store('https://api.appstoreconnect.apple.com/v1/subscriptionOfferCodeCustomCodes', token, { data: {
        type: 'subscriptionOfferCodeCustomCodes', attributes: { customCode: account.half_code, numberOfCodes: 25000 },
        relationships: { offerCode: { data: { type: 'subscriptionOfferCodes', id: halfOffer } } },
      } })).data; }
      catch (error) {
        custom = (await applePages(`/subscriptionOfferCodes/${halfOffer}/customCodes?limit=200`, token)).find(item => item.attributes.customCode === account.half_code);
        if (!custom) throw error;
      }
    }
    if (!custom.attributes.active) throw Error('Apple coupon activation is pending.');
    checked(await db.from('partner_offers').upsert({ partner_id: partnerId, store: 'APP_STORE', kind: 'half_price', code: account.half_code,
      redemption_url: `https://apps.apple.com/redeem?ctx=offercodes&id=${APP}&code=${account.half_code}`, store_reference: custom.id, active: true, max_redemptions: null }, { onConflict: 'partner_id,store,kind' }));
    await reserveInventory(db, partnerId, freeOffer, token);
    checked(await db.from('partner_offers').upsert({ partner_id: partnerId, store: 'APP_STORE', kind: 'free_month', code: account.free_code,
      redemption_url: `https://apps.apple.com/app/id${APP}`, store_reference: freeOffer, active: true, max_redemptions: 100 }, { onConflict: 'partner_id,store,kind' }));
    if (Deno.env.get('PARTNER_GOOGLE_READY') === 'true') {
      const google = await googleToken();
      for (const [kind, offerId] of [['half_price', 'partner-first-month-half'], ['free_month', 'partner-first-month-free']]) {
        const offer = await store(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.spicestrong.app/subscriptions/premium_monthly/basePlans/monthly/offers/${offerId}`, google);
        const phase = offer.phases?.[0];
        if (offer.state !== 'ACTIVE' || offer.phases.length !== 1 || phase.duration !== 'P1M' || phase.recurrenceCount !== 1 || !phase.regionalConfigs?.length
          || phase.regionalConfigs.some((r: any) => kind === 'half_price' ? r.relativeDiscount !== 0.5 : !r.free)) throw Error('Google campaign verification is pending.');
        checked(await db.from('partner_offers').upsert({ partner_id: partnerId, store: 'PLAY_STORE', kind,
          code: kind === 'half_price' ? account.half_code : account.free_code,
          redemption_url: 'https://play.google.com/store/apps/details?id=com.spicestrong.app', store_reference: offerId,
          active: true, max_redemptions: kind === 'free_month' ? 100 : null }, { onConflict: 'partner_id,store,kind' }));
      }
    }
  } catch (error) { failure = error instanceof Error ? error.message : 'Store offer setup is pending.'; }
  checked(await db.from('partner_provisioning').update({ state: failure ? 'pending' : 'ready', last_error: failure,
    lease_until: null, updated_at: new Date().toISOString() }).eq('partner_id', partnerId));
}
