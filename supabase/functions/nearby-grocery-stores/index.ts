// Requires GEOAPIFY_API_KEY. Deploy separately after review; the app can still
// use manually added stores when this function is not available.
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const cache = new Map<string, { expires: number; stores: unknown[] }>();
const requests = new Map<string, { until: number; count: number }>();
const milesBetween = (lat: number, lon: number, otherLat: number, otherLon: number) => {
  const rad = (degrees: number) => degrees * Math.PI / 180;
  const a = Math.sin(rad(otherLat - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(otherLat)) * Math.sin(rad(otherLon - lon) / 2) ** 2;
  return 3958.7613 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const authorization = req.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return json({ error: 'Please sign in to search nearby grocery stores.' }, 401);
    const auth = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' }, signal: AbortSignal.timeout(8000),
    });
    if (!auth.ok) return json({ error: 'Please sign in again to search nearby grocery stores.' }, 401);
    const user = await auth.json();
    if (!user.id) return json({ error: 'Please sign in again.' }, 401);
    const { latitude, longitude, radiusMiles } = await req.json();
    if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90
      || typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180
      || radiusMiles !== 25) return json({ error: 'Choose a valid location for the 25 mile store search.' }, 400);
    const now = Date.now();
    for (const [key, value] of requests) if (value.until < now) requests.delete(key);
    const usage = requests.get(user.id);
    if (usage && usage.count >= 10) return json({ error: 'Please wait a minute before searching again.' }, 429);
    requests.set(user.id, { until: usage?.until ?? now + 60000, count: (usage?.count ?? 0) + 1 });
    const cacheKey = `${latitude.toFixed(3)}:${longitude.toFixed(3)}:${radiusMiles}`;
    const saved = cache.get(cacheKey);
    if (saved && saved.expires > now) return json({ stores: saved.stores });
    const apiKey = Deno.env.get('GEOAPIFY_API_KEY')?.trim();
    if (!apiKey) return json({ error: 'Nearby grocery search is not configured yet. You can add stores by name.' }, 503);
    const params = new URLSearchParams({ apiKey, categories: 'commercial.supermarket,commercial.marketplace',
      filter: `circle:${longitude},${latitude},${radiusMiles * 1609.344}`, bias: `proximity:${longitude},${latitude}`, limit: '100' });
    const upstream = await fetch(`https://api.geoapify.com/v2/places?${params}`, { signal: AbortSignal.timeout(12000) });
    if (!upstream.ok) return json({ error: 'Nearby grocery search is temporarily unavailable.' }, 503);
    const data = await upstream.json();
    if (!Array.isArray(data.features)) return json({ error: 'Nearby grocery search returned invalid data.' }, 502);
    const seen = new Set<string>();
    const stores = data.features.flatMap((feature: any) => {
      const p = feature.properties ?? {};
      const lat = p.lat ?? feature.geometry?.coordinates?.[1];
      const lon = p.lon ?? feature.geometry?.coordinates?.[0];
      if (typeof lat !== 'number' || typeof lon !== 'number' || !p.name?.trim()) return [];
      const distanceMiles = milesBetween(latitude, longitude, lat, lon);
      if (distanceMiles > radiusMiles) return [];
      const id = String(p.place_id ?? `${p.name}:${lat}:${lon}`);
      if (seen.has(id)) return [];
      seen.add(id);
      return [{ id, name: String(p.name).trim(), address: String(p.formatted ?? [p.address_line1, p.address_line2].filter(Boolean).join(', ')), latitude: lat, longitude: lon, distanceMiles }];
    }).sort((a: { distanceMiles: number }, b: { distanceMiles: number }) => a.distanceMiles - b.distanceMiles);
    for (const [key, value] of cache) if (value.expires <= now) cache.delete(key);
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    // Coordinates are cached only in memory for 15 minutes and are never persisted.
    cache.set(cacheKey, { expires: now + 15 * 60000, stores });
    return json({ stores });
  } catch {
    return json({ error: 'Could not load nearby grocery stores. Check your connection and try again.' }, 502);
  }
});
