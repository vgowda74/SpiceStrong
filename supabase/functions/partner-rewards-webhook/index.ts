import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('PARTNER_REWARDS_WEBHOOK_SECRET');
  if (!secret) return new Response('Webhook not configured', { status: 503 });
  const hash = async (v: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  const supplied = await hash(req.headers.get('authorization') || '');
  const expected = await hash(`Bearer ${secret}`);
  let difference = 0;
  for (let i = 0; i < supplied.length; i++) difference |= supplied[i] ^ expected[i];
  if (difference) return new Response('Unauthorized', { status: 401 });
  let event;
  try {
    const raw = await req.text();
    if (raw.length > 100000) return new Response('Too large', { status: 413 });
    event = JSON.parse(raw).event;
    if (!event || typeof event.id !== 'string' || typeof event.type !== 'string') throw new Error();
  } catch { return new Response('Invalid event', { status: 400 }); }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { error } = await db.rpc('partner_record_event', { e: event });
  if (error) return new Response('Event could not be recorded', { status: 500 });
  return Response.json({ ok: true });
});
