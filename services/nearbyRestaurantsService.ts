import { supabase } from './supabase';
import { compareRestaurantPreference } from '@/src/data/restaurantPreferences';

export type RestaurantRadius = 10 | 20 | 30;
export interface NearbyRestaurant {
  id: string;
  name: string;
  address: string;
  description: string;
  menuUrl: string;
  latitude: number;
  longitude: number;
  distanceMiles: number;
  isOpenNow: true;
  hoursCheckedAt: string;
  openUntilCheck: string;
}
const cache = new Map<string, { expires: number; restaurants: NearbyRestaurant[] }>();

export async function findNearbyRestaurants(latitude: number, longitude: number, radiusMiles: RestaurantRadius): Promise<NearbyRestaurant[]> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please sign in to find nearby restaurants.');
  const key = `open-restaurants-v1:${session.user.id}:${latitude}:${longitude}:${radiusMiles}`;
  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return saved.restaurants;
  const { data, error } = await supabase.functions.invoke('nearby-restaurants', { body: { latitude, longitude, radiusMiles } });
  if (error) {
    let message = 'Could not load nearby restaurants. Please try again.';
    try { const body = await error.context?.json(); if (typeof body?.error === 'string') message = body.error; } catch {}
    throw new Error(message);
  }
  if (!Array.isArray(data?.restaurants)) throw new Error(data?.error || 'Nearby search returned an invalid response.');
  if (data.openNowFiltered !== true) throw new Error('Open-now restaurant search is not available yet. Please try again after the service is updated.');
  const restaurants: NearbyRestaurant[] = data.restaurants.filter((item: NearbyRestaurant) =>
    item?.isOpenNow === true && Date.parse(item.openUntilCheck) > Date.now()
    && typeof item?.id === 'string' && typeof item.name === 'string' && typeof item.address === 'string'
    && typeof item.description === 'string' && typeof item.menuUrl === 'string'
    && Number.isFinite(item.distanceMiles) && item.distanceMiles >= 0 && item.distanceMiles <= radiusMiles
    && Number.isFinite(item.latitude) && Number.isFinite(item.longitude)).sort(compareRestaurantPreference);
  if (cache.size >= 20) cache.delete(cache.keys().next().value!);
  if (data.cacheable !== false) cache.set(key, { expires: Math.min(Date.now() + 59000,
    ...restaurants.map(item => Date.parse(item.openUntilCheck))), restaurants });
  return restaurants;
}
