import { supabase } from './supabase';

export interface CachedMenuItem {
  name: string;
  description: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export interface CachedRestaurantMenu {
  chainName: string;
  items: CachedMenuItem[];
  sourceUrls: string[];
  verifiedAt: string;
}

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const BRANDS = [
  { key: 'chipotle', name: 'Chipotle', pattern: /\bchipotle\b/i, domains: ['chipotle.com'] },
  { key: 'panda-express', name: 'Panda Express', pattern: /\bpanda\s*express\b/i, domains: ['pandaexpress.com'] },
  { key: 'subway', name: 'Subway', pattern: /\bsubway\b/i, domains: ['subway.com'] },
  { key: 'mcdonalds', name: "McDonald's", pattern: /\b(mc ?donald'?s|mcdonalds)\b/i, domains: ['mcdonalds.com'] },
  { key: 'taco-bell', name: 'Taco Bell', pattern: /\btaco\s*bell\b/i, domains: ['tacobell.com'] },
  { key: 'chick-fil-a', name: 'Chick-fil-A', pattern: /\bchick\s*-?\s*fil\s*-?\s*a\b/i, domains: ['chick-fil-a.com'] },
  { key: 'wendys', name: "Wendy's", pattern: /\bwendy'?s\b/i, domains: ['wendys.com'] },
  { key: 'panera', name: 'Panera Bread', pattern: /\bpanera\b/i, domains: ['panerabread.com'] },
  { key: 'qdoba', name: 'Qdoba', pattern: /\bqdoba\b/i, domains: ['qdoba.com'] },
  { key: 'starbucks', name: 'Starbucks', pattern: /\bstarbucks\b/i, domains: ['starbucks.com'] },
] as const;

function brandFor(name: string) {
  return BRANDS.find(brand => brand.pattern.test(name)) ?? null;
}

function marketCodeFor(locationContext: string): string {
  const match = locationContext.match(/\bcountry\s+code\s*:\s*([a-z]{2})\b/i);
  return match?.[1]?.toLowerCase() ?? 'global';
}

function chainCacheKey(brand: NonNullable<ReturnType<typeof brandFor>>, locationContext: string) {
  return `${marketCodeFor(locationContext)}:${brand.key}`;
}

export function isRestaurantMenuCacheCandidate(restaurantName: string, menuDetails: string): boolean {
  return !menuDetails.trim() && brandFor(restaurantName) !== null;
}

function cleanMenuItems(value: unknown): CachedMenuItem[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 40).flatMap((item: any) => {
    if (!item || typeof item.name !== 'string' || !item.name.trim()) return [];
    const numeric = (candidate: unknown) => {
      if (candidate === null || candidate === undefined || candidate === '') return null;
      const parsed = Number(candidate);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    };
    return [{
      name: item.name.trim().slice(0, 160),
      description: typeof item.description === 'string' ? item.description.trim().slice(0, 700) : '',
      calories: numeric(item.calories),
      proteinG: numeric(item.proteinG),
      carbsG: numeric(item.carbsG),
      fatG: numeric(item.fatG),
    }];
  });
}

function officialSourcesForBrand(sourceUrls: string[], brand: NonNullable<ReturnType<typeof brandFor>>) {
  return [...new Set(sourceUrls.filter(value => {
    try {
      const hostname = new URL(value).hostname.toLowerCase();
      return brand.domains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`));
    } catch {
      return false;
    }
  }))].slice(0, 10);
}

/** Read shared, verified chain menu facts. Direct or branch-specific menu details bypass this cache. */
export async function getRestaurantMenuCache(restaurantName: string, menuDetails: string, locationContext: string): Promise<CachedRestaurantMenu | null> {
  if (menuDetails.trim()) return null;
  const brand = brandFor(restaurantName);
  if (!brand) return null;

  try {
    const { data, error } = await supabase.from('restaurant_menu_cache')
      .select('chain_name,menu_items,source_urls,verified_at,expires_at,market_code')
      .eq('chain_key', chainCacheKey(brand, locationContext)).maybeSingle();
    const expiresAt = data ? Date.parse(data.expires_at) : Number.NaN;
    if (error || !data || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
    const items = cleanMenuItems(data.menu_items);
    const sourceUrls = Array.isArray(data.source_urls)
      ? data.source_urls.filter((value: unknown): value is string => typeof value === 'string' && /^https?:\/\//i.test(value)).slice(0, 10)
      : [];
    const officialSources = officialSourcesForBrand(sourceUrls, brand);
    if (items.length < 5 || !officialSources.length) return null;
    return { chainName: String(data.chain_name || brand.name), items, sourceUrls: officialSources, verifiedAt: String(data.verified_at || '') };
  } catch {
    // The cache is an optimization; an unavailable table should preserve the live search path.
    return null;
  }
}

/** Save only a reasonably complete catalog backed by the chain's official menu site. */
export async function saveRestaurantMenuCache(
  restaurantName: string,
  menuDetails: string,
  locationContext: string,
  menuItems: unknown,
  sourceUrls: string[],
): Promise<void> {
  if (menuDetails.trim()) return;
  const brand = brandFor(restaurantName);
  if (!brand) return;
  const items = cleanMenuItems(menuItems);
  const officialSources = officialSourcesForBrand(sourceUrls, brand);
  if (items.length < 5 || officialSources.length === 0) return;

  const verifiedAt = new Date().toISOString();
  try {
    const { error } = await supabase.from('restaurant_menu_cache').upsert({
      chain_key: chainCacheKey(brand, locationContext),
      chain_name: brand.name,
      market_code: marketCodeFor(locationContext),
      menu_items: items,
      source_urls: officialSources,
      verified_at: verifiedAt,
      expires_at: new Date(Date.now() + CACHE_TTL_MS).toISOString(),
      updated_at: verifiedAt,
    }, { onConflict: 'chain_key' });
    if (error) console.warn('[SpiceStrong] Failed to save restaurant menu cache:', error.message);
  } catch (error) {
    console.warn('[SpiceStrong] Failed to save restaurant menu cache:', error);
  }
}
