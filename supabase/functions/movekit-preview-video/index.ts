import { MOVEKIT_PREVIEW_SLUGS } from '../_shared/moveKitPreviewManifest.ts';

const BUCKET = 'movekit-videos';
const EXPIRES_IN = 300;
const MAX_REQUEST_BYTES = 512;
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** A short body cap also applies to chunked requests without Content-Length. */
async function readSlug(request: Request): Promise<string> {
  const length = request.headers.get('Content-Length');
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_REQUEST_BYTES)) {
    throw new RequestError(413, 'The exercise request is too large.');
  }
  if (!request.body) throw new RequestError(400, 'Choose an exercise demonstration.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let bytes = 0; let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}); }, 3000);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (timedOut) throw new RequestError(408, 'The exercise request took too long. Please retry.');
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new RequestError(413, 'The exercise request is too large.');
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
  } finally { clearTimeout(timeout); reader.releaseLock(); }
  let body: unknown;
  try { body = JSON.parse(chunks.join('')); }
  catch { throw new RequestError(400, 'Choose a valid exercise demonstration.'); }
  if (!record(body) || Object.keys(body).length !== 1 || typeof body.slug !== 'string'
    || body.slug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug)
    || !MOVEKIT_PREVIEW_SLUGS.has(body.slug)) {
    throw new RequestError(400, 'This exercise demonstration is unavailable.');
  }
  return body.slug;
}

/** The configured header must be overwritten by the deployment's trusted gateway. */
function clientIp(request: Request, header: string | undefined): string | null {
  if (!header || !['x-real-ip', 'cf-connecting-ip', 'x-spicestrong-client-ip'].includes(header)) return null;
  const value = request.headers.get(header)?.trim().toLowerCase();
  // Forwarding chains, ports, zone IDs, whitespace and arbitrary identifiers are rejected.
  if (!value || value.length > 45 || /[,\s%\[\]]/.test(value)) return null;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) {
    const parts = value.split('.');
    return parts.every(part => Number(part) <= 255 && String(Number(part)) === part) ? value : null;
  }
  if (!/^[0-9a-f:]+$/.test(value) || !value.includes(':')) return null;
  try {
    const normalized = new URL(`http://[${value}]/`).hostname;
    return normalized.startsWith('[') && normalized.endsWith(']') ? normalized.slice(1, -1) : null;
  } catch { return null; }
}

async function clientHash(ip: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`movekit-preview:${ip}`)));
  return Array.from(signed, byte => byte.toString(16).padStart(2, '0')).join('');
}

/** No caller-supplied storage paths, URL destinations, lifetime, or account data. */
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Send a JSON exercise request.' }, 415);
  try {
    // A new deployment stays closed to guests until gateway and playback checks pass.
    if (Deno.env.get('MOVEKIT_PREVIEW_ENABLED') !== 'true') {
      const probeSecret = Deno.env.get('MOVEKIT_PREVIEW_PROBE_SECRET');
      if (!probeSecret || probeSecret.length < 32 || request.headers.get('x-spicestrong-preview-probe') !== probeSecret) {
        return json({ error: 'Exercise previews are temporarily unavailable. Please try again later.' }, 503);
      }
    }
    const slug = await readSlug(request);
    const base = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const rateSecret = Deno.env.get('MOVEKIT_PREVIEW_RATE_SECRET');
    const ip = clientIp(request, Deno.env.get('MOVEKIT_PREVIEW_TRUSTED_IP_HEADER')?.trim().toLowerCase());
    if (!base || !serviceKey || !rateSecret || rateSecret.length < 32 || !ip) {
      return json({ error: 'Exercise previews are temporarily unavailable. Please try again later.' }, 503);
    }
    const origin = new URL(base);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
      return json({ error: 'Exercise previews are temporarily unavailable. Please try again later.' }, 503);
    }
    const serviceHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
    const limit = await fetch(`${origin.origin}/rest/v1/rpc/consume_movekit_preview_budget`, {
      method: 'POST', headers: serviceHeaders, signal: AbortSignal.timeout(4000),
      body: JSON.stringify({ p_client_hash: await clientHash(ip, rateSecret) }),
    });
    if (!limit.ok) return json({ error: 'Exercise previews are temporarily unavailable. Please try again later.' }, 503);
    const allowed: unknown = await limit.json();
    if (allowed !== true) return allowed === false
      ? json({ error: 'Too many demonstration requests. Please try again later.' }, 429, { 'Retry-After': '3600' })
      : json({ error: 'Exercise previews are temporarily unavailable. Please try again later.' }, 503);
    if (request.signal.aborted) return json({ error: 'The exercise request was cancelled.' }, 408);
    const filename = `${slug}.mp4`;
    const signing = await fetch(`${origin.origin}/storage/v1/object/sign/${BUCKET}/${filename}`, {
      method: 'POST', headers: serviceHeaders, signal: AbortSignal.timeout(4000),
      body: JSON.stringify({ expiresIn: EXPIRES_IN }),
    });
    if (!signing.ok) return json({ error: 'This exercise demonstration is unavailable. Please try again later.' }, 503);
    const signed: unknown = await signing.json();
    if (!record(signed) || typeof signed.signedURL !== 'string') return json({ error: 'This exercise demonstration is unavailable.' }, 503);
    const url = new URL(`${origin.origin}/storage/v1${signed.signedURL}`);
    if (url.origin !== origin.origin || url.pathname !== `/storage/v1/object/sign/${BUCKET}/${filename}`
      || url.username || url.password || url.hash || url.searchParams.getAll('token').length !== 1 || !url.searchParams.get('token')
      || [...url.searchParams.keys()].some(key => key !== 'token')) {
      return json({ error: 'This exercise demonstration is unavailable.' }, 503);
    }
    return json({ url: url.href, expiresIn: EXPIRES_IN });
  } catch (error) {
    return error instanceof RequestError ? json({ error: error.message }, error.status)
      : json({ error: 'The demonstration could not be loaded. Please try again later.' }, 503);
  }
});
