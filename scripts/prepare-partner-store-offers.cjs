// Creates/verifies only SpiceStrong monthly promotion campaigns. No credentials or private codes are written.
const fs = require('node:fs');
const path = require('node:path');
const { jwt } = require('./verify-store-access.cjs');
const APP = '6760333811', SUB = '6763487225', PACKAGE = 'com.spicestrong.app';
const reportPath = path.join(__dirname, '../output/partner-store-offers.json');
const pricePath = path.join(__dirname, '../output/partner-half-price-points.json');
async function json(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(40000) });
  const body = await response.json();
  if (!response.ok) throw Error(`Store HTTP ${response.status}: ${JSON.stringify(body.errors?.map(e => ({ code: e.code, detail: e.detail })) ?? body.error?.message ?? 'Request rejected').slice(0, 1200)}`);
  return body;
}
async function apple(endpoint, body) {
  const now = Math.floor(Date.now() / 1000), e = process.env;
  const token = jwt({ alg: 'ES256', kid: e.ASC_KEY_ID, typ: 'JWT' }, { iss: e.ASC_ISSUER_ID, iat: now - 10, exp: now + 600, aud: 'appstoreconnect-v1' }, fs.readFileSync(e.ASC_KEY_FILE), 'sha256');
  const url = endpoint.startsWith('https:') ? endpoint : 'https://api.appstoreconnect.apple.com' + endpoint;
  if (new URL(url).origin !== 'https://api.appstoreconnect.apple.com') throw Error('Unexpected Apple host');
  return json(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
async function pages(endpoint) {
  const data = [], included = [];
  for (let next = endpoint, n = 0; next; n++) {
    if (n > 100) throw Error('Pagination limit exceeded');
    const response = await apple(next); data.push(...response.data); included.push(...(response.included ?? [])); next = response.links?.next;
  }
  return { data, included };
}
async function campaigns() {
  const subscription = (await apple('/v1/subscriptions/' + SUB)).data;
  if (subscription.attributes.productId !== 'com.spicestrong.premium.month' || subscription.attributes.subscriptionPeriod !== 'ONE_MONTH' || subscription.attributes.state !== 'APPROVED') throw Error('Unexpected monthly subscription');
  const prices = await pages(`/v1/subscriptions/${SUB}/prices?include=subscriptionPricePoint,territory&limit=200`);
  const today = new Date().toISOString().slice(0, 10), current = new Map();
  for (const row of prices.data) {
    if (row.attributes.preserved || row.attributes.startDate && row.attributes.startDate > today) continue;
    const territory = row.relationships.territory.data.id;
    if (!current.has(territory) || (row.attributes.startDate ?? '') > (current.get(territory).attributes.startDate ?? '')) current.set(territory, row);
  }
  const standards = [...current].map(([territory, row]) => {
    const point = prices.included.find(p => p.type === 'subscriptionPricePoints' && p.id === row.relationships.subscriptionPricePoint.data.id);
    if (!point) throw Error('Missing standard price point');
    return { territory, standard: Number(point.attributes.customerPrice) };
  });
  if (!standards.some(p => p.territory === 'USA') || standards.length < 100) throw Error('Incomplete monthly prices');
  const cache = fs.existsSync(pricePath) ? JSON.parse(fs.readFileSync(pricePath, 'utf8')) : {};
  let completed = 0;
  const queue = standards.filter(p => !cache[p.territory] || cache[p.territory].standard !== p.standard);
  const worker = async () => {
    for (;;) {
      const region = queue.shift(); if (!region) return;
      let next = `/v1/subscriptions/${SUB}/pricePoints?` + new URLSearchParams({ 'filter[territory]': region.territory, 'fields[subscriptionPricePoints]': 'customerPrice', limit: '200' });
      let best;
      while (next) {
        const result = await apple(next);
        for (const point of result.data) {
          const price = Number(point.attributes.customerPrice);
          if (price > 0 && price <= region.standard / 2 && (!best || price > best.discount)) best = { ...region, discount: price, point_id: point.id };
        }
        if (best && (region.standard / 2 - best.discount) / (region.standard / 2) < 0.025) break;
        next = result.links?.next;
      }
      if (!best) throw Error('No half-price tier for ' + region.territory);
      cache[region.territory] = best;
      fs.writeFileSync(pricePath, JSON.stringify(cache, null, 2));
      if (++completed % 30 === 0) console.log('Verified discounted Apple prices in', completed, 'territories.');
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const selected = standards.map(p => cache[p.territory]);
  if (selected.some(p => !(p.discount > 0 && p.discount <= p.standard / 2))) throw Error('Half-price verification failed');
  let offers = (await pages(`/v1/subscriptions/${SUB}/offerCodes?limit=100`)).data;
  const result = {};
  for (const kind of ['half', 'free']) {
    const name = kind === 'half' ? 'SPICESTRONG_PARTNER_FIRST_MONTH_HALF' : 'SPICESTRONG_PARTNER_FIRST_100_FREE';
    let offer = offers.find(o => o.attributes.name === name);
    if (!offer) {
      const included = selected.map((price, index) => ({ type: 'subscriptionOfferCodePrices', id: '${' + kind + '-price-' + index + '}', relationships: {
        territory: { data: { type: 'territories', id: price.territory } },
        ...(kind === 'half' ? { subscriptionPricePoint: { data: { type: 'subscriptionPricePoints', id: price.point_id } } } : {}),
      } }));
      offer = (await apple('/v1/subscriptionOfferCodes', { data: { type: 'subscriptionOfferCodes', attributes: {
        name, customerEligibilities: ['NEW'], offerEligibility: 'REPLACE_INTRO_OFFERS', duration: 'ONE_MONTH', offerMode: kind === 'half' ? 'PAY_AS_YOU_GO' : 'FREE_TRIAL', numberOfPeriods: 1, autoRenewEnabled: true,
      }, relationships: { subscription: { data: { type: 'subscriptions', id: SUB } }, prices: { data: included.map(p => ({ type: p.type, id: p.id })) } } }, included })).data;
    }
    const verified = (await apple('/v1/subscriptionOfferCodes/' + offer.id)).data;
    if (!verified.attributes.active || verified.attributes.duration !== 'ONE_MONTH' || verified.attributes.customerEligibilities.join(',') !== 'NEW' || verified.attributes.numberOfPeriods !== 1 || verified.attributes.offerMode !== (kind === 'half' ? 'PAY_AS_YOU_GO' : 'FREE_TRIAL')) throw Error('Apple campaign mismatch');
    result[kind + '_offer_id'] = offer.id;
    console.log('Verified Apple', kind === 'half' ? 'half-price first month' : 'one-month-free', 'campaign.');
  }
  result.app_id = APP; result.subscription_id = SUB; result.territories = selected.length; result.us_price = cache.USA;
  return result;
}
async function google() {
  const e = process.env, account = JSON.parse(fs.readFileSync(e.GOOGLE_PLAY_SERVICE_ACCOUNT, 'utf8')), now = Math.floor(Date.now() / 1000);
  const assertion = jwt({ alg: 'RS256', typ: 'JWT' }, { iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now - 10, exp: now + 600 }, account.private_key, 'RSA-SHA256');
  const auth = await json('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const headers = { Authorization: `Bearer ${auth.access_token}`, 'Content-Type': 'application/json' };
  const call = (url, body) => json(url, { headers, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
  const root = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`;
  const subscription = await call(root + '/subscriptions/premium_monthly');
  const base = subscription.basePlans.find(p => p.basePlanId === 'monthly' && p.state === 'ACTIVE' && p.autoRenewingBasePlanType?.billingPeriodDuration === 'P1M');
  if (!base) throw Error('Active Google monthly base plan missing');
  const conversion = await call(root + '/pricing:convertRegionPrices', { price: { currencyCode: 'USD', units: '4', nanos: 990000000 } });
  const version = conversion.regionVersion?.version; if (!version) throw Error('Google region version missing');
  const report = { product_id: 'premium_monthly', base_plan_id: 'monthly' };
  for (const kind of ['half', 'free']) {
    const offerId = kind === 'half' ? 'partner-first-month-half' : 'partner-first-month-free';
    const url = root + '/subscriptions/premium_monthly/basePlans/monthly/offers';
    let offer;
    const existingResponse = await fetch(url + '/' + offerId, { headers, signal: AbortSignal.timeout(30000) });
    if (existingResponse.ok) offer = await existingResponse.json();
    else if (existingResponse.status !== 404) throw Error('Google offer lookup HTTP ' + existingResponse.status);
    if (!offer) offer = await call(url + '?' + new URLSearchParams({ offerId, 'regionsVersion.version': version }), {
      packageName: PACKAGE, productId: 'premium_monthly', basePlanId: 'monthly', offerId,
      offerTags: [{ tag: 'rc-ignore-offer' }, { tag: kind === 'half' ? 'partner-half' : 'partner-free-100' }],
      phases: [{ duration: 'P1M', recurrenceCount: 1, regionalConfigs: base.regionalConfigs.map(r => ({ regionCode: r.regionCode, ...(kind === 'half' ? { relativeDiscount: 0.5 } : { free: {} }) })),
        otherRegionsConfig: kind === 'half' ? { relativeDiscount: 0.5 } : { free: {} } }],
      regionalConfigs: base.regionalConfigs.map(r => ({ regionCode: r.regionCode, newSubscriberAvailability: r.newSubscriberAvailability })),
      otherRegionsConfig: { otherRegionsNewSubscriberAvailability: true },
    });
    if (offer.state === 'DRAFT') offer = await call(url + '/' + offerId + ':activate', {});
    const phase = offer.phases?.[0];
    if (offer.state !== 'ACTIVE' || offer.phases.length !== 1 || phase.duration !== 'P1M' || phase.recurrenceCount !== 1 || phase.regionalConfigs.some(r => kind === 'half' ? r.relativeDiscount !== 0.5 : !r.free)) throw Error('Google campaign mismatch');
    report[kind + '_offer_id'] = offerId;
    console.log('Verified Google', kind === 'half' ? 'half-price first month' : 'one-month-free', 'offer.');
  }
  return report;
}
(async () => {
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  const previous = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')) : {};
  const appleResult = await campaigns();
  fs.writeFileSync(reportPath, JSON.stringify({ ...previous, apple: appleResult }, null, 2));
  const googleResult = await google();
  const report = { apple: appleResult, google: googleResult };
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log('Monthly promotion campaigns prepared; normal subscription prices unchanged.');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
