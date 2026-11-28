import { BODY_SCAN_FRONT_PHOTO_PROMPT, BODY_SCAN_PROMPT_VERSION, buildBodyScanAnalysisPrompt } from '../_shared/bodyScanPrompts.ts';

// Pin the model so an alias update cannot silently change a tracking baseline.
const MODEL = 'gpt-5.4-2026-03-05';
const MAX_JPEG_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_JPEG_BYTES = 12 * 1024 * 1024;
const MAX_REQUEST_BYTES = 17 * 1024 * 1024;
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
type ViewSet = 'four-poses' | 'front-and-turn';
type ScanRequest = { task: 'front-photo-check' | 'estimate'; images: string[]; viewSet: ViewSet; guided: boolean; profile: Record<string, string | number> | null };

class InvalidRequest extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** Enforce the cap for streamed/chunked requests as well as Content-Length. */
async function readBody(request: Request): Promise<unknown> {
  const length = request.headers.get('Content-Length');
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_REQUEST_BYTES)) {
    throw new InvalidRequest(413, 'The scan photos are too large. Retake the scan.');
  }
  if (!request.body) throw new InvalidRequest(400, 'Prepare scan photos before analyzing.');
  const reader = request.body.getReader(); const decoder = new TextDecoder();
  const parts: string[] = []; let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new InvalidRequest(413, 'The scan photos are too large. Retake the scan.');
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
  } finally { reader.releaseLock(); }
  try { return JSON.parse(parts.join('')); }
  catch { throw new InvalidRequest(400, 'The scan request could not be read. Try again.'); }
}

function parseRequest(value: unknown): ScanRequest {
  if (!record(value) || !['front-photo-check', 'estimate'].includes(String(value.task))) {
    throw new InvalidRequest(400, 'Choose a supported scan operation.');
  }
  const front = value.task === 'front-photo-check';
  const allowed = front ? ['task', 'images'] : ['task', 'images', 'viewSet', 'guided', 'profile'];
  if (Object.keys(value).some(key => !allowed.includes(key))) throw new InvalidRequest(400, 'Unsupported scan options.');
  const viewSet = front ? 'four-poses' : value.viewSet;
  if (viewSet !== 'four-poses' && viewSet !== 'front-and-turn') throw new InvalidRequest(400, 'Choose a supported scan view set.');
  if (!front && typeof value.guided !== 'boolean') throw new InvalidRequest(400, 'Choose a supported capture mode.');
  const images = value.images;
  if (!Array.isArray(images) || (front ? images.length !== 1 : viewSet === 'four-poses'
    ? images.length !== 4 : images.length < 2 || images.length > 13)) {
    throw new InvalidRequest(400, 'Capture the required separate scan photos.');
  }
  let totalBytes = 0;
  const prepared = images.map(image => {
    if (typeof image !== 'string' || image.length > Math.ceil(MAX_JPEG_BYTES / 3) * 4) {
      throw new InvalidRequest(413, 'A scan photo is too large. Retake it.');
    }
    const data = image.trim();
    if (data.length < 16 || data.length % 4 !== 0 || !data.startsWith('/9j/') || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
      throw new InvalidRequest(400, 'Prepare valid JPEG scan photos.');
    }
    const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
    const bytes = data.length / 4 * 3 - padding;
    if (bytes > MAX_JPEG_BYTES || padding === 2 && (BASE64_ALPHABET.indexOf(data[data.length - 3]) & 15) !== 0
      || padding === 1 && (BASE64_ALPHABET.indexOf(data[data.length - 2]) & 3) !== 0) {
      throw new InvalidRequest(400, 'Prepare valid JPEG scan photos.');
    }
    totalBytes += bytes;
    return data;
  });
  if (totalBytes > MAX_TOTAL_JPEG_BYTES) throw new InvalidRequest(413, 'The scan photos are too large. Retake the scan.');
  if (!front && viewSet === 'four-poses' && new Set(prepared).size !== 4) {
    throw new InvalidRequest(400, 'Use four separate photos, one for each view.');
  }
  let profile: ScanRequest['profile'] = null;
  if (!front && value.profile !== null && value.profile !== undefined) {
    if (!record(value.profile) || Object.keys(value.profile).some(key => !['gender', 'age', 'weightKg', 'heightCm'].includes(key))) {
      throw new InvalidRequest(400, 'The scan profile could not be read.');
    }
    profile = {};
    for (const key of ['age', 'weightKg', 'heightCm']) {
      const field = value.profile[key];
      if (field !== undefined) {
        if (typeof field !== 'number' || !Number.isFinite(field) || field <= 0) throw new InvalidRequest(400, 'Check your scan profile details.');
        profile[key] = field;
      }
    }
    if (value.profile.gender !== undefined) {
      if (typeof value.profile.gender !== 'string' || value.profile.gender.trim().length > 40) throw new InvalidRequest(400, 'Check your scan profile details.');
      if (value.profile.gender.trim()) profile.gender = value.profile.gender.trim();
    }
  }
  return { task: front ? 'front-photo-check' : 'estimate', images: prepared, viewSet, guided: value.guided === true, profile };
}

function outputFormat(scan: ScanRequest) {
  if (scan.task === 'front-photo-check') return { type: 'json_schema', name: 'front_photo_quality', strict: true, schema: {
    type: 'object', properties: { issue: { type: 'string', enum: ['none', 'clothing', 'framing', 'posture', 'visibility', 'uncertain'] } },
    required: ['issue'], additionalProperties: false,
  } };
  const keys = scan.viewSet === 'four-poses' ? ['front', 'side', 'back', 'otherSide'] : ['front', 'side'];
  const views = (definition: unknown) => ({ type: 'object', properties: Object.fromEntries(keys.map(key => [key, definition])), required: keys, additionalProperties: false });
  const properties = {
    imageUsable: { type: 'boolean' }, viewCoverage: views({ type: 'boolean' }),
    outlineVisibility: views({ type: 'string', enum: ['clear', 'obscured', 'uncertain'] }),
    unusableReason: { type: 'string' }, bodyFatPercent: { type: ['number', 'null'] },
    bodyFatLow: { type: ['number', 'null'] }, bodyFatHigh: { type: ['number', 'null'] },
    bodyType: { type: ['string', 'null'], enum: ['ectomorph', 'mesomorph', 'endomorph', 'ecto-mesomorph', 'endo-mesomorph', null] },
    muscleMass: { type: ['string', 'null'], enum: ['low', 'moderate', 'high', null] },
    confidence: { type: ['string', 'null'], enum: ['low', 'medium', 'high', null] },
    assessment: { type: ['string', 'null'] }, nutritionFocus: { type: ['string', 'null'] },
  };
  return { type: 'json_schema', name: 'body_scan_visual_estimate', strict: true,
    schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } };
}

function requestContext(scan: ScanRequest): string {
  if (scan.task === 'front-photo-check') return 'Check only this candidate front photo. Return the single issue enum as JSON.';
  const keys = scan.viewSet === 'four-poses' ? ['front', 'side', 'back', 'otherSide'] : ['front', 'side'];
  return JSON.stringify({
    capture: scan.viewSet === 'four-poses'
      ? 'Four candidate still photos assigned front, first profile side, back, opposing profile side. Verify each actual orientation; assignments do not prove capture angles.'
      : scan.guided ? 'Front photo and selected still frames from a user-guided turn; exact angles and a complete turn are not verified.' : 'User-supplied front and side photos; verify their actual orientations.',
    profile: scan.profile,
    task: `Verify every required view and clear torso, waist and hip outline first. Return complete JSON with viewCoverage and outlineVisibility keys ${keys.join(', ')}.`,
  });
}

/** Fixed-purpose, authenticated photo analysis; never a client-controlled relay. */
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json({ error: 'Sign in to use body scans.' }, 401);
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Send a JSON scan request.' }, 415);
  try {
    const baseUrl = Deno.env.get('SUPABASE_URL'); const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!baseUrl || !anonKey) return json({ error: 'Body-scan analysis is temporarily unavailable.' }, 503);
    const userResponse = await fetch(`${baseUrl}/auth/v1/user`, {
      headers: { Authorization: auth, apikey: anonKey }, signal: AbortSignal.timeout(4000),
    });
    if (!userResponse.ok) return json({ error: 'Sign in to use body scans.' }, 401);
    const user = await userResponse.json();
    if (!record(user) || typeof user.id !== 'string' || !user.id) return json({ error: 'Sign in to use body scans.' }, 401);
    const key = Deno.env.get('OPENAI_API_KEY');
    if (!key) return json({ error: 'Body-scan analysis is temporarily unavailable.' }, 503);
    const scan = parseRequest(await readBody(request));
    const front = scan.task === 'front-photo-check';
    const deadline = Date.now() + (front ? 18000 : 50000);
    const budgets = front ? [256, 512] : [1600, 3200];
    for (const maxTokens of budgets) {
      const remaining = deadline - Date.now();
      if (remaining <= 0 || request.signal.aborted) break;
      const upstream = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(Math.min(remaining, front ? 18000 : 35000)),
        body: JSON.stringify({
          model: MODEL, store: false, reasoning: { effort: 'none' }, max_output_tokens: maxTokens,
          instructions: front ? BODY_SCAN_FRONT_PHOTO_PROMPT : buildBodyScanAnalysisPrompt(scan.viewSet),
          input: [{ role: 'user', content: [
            ...scan.images.map(data => ({ type: 'input_image', image_url: `data:image/jpeg;base64,${data}`, detail: 'high' })),
            { type: 'input_text', text: requestContext(scan) },
          ] }], text: { format: outputFormat(scan) },
        }),
      });
      // Never return provider errors, credentials or uploaded photos to logs or clients.
      if (!upstream.ok) return json({ error: 'The image service could not analyze this scan. Please try again.' }, 502);
      const response: unknown = await upstream.json();
      if (!record(response) || response.model !== MODEL || !Array.isArray(response.output) || response.error) {
        return json({ error: 'The image service returned an incomplete scan result. Please try again.' }, 502);
      }
      const messages = response.output.filter(item => record(item) && item.type === 'message');
      const blocks: unknown[] = messages.flatMap(item => record(item) && Array.isArray(item.content) ? item.content : []);
      const refused = blocks.some(block => record(block) && block.type === 'refusal');
      const details = record(response.incomplete_details) ? response.incomplete_details : null;
      if (!refused && response.status === 'incomplete' && details?.reason === 'max_output_tokens' && maxTokens === budgets[0]) continue;
      const complete = response.status === 'completed' && !response.incomplete_details
        && messages.length > 0 && messages.every(item => record(item) && item.status === 'completed');
      const text = complete && !refused ? blocks.filter(block => record(block) && block.type === 'output_text' && typeof block.text === 'string')
        .map(block => (block as { text: string }).text).join('').trim() : '';
      return json({ text, status: complete && !!text ? 'completed' : 'incomplete', refused,
        model: MODEL, promptVersion: BODY_SCAN_PROMPT_VERSION });
    }
    return json({ error: 'The image service took too long. Please try again.' }, 504);
  } catch (failure) {
    if (failure instanceof InvalidRequest) return json({ error: failure.message }, failure.status);
    return json({ error: 'Could not complete body-scan analysis. Please try again.' }, 502);
  }
});
