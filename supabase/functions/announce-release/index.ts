import { createClient } from 'npm:@supabase/supabase-js@2';

// Invoke from trusted release tooling after the version is publicly available.
// Each invocation handles up to 100 registrations; repeat until remaining is 0.
Deno.serve(async request => {
  const secret = Deno.env.get('RELEASE_PUSH_SECRET');
  if (!secret || request.headers.get('x-release-secret') !== secret) return new Response('Unauthorized', { status: 401 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  try {
    const { version } = await request.json();
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return new Response('Invalid version', { status: 400 });
    const storeResponse = await fetch('https://itunes.apple.com/lookup?id=6760333811&country=us');
    if (!storeResponse.ok) throw new Error('Store unavailable');
    const store = await storeResponse.json();
    if (!store.results?.some((app: { trackId: number; bundleId: string; version: string }) => app.trackId === 6760333811 && app.bundleId === 'com.spicestrong.app' && app.version === version)) return new Response('Version is not publicly available', { status: 409 });
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: tokens, error } = await db.from('release_push_tokens').select('token').order('token');
    if (error) throw error;
    const { data: deliveries, error: deliveryError } = await db.from('release_push_deliveries').select('token').eq('version', version);
    if (deliveryError) throw deliveryError;
    const claimed = new Set(deliveries?.map(item => item.token));
    const pending = (tokens ?? []).filter(item => !claimed.has(item.token));
    let accepted = 0;
    for (const { token } of pending.slice(0, 100)) {
      // Claim before sending: concurrent/repeated release invocations cannot duplicate alerts.
      const { error: claimError } = await db.from('release_push_deliveries').insert({ version, token });
      if (claimError?.code === '23505') continue;
      if (claimError) throw claimError;
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...(Deno.env.get('EXPO_ACCESS_TOKEN') ? { Authorization: `Bearer ${Deno.env.get('EXPO_ACCESS_TOKEN')}` } : {}) },
          body: JSON.stringify({ to: token, title: 'SpiceStrong update available', body: `Version ${version} is ready. Tap to view the update.`, sound: 'default', data: { source: 'release_update', version } }),
        });
        if (!response.ok) throw new Error('Push request failed');
        const result = await response.json();
        const ticket = result.data;
        await db.from('release_push_deliveries').update({ status: ticket?.status === 'ok' ? 'accepted' : 'failed', ticket_id: ticket?.id ?? null }).eq('version', version).eq('token', token);
        if (ticket?.status === 'ok') accepted++;
        if (ticket?.details?.error === 'DeviceNotRegistered') await db.from('release_push_tokens').delete().eq('token', token);
      } catch {
        // An ambiguous send is kept for operator review, avoiding duplicate announcements.
        await db.from('release_push_deliveries').update({ status: 'unknown' }).eq('version', version).eq('token', token);
      }
    }
    return Response.json({ accepted, remaining: Math.max(0, pending.length - 100) });
  } catch { return new Response('Release announcement could not complete', { status: 500 }); }
});
