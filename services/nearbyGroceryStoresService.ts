import { supabase } from './supabase';

export interface NearbyGroceryStore {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceMiles: number;
  source?: 'nearby' | 'manual';
}

const cache = new Map<string, { expires: number; stores: NearbyGroceryStore[] }>();

export async function findNearbyGroceryStores(latitude: number, longitude: number, radiusMiles = 25): Promise<NearbyGroceryStore[]> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please sign in to search nearby grocery stores.');
  const key = `${session.user.id}:${latitude.toFixed(3)}:${longitude.toFixed(3)}:${radiusMiles}`;
  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return saved.stores;
  const { data, error } = await supabase.functions.invoke('nearby-grocery-stores', { body: { latitude, longitude, radiusMiles } });
  if (error) {
    let message = 'Nearby store search is not available yet. Add a store by name instead.';
    try { const body = await error.context?.json(); if (typeof body?.error === 'string') message = body.error; } catch { /* Keep a safe fallback. */ }
    throw new Error(message);
  }
  if (!Array.isArray(data?.stores)) throw new Error(data?.error || 'Nearby store search returned an invalid response.');
  const stores: NearbyGroceryStore[] = data.stores.filter((store: NearbyGroceryStore) =>
    typeof store?.id === 'string' && typeof store.name === 'string' && typeof store.address === 'string'
    && Number.isFinite(store.latitude) && Number.isFinite(store.longitude)
    && Number.isFinite(store.distanceMiles) && store.distanceMiles >= 0 && store.distanceMiles <= radiusMiles)
    .map((store: NearbyGroceryStore) => ({ ...store, source: 'nearby' }));
  if (cache.size >= 20) cache.delete(cache.keys().next().value!);
  cache.set(key, { expires: Date.now() + 15 * 60_000, stores });
  return stores;
}
