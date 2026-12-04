// Requires GEOAPIFY_API_KEY. Validates the signed-in user through Auth below,
// supporting both legacy and current Supabase signing keys with --no-verify-jwt.
import { RESTAURANT_PREFERENCES, compareRestaurantPreference } from '../../../src/data/restaurantPreferences.ts';
import { restaurantOpenWindow } from './openingHours.ts';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const cache = new Map<string, { expires: number; restaurants: unknown[] }>();
const detailsCache = new Map<string, { expires: number; properties: Record<string, any> }>();
const requests = new Map<string, { until: number; count: number }>();
const milesBetween = (lat: number, lon: number, otherLat: number, otherLon: number) => {
  const rad = (degrees: number) => degrees * Math.PI / 180;
  const a = Math.sin(rad(otherLat - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(otherLat)) * Math.sin(rad(otherLon - lon) / 2) ** 2;
  return 3958.7613 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
};
const safeUrl = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const authorization = req.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return json({ error: 'Please sign in to search nearby restaurants.' }, 401);
    const auth = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' }, signal: AbortSignal.timeout(8000),
    });
    if (!auth.ok) return json({ error: 'Please sign in again to search nearby restaurants.' }, 401);
    const user = await auth.json();
    if (!user.id) return json({ error: 'Please sign in again.' }, 401);
    const body = await req.json();
    const { latitude, longitude, radiusMiles } = body;
    if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90
      || typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180
      || ![10, 20, 30].includes(radiusMiles)) return json({ error: 'Choose a valid location and a 10, 20, or 30 mile radius.' }, 400);
    const now = Date.now();
    for (const [key, value] of requests) if (value.until < now) requests.delete(key);
    const usage = requests.get(user.id);
    if (usage && usage.count >= 10) return json({ error: 'Please wait a minute before searching again.' }, 429);
    requests.set(user.id, { until: usage?.until ?? now + 60000, count: (usage?.count ?? 0) + 1 });
    const key = `open-now-v1:${latitude}:${longitude}:${radiusMiles}`;
    const saved = cache.get(key);
    if (saved && saved.expires > now) return json({ restaurants: saved.restaurants, openNowFiltered: true });
    const apiKey = Deno.env.get('GEOAPIFY_API_KEY')?.trim();
    if (!apiKey) return json({ error: 'Nearby search is not configured yet. Please try again later.' }, 503);
    // A general nearest-20 list can fill up before reaching a nearby chain.
    // Query preferred brands/types too, so a nearby preference isn't lost to the general cap.
    // At most 20 places per query; start three per second to avoid a six-call burst.
    const lookup = async (name?: string) => {
      const params = new URLSearchParams({ apiKey, categories: 'catering.restaurant,catering.fast_food',
        filter: `circle:${longitude},${latitude},${radiusMiles * 1609.344}`, bias: `proximity:${longitude},${latitude}`, limit: '20',
        ...(name ? { name } : {}) });
      const upstream = await fetch(`https://api.geoapify.com/v2/places?${params}`, { signal: AbortSignal.timeout(12000) });
      if (!upstream.ok) throw new Error('Places lookup failed');
      const data = await upstream.json();
      if (!Array.isArray(data.features)) throw new Error('Invalid places response');
      return data.features;
    };
    const names: (string | undefined)[] = [undefined, ...RESTAURANT_PREFERENCES.map(preference => preference.searchName)];
    const searches = await Promise.allSettled(names.map(async (name, index) => {
      const delay = Math.floor(index / 3) * 1100;
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      return lookup(name);
    }));
    if (searches.every(result => result.status === 'rejected')) return json({ error: 'Nearby search is unavailable. Please try again shortly.' }, 503);
    const features = searches.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    const incomplete = searches.some(result => result.status === 'rejected');
    const seen = new Set<string>();
    const candidates = features.flatMap((feature: any) => {
      const p = feature.properties ?? {};
      const lat = p.lat ?? feature.geometry?.coordinates?.[1];
      const lon = p.lon ?? feature.geometry?.coordinates?.[0];
      if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      const distanceMiles = milesBetween(latitude, longitude, lat, lon);
      if (distanceMiles > radiusMiles || typeof p.name !== 'string' || !p.name.trim()) return [];
      const id = String(p.place_id ?? `${p.name}:${lat}:${lon}`);
      if (seen.has(id)) return [];
      seen.add(id);
      const raw = p.datasource?.raw ?? {};
      const cuisine = typeof raw.cuisine === 'string' ? raw.cuisine.replace(/_/g, ' ').split(';').slice(0, 2).join(' and ') : '';
      return [{ id, name: p.name.trim(), address: String(p.formatted ?? [p.address_line1, p.address_line2].filter(Boolean).join(', ')),
        description: cuisine ? `Serving ${cuisine} food.` : 'Explore the menu for dishes that fit your goals.',
        menuUrl: safeUrl(raw['website:menu']) || safeUrl(raw.menu) || safeUrl(p.website) || safeUrl(raw.website),
        latitude: lat, longitude: lon, distanceMiles, properties: p }];
    }).sort(compareRestaurantPreference);
    // Details supply branch-specific OSM hours and timezone. Bound paid-provider
    // requests to 20 per search, use existing facts when present, and never infer
    // one branch's hours from another branch or from the user's timezone.
    const checkedAt = Date.now();
    const restaurants: any[] = [];
    let detailLookups = 0;
    for (let offset = 0; offset < candidates.length; offset += 3) {
      const lookupsBeforeBatch = detailLookups;
      const batch = await Promise.all(candidates.slice(offset, offset + 3).map(async candidate => {
        let properties = candidate.properties;
        const known = detailsCache.get(candidate.id);
        if (known && known.expires > checkedAt) properties = known.properties;
        if (!(properties.opening_hours || properties.datasource?.raw?.opening_hours)
          || (!properties.timezone?.name && (properties.opening_hours ?? properties.datasource?.raw?.opening_hours) !== '24/7')) {
          if (detailLookups >= 20 || !properties.place_id) return null;
          detailLookups++;
          try {
            const params = new URLSearchParams({ id: properties.place_id, apiKey });
            const response = await fetch(`https://api.geoapify.com/v2/place-details?${params}`, { signal: AbortSignal.timeout(8000) });
            if (!response.ok) return null;
            const details = await response.json();
            const detail = details.features?.find((item: any) => item.properties?.feature_type === 'details')?.properties;
            if (!detail) return null;
            properties = { ...properties, ...detail };
            if (detailsCache.size >= 200) detailsCache.delete(detailsCache.keys().next().value!);
            detailsCache.set(candidate.id, { expires: checkedAt + 15 * 60000, properties });
          } catch { return null; }
        }
        const open = restaurantOpenWindow(properties, Date.now());
        if (!open) return null;
        const { properties: _properties, ...restaurant } = candidate;
        return { ...restaurant, isOpenNow: true, hoursCheckedAt: new Date().toISOString(),
          openUntilCheck: new Date(open.validUntil).toISOString() };
      }));
      restaurants.push(...batch.filter(Boolean));
      if (offset + 3 < candidates.length && detailLookups > lookupsBeforeBatch && detailLookups < 20)
        await new Promise(resolve => setTimeout(resolve, 1100));
    }
    for (const [key, value] of cache) if (value.expires <= now) cache.delete(key);
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    // Do not cache partial results; allow the next search to retry a failed chain lookup.
    const expires = Math.min(Date.now() + 59000, ...restaurants.map(item => Date.parse(item.openUntilCheck)));
    if (!incomplete) cache.set(key, { expires, restaurants });
    return json({ restaurants, cacheable: !incomplete, openNowFiltered: true });
  } catch {
    return json({ error: 'Could not load nearby restaurants. Check your connection and try again.' }, 502);
  }
});
