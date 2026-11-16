import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const site = Deno.env.get('PARTNER_SITE_URL') || 'https://spicestrong.app';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const allowedOrigin = new URL(site).origin;
const headers = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
class RequestError extends Error { constructor(message: string, public status = 400) { super(message); } }
function check(result: { error: unknown }) { if (result.error) throw new Error('Database request failed'); }
const text = (v: unknown, max = 500) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const email = (v: unknown) => {
  const value = text(v, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new RequestError('Enter a valid email address');
  return value;
};
const id = (v: unknown) => {
  const value = text(v, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new RequestError('Invalid identifier');
  return value;
};
async function rpc(name: string, args: Record<string, unknown>) {
  const result = await db.rpc(name, args);
  if (result.error) {
    // Return business-rule errors, but never database internals or SQL text.
    if (result.error.code === 'P0001') throw new RequestError(result.error.message);
    check(result);
  }
  return result.data;
}
async function limited(key: string, max: number) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const hashed = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  if (!await rpc('partner_rate_limit', { p_key: hashed, p_limit: max })) throw new RequestError('Please try again later', 429);
}
async function sendApproval(address: string, purpose: 'approval' | 'login' | 'admin_login' = 'approval') {
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('PARTNER_EMAIL_FROM');
  if (!key || !from) throw new RequestError('Email delivery is not configured; configure the sender and request a new sign-in link.', 503);
  const destination = purpose === 'admin_login' ? '/admin' : '/partner';
  const result = await db.auth.admin.generateLink({ type: 'magiclink', email: address,
    options: { redirectTo: `${allowedOrigin}${destination}` } });
  check(result);
  const properties = result.data.properties;
  if (!properties?.hashed_token) throw new Error('Could not create sign-in link');
  const token = properties.hashed_token;
  // Verify the token on the same origin, without exposing a service credential.
  const type = properties.verification_type;
  const link = `${allowedOrigin}${destination}#${new URLSearchParams({ token_hash: token, type }).toString()}`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [address], subject: purpose === 'admin_login' ? 'Sign in to SpiceStrong Administration' : purpose === 'approval' ? 'Your SpiceStrong partner dashboard is ready' : 'Sign in to SpiceStrong Partners',
      text: `${purpose === 'admin_login' ? 'Use this secure link to sign in to SpiceStrong administration and manage partner applications.' : purpose === 'approval' ? 'Your SpiceStrong promotion partner application is approved.' : 'Use this secure link to sign in to your SpiceStrong partner dashboard.'}\n\n${link}\n\nThis single-use link expires. Request a fresh link at ${allowedOrigin}${destination}.` }),
  });
  if (!response.ok) throw new RequestError('Approval saved, but the email provider could not send the invitation. Check the sender settings and resend.', 502);
}
async function rows(query: any) { const result = await query; check(result); return result.data; }
async function dashboard(partner: any) {
  return {
    partner,
    summary: await rpc('partner_summary', { p_partner: partner.id }),
    offers: (await rows(db.from('partner_offers').select('store,kind,code,redemption_url,max_redemptions').eq('partner_id', partner.id).eq('active', true)))
      .map((offer: any) => offer.kind === 'free_month' ? { store: offer.store, kind: offer.kind } : offer),
    free_claimed: (await rows(db.from('partner_free_claims').select('user_id').eq('partner_id', partner.id))).length,
    payout: (await rows(db.from('partner_payout_profiles').select('paypal_email,country,updated_at').eq('partner_id', partner.id).maybeSingle())),
    earnings: await rows(db.from('partner_ledger').select('transaction_id,purchased_at,paid_month,reward_status,reward_usd,store,verified_net_usd').eq('partner_id', partner.id).order('purchased_at', { ascending: false }).limit(100)),
    payments: await rows(db.from('partner_payouts').select('id,amount_usd,payment_reference,paid_at,paypal_email,country').eq('partner_id', partner.id).order('paid_at', { ascending: false }).limit(100)),
  };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  const origin = req.headers.get('origin');
  if (origin && origin !== allowedOrigin) return reply({ error: 'Origin not allowed' }, 403);
  try {
    const raw = await req.text();
    if (raw.length > 20000) return reply({ error: 'Request too large' }, 413);
    let input: any;
    try { input = JSON.parse(raw); } catch { throw new RequestError('Invalid request'); }
    if (!input || typeof input !== 'object') throw new RequestError('Invalid request');
    const action = text(input.action, 40);
    if (action === 'apply' || action === 'login') {
      const address = email(input.email);
      // The gateway's forwarding header is used for abuse throttling only.
      await limited('ip:' + (req.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown'), 30);
      await limited(action + ':' + address, action === 'apply' ? 3 : 5);
      if (action === 'apply') {
        const name = text(input.name, 120), details = text(input.details, 3000);
        if (!name || input.consent !== true) throw new RequestError('Name and program consent are required');
        const result = await db.from('partner_applications').insert({ email: address, name, details });
        if (result.error && result.error.code !== '23505') check(result);
        return reply({ message: 'Thank you. If this email has no existing application, your request has been submitted for review.' });
      }
      const account = await rows(db.from('partner_accounts').select('id').eq('email', address).eq('status', 'active').maybeSingle());
      const adminUser = await rows(db.from('partner_admin_emails').select('email').eq('email', address).maybeSingle());
      if (input.portal === 'admin') {
        if (adminUser) await sendApproval(address, 'admin_login');
      } else if (account) await sendApproval(address, 'login');
      else if (adminUser && input.portal === undefined) await sendApproval(address, 'admin_login');
      return reply({ message: 'If this email has access, a sign-in link has been sent. Check your inbox.' });
    }
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
    const auth = await db.auth.getUser(token);
    if (auth.error || !auth.data.user) throw new RequestError('Please sign in again', 401);
    const user = auth.data.user;
    if (!user.email_confirmed_at) throw new RequestError('Verify your email before using the partner program', 403);
    await limited('user:' + user.id, 300);
    if (action === 'claim') {
      const code = text(input.code, 100).toUpperCase();
      if (code.startsWith('SS-FREE-')) {
        const ticket = await rpc('partner_claim_free', { p_user: user.id, p_code: code, p_store: text(input.store, 20) });
        return reply({ ...ticket, message: 'Your free-month place is reserved and your referral is saved. Redeem your personal store code below. Store eligibility rules apply.' });
      }
      await rpc('partner_claim', { p_user: user.id, p_code: code });
      return reply({ message: 'Referral saved. Your monthly purchase will be attributed to this partner. Store discounts are separate.' });
    }
    const isAdmin = !!await rows(db.from('partner_admins').select('user_id').eq('user_id', user.id).maybeSingle());
    if (action === 'access') return reply({ admin: isAdmin });
    if (action.startsWith('admin_')) {
      if (!isAdmin) throw new RequestError('Administrator access required', 403);
      if (action === 'admin_list') return reply({
        applications: await rows(db.from('partner_applications').select('*').order('created_at', { ascending: false }).limit(500)),
        partners: await rows(db.from('partner_accounts').select('id,email,status,referral_code').order('created_at', { ascending: false }).limit(500)),
      });
      if (action === 'admin_approve') {
        const partnerId = await rpc('partner_approve', { p_application: id(input.application_id) });
        const account = await rows(db.from('partner_accounts').select('email').eq('id', partnerId).single());
        await sendApproval(account.email);
        return reply({ message: 'Approved. Invitation sent.' });
      }
      if (action === 'admin_decline') {
        check(await db.from('partner_applications').update({ status: 'declined' }).eq('id', id(input.application_id)).eq('status', 'pending'));
        return reply({ message: 'Application declined.' });
      }
      if (action === 'admin_dashboard') {
        const account = await rows(db.from('partner_accounts').select('*').eq('id', id(input.partner_id)).single());
        return reply(await dashboard(account));
      }
      if (action === 'admin_status') {
        if (!['active', 'suspended'].includes(input.status)) throw new RequestError('Invalid status');
        check(await db.from('partner_accounts').update({ status: input.status }).eq('id', id(input.partner_id)));
        return reply({ message: 'Partner status updated.' });
      }
      if (action === 'admin_offer') {
        const store = text(input.store), kind = text(input.kind), code = text(input.code, 100);
        if (!['APP_STORE', 'PLAY_STORE'].includes(store) || !['free_month', 'half_price'].includes(kind) || !/^[A-Za-z0-9_-]{1,100}$/.test(code)) throw new RequestError('Invalid store offer');
        const url = new URL(text(input.redemption_url, 1000));
        const host = store === 'APP_STORE' ? 'apps.apple.com' : 'play.google.com';
        if (url.protocol !== 'https:' || url.hostname !== host) throw new RequestError('Use the official store redemption URL');
        const reference = text(input.store_reference, 500);
        if (reference.length < 4 || input.confirm_store_configuration !== true) throw new RequestError('Confirm the offer is configured in the store with the stated discount and eligibility limits');
        check(await db.from('partner_offers').upsert({ partner_id: id(input.partner_id), store, kind, code,
          redemption_url: url.href, store_reference: reference, active: input.active === true,
          max_redemptions: kind === 'free_month' ? 100 : null }, { onConflict: 'partner_id,store,kind' }));
        return reply({ message: 'Store offer saved.' });
      }
      if (action === 'admin_inventory') {
        const partnerId = id(input.partner_id), store = text(input.store, 20);
        if (!['APP_STORE', 'PLAY_STORE'].includes(store) || !Array.isArray(input.codes) || input.codes.length < 1 || input.codes.length > 500)
          throw new RequestError('Choose a store and provide 1–500 single-use codes');
        if (input.confirm_single_use !== true) throw new RequestError('Confirm these are single-use, one-month-free codes for eligible new monthly subscribers');
        const expiry = new Date(input.expires_at);
        if (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now() + 86400000) throw new RequestError('Codes must remain valid for at least one day');
        const codes: string[] = input.codes.map((v: unknown) => text(v, 100));
        if (new Set(codes).size !== codes.length || codes.some(c => !/^[A-Za-z0-9_-]{1,100}$/.test(c))) throw new RequestError('Invalid or duplicate inventory code');
        const inventory = codes.map(code => ({ code, partner_id: partnerId, store, expires_at: expiry.toISOString(),
          redemption_url: store === 'APP_STORE'
            ? 'https://apps.apple.com/redeem?' + new URLSearchParams({ ctx: 'offercodes', id: '6760333811', code })
            : 'https://play.google.com/redeem?code=' + encodeURIComponent(code) }));
        // Never overwrite a prior assignment or transfer a code to another partner.
        check(await db.from('partner_free_inventory').insert(inventory));
        return reply({ message: `${codes.length} private single-use codes imported.` });
      }
      if (action === 'admin_reconcile') {
        const net = Number(input.net_usd);
        if (input.net_usd === '' || !Number.isFinite(net) || net < 0) throw new RequestError('Enter verified USD net proceeds');
        await rpc('partner_reconcile', { p_transaction: text(input.transaction_id, 300), p_net: net,
          p_reference: text(input.reference, 500), p_admin: user.id });
        return reply({ message: 'Verified proceeds saved.' });
      }
      if (action === 'admin_payout') {
        if (!Array.isArray(input.transactions) || input.transactions.length > 100 || !input.transactions.length) throw new RequestError('Select eligible transactions');
        await rpc('partner_record_payout', { p_partner: id(input.partner_id),
          p_transactions: input.transactions.map((v: unknown) => text(v, 300)), p_amount: Number(input.amount_usd),
          p_reference: text(input.reference, 500), p_admin: user.id });
        return reply({ message: 'Completed payment recorded. No money was sent by this action.' });
      }
      throw new RequestError('Unknown administrator action');
    }
    // Email ownership is verified by Supabase before linking an approved account.
    const partner = await rows(db.from('partner_accounts').select('*').eq('email', user.email?.toLowerCase() || '').eq('status', 'active').maybeSingle());
    if (!partner || (partner.user_id && partner.user_id !== user.id)) throw new RequestError('An approved partner account is required', 403);
    if (!partner.user_id) {
      check(await db.from('partner_accounts').update({ user_id: user.id }).eq('id', partner.id).is('user_id', null));
      partner.user_id = user.id;
    }
    if (action === 'dashboard') return reply(await dashboard(partner));
    if (action === 'payout_details') {
      const country = text(input.country, 10).toUpperCase();
      if (!/^[A-Z]{2}$/.test(country)) throw new RequestError('Use a two-letter country code, for example US');
      check(await db.from('partner_payout_profiles').upsert({ partner_id: partner.id,
        paypal_email: email(input.paypal_email), country, updated_at: new Date().toISOString() }));
      return reply({ message: 'PayPal payout details saved.' });
    }
    throw new RequestError('Unknown action');
  } catch (error) {
    if (error instanceof RequestError) return reply({ error: error.message }, error.status);
    console.error('Partner request failed', error instanceof Error ? error.name : 'UnknownError');
    return reply({ error: 'Unable to complete the request. Please try again.' }, 500);
  }
});
