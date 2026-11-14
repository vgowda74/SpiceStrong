import { generateFoodItemImage } from './imageGenerationService';

export type RestaurantDishImage = {
  uri: string;
  kind: 'official_photo' | 'illustration';
  sourceUrl?: string;
};

const MAX_PAGE_BYTES = 600000;
const PAGE_TIMEOUT_MS = 4000;
const CACHE_LIMIT = 80;
const MISS_TTL_MS = 60000;
type Entry<T> = { value: T | null; until: number };
type Page = { html: string; url: string };
const pageCache = new Map<string, Entry<Page>>();
const pagePending = new Map<string, Promise<Page | null>>();
const imageCache = new Map<string, Entry<RestaurantDishImage>>();
const imagePending = new Map<string, Promise<RestaurantDishImage | null>>();
const fallbackCache = new Map<string, Entry<RestaurantDishImage>>();
const fallbackPending = new Map<string, Promise<RestaurantDishImage | null>>();

// Only the chain named in this search contributes trusted domains. A photo from
// a different restaurant is never made official by being hosted on this list.
const CHAINS: { name: RegExp; domains: string[] }[] = [
  { name: /\bchipotle\b/i, domains: ['chipotle.com'] },
  { name: /\bpanda\s*express\b/i, domains: ['pandaexpress.com'] },
  { name: /\bsubway\b/i, domains: ['subway.com'] },
  { name: /\bmod\s*pizza\b/i, domains: ['modpizza.com'] },
  { name: /\bchick[\s-]*fil[\s-]*a\b/i, domains: ['chick-fil-a.com'] },
  { name: /\bqdoba\b/i, domains: ['qdoba.com'] },
  { name: /\bcava\b/i, domains: ['cava.com'] },
  { name: /\bel\s+pollo\s+loco\b/i, domains: ['elpolloloco.com'] },
  { name: /\bpanera\b/i, domains: ['panerabread.com'] },
  { name: /\bsweetgreen\b/i, domains: ['sweetgreen.com'] },
  { name: /\bjersey\s+mike/i, domains: ['jerseymikes.com'] },
  { name: /\bteriyaki\s+madness\b/i, domains: ['teriyakimadness.com'] },
];
const NON_OFFICIAL = [
  'google.com', 'googleusercontent.com', 'gstatic.com', 'goo.gl', 'yelp.com',
  'tripadvisor.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'youtube.com',
  'doordash.com', 'ubereats.com', 'grubhub.com', 'seamless.com', 'postmates.com',
  'allmenus.com', 'restaurantguru.com', 'sirved.com', 'menuwithprice.com',
  'order.online', 'toasttab.com', 'opentable.com', 'bing.com', 'pinterest.com',
];

function hostname(host: string): string { return host.toLowerCase().replace(/^www\./, ''); }
function onHost(host: string, domain: string): boolean {
  const value = hostname(host);
  return value === domain || value.endsWith('.' + domain);
}

function httpsUrl(raw: string, base?: string): URL | null {
  try {
    if (!raw || raw.length > 2048) return null;
    const url = base ? new URL(raw, base) : new URL(raw);
    const host = hostname(url.hostname);
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
    if (!host.includes('.') || /^[\d.]+$/.test(host) || /[:\[\]]/.test(host)
      || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(host)) return null;
    url.hash = '';
    return url;
  } catch { return null; }
}

function decodeHtml(value: string): string {
  return value.replace(/&(?:amp|quot|apos|lt|gt|nbsp);|&#(?:x[\da-f]+|\d+);/gi, entity => {
    const named: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };
    if (entity[1] !== '#') return named[entity.toLowerCase()] ?? entity;
    const hex = entity[2]?.toLowerCase() === 'x';
    const point = Number.parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
  });
}

function normalized(value: string): string {
  return decodeHtml(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}

function exactDish(actual: string, requested: string): boolean {
  const clean = actual.replace(/^(?:photo|image|picture|photograph)\s+(?:of\s+)?/i, '');
  return !!normalized(requested) && normalized(clean) === normalized(requested);
}

function modifiedDish(name: string, description: string): boolean {
  // A restaurant's stock photograph does not establish the appearance of a
  // requested substitution, removed ingredient or changed serving arrangement.
  return /\b(?:customized|customised|custom|modified|substitute|substituted|substitution|without|omit|omitted|remove|removed|swap|swapped|bun[\s-]?less|bread[\s-]?less)\b|\blettuce[\s-]wrap(?:ped)?\b|\bon the side\b|\b(?:choose|opt for)\b|\b(?:no|extra|hold|added|light|less|double|triple)\s+\S+/i.test(`${name} ${description}`);
}

function portions(value: string): Set<string> {
  const numbers: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12' };
  const text = value.toLowerCase().replace(/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, word => numbers[word])
    .replace(/\bfoot[\s-]?long\b/g, '12 inch');
  const found = new Set<string>();
  for (const match of text.matchAll(/\b(\d+)\s*[-–]?\s*(?:inch(?:es)?\b|in\b|["″])/g)) found.add(`length:${Number(match[1])}`);
  for (const match of text.matchAll(/\b(\d+)\s*[-–]?\s*(?:pieces?|pcs?|counts?|ct|nuggets?|wings?|tacos?|sandwiches|sandwich|burgers?|patties|patty|scoops?)\b/g)) found.add(`count:${Number(match[1])}`);
  return found;
}

function unsupportedPortion(name: string, description: string): boolean {
  const named = portions(name);
  // Matching a generic title cannot prove the depicted size/count. Only use the
  // official photo when that qualifier is part of the exact matched menu name.
  return [...portions(description)].some(portion => !named.has(portion));
}

function attribute(tag: string, name: string): string {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return decodeHtml(match?.[1] ?? match?.[2] ?? match?.[3] ?? '');
}

function photoUrl(raw: string, page: string): string | null {
  if (!raw.trim() || /^[#?]/.test(raw.trim())) return null;
  const url = httpsUrl(decodeHtml(raw), page);
  if (!url) return null;
  const source = new URL(page);
  if (url.origin === source.origin && url.pathname === source.pathname) return null;
  const extension = url.pathname.match(/\.([a-z\d]+)$/i)?.[1]?.toLowerCase();
  if (extension && !['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif'].includes(extension)) return null;
  if (/(?:^|[\/_-])(?:logo|favicon|sprite|placeholder|icon)(?:[\/_.-]|$)/i.test(url.pathname)) return null;
  return url.toString();
}

function cached<T>(key: string, cache: Map<string, Entry<T>>, pending: Map<string, Promise<T | null>>,
  load: () => Promise<T | null>, ttl: number): Promise<T | null> {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return Promise.resolve(hit.value);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const job = (async () => {
    let value: T | null = null;
    try { value = await load(); } catch { /* Missing photo is handled by the fallback. */ }
    if (cache.size >= CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, { value, until: Date.now() + (value ? ttl : MISS_TTL_MS) });
    return value;
  })();
  pending.set(key, job);
  const release = () => { if (pending.get(key) === job) pending.delete(key); };
  void job.then(release, release);
  return job;
}

async function fetchPage(raw: string): Promise<Page | null> {
  return cached(raw, pageCache, pagePending, async () => {
    const first = httpsUrl(raw);
    if (!first) return null;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
    try {
      let current = first;
      for (let redirects = 0; redirects < 3; redirects++) {
        const response = await fetch(current.toString(), { signal: controller.signal, redirect: 'manual', headers: { Accept: 'text/html,application/xhtml+xml' } });
        // Some native fetch implementations follow redirects despite 'manual'.
        const final = httpsUrl(response.url || current.toString());
        if (!final || !onHost(final.hostname, hostname(first.hostname))) return null;
        if (response.status >= 300 && response.status < 400) {
          const next = httpsUrl(response.headers.get('location') || '', current.toString());
          if (!next || !onHost(next.hostname, hostname(first.hostname))) return null;
          current = next;
          continue;
        }
        if (!response.ok || !/text\/html|application\/xhtml\+xml/i.test(response.headers.get('content-type') || '')) return null;
        const length = Number(response.headers.get('content-length') || 0);
        if (length > MAX_PAGE_BYTES) return null;
        const html = await response.text();
        if (html.length > MAX_PAGE_BYTES) return null;
        let bytes = 0;
        for (const character of html) {
          const point = character.codePointAt(0) ?? 0;
          bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
          if (bytes > MAX_PAGE_BYTES) return null;
        }
        return { html, url: final.toString() };
      }
      return null;
    } finally { clearTimeout(timeout); }
  }, 10 * 60000);
}

function matchingPhoto(page: Page, itemName: string): string | null {
  let visited = 0;
  const imageFrom = (value: unknown): string | null => {
    if (typeof value === 'string') return photoUrl(value, page.url);
    if (Array.isArray(value)) {
      for (const child of value.slice(0, 8)) { const uri = imageFrom(child); if (uri) return uri; }
    } else if (value && typeof value === 'object') {
      const image = value as Record<string, unknown>;
      if (typeof image.width === 'number' && image.width < 100) return null;
      if (typeof image.height === 'number' && image.height < 100) return null;
      for (const candidate of [image.contentUrl, image.url, image['@id']]) {
        if (typeof candidate === 'string') { const uri = photoUrl(candidate, page.url); if (uri) return uri; }
      }
    }
    return null;
  };
  const walk = (value: unknown, depth = 0): string | null => {
    if (!value || typeof value !== 'object' || depth > 10 || ++visited > 1500) return null;
    if (Array.isArray(value)) {
      for (const child of value) { const uri = walk(child, depth + 1); if (uri) return uri; }
      return null;
    }
    const node = value as Record<string, unknown>;
    const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
    if (types.some(type => typeof type === 'string' && /^(?:MenuItem|Product|Recipe)$/i.test(type))
      && typeof node.name === 'string' && exactDish(node.name, itemName)) {
      const uri = imageFrom(node.image);
      if (uri) return uri;
    }
    for (const child of Object.values(node)) { const uri = walk(child, depth + 1); if (uri) return uri; }
    return null;
  };
  let scriptCount = 0;
  for (const match of page.html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/^application\/ld\+json(?:\s*;|$)/i.test(attribute(match[1], 'type'))) continue;
    if (++scriptCount > 20) break;
    try {
      const uri = walk(JSON.parse(match[2]));
      if (uri) return uri;
    } catch { /* Invalid structured data is not evidence. */ }
  }
  for (const match of page.html.matchAll(/<img\b[^>]{0,12000}>/gi)) {
    if (!exactDish(attribute(match[0], 'alt'), itemName)) continue;
    const width = Number(attribute(match[0], 'width'));
    const height = Number(attribute(match[0], 'height'));
    if ((width > 0 && width < 100) || (height > 0 && height < 100)) continue;
    for (const raw of [attribute(match[0], 'data-src'), attribute(match[0], 'src')]) {
      const uri = photoUrl(raw, page.url);
      if (uri) return uri;
    }
  }
  return null;
}

/** AI reconstruction remains distinctly labelled; repeated fallback calls share work. */
export function fallbackRestaurantDishImage(name: string, description: string, restaurant: string): Promise<RestaurantDishImage | null> {
  const key = JSON.stringify([normalized(restaurant), normalized(name), description.trim().slice(0, 2000)]);
  return cached(key, fallbackCache, fallbackPending, async () => {
    if (!name.trim()) return null;
    const uri = await generateFoodItemImage(name, description, restaurant);
    return uri ? { uri, kind: 'illustration' } : null;
  }, 30 * 60000);
}

/** Resolve an exact official menu photo first, otherwise use the AI illustration. */
export function resolveRestaurantDishImage(itemName: string, description: string, restaurantName: string,
  sourcePages: string[], officialMenuUrl?: string): Promise<RestaurantDishImage | null> {
  const chainDomains = CHAINS.filter(chain => chain.name.test(restaurantName)).flatMap(chain => chain.domains);
  const official = officialMenuUrl ? httpsUrl(officialMenuUrl) : null;
  const officialHost = official && !NON_OFFICIAL.some(domain => onHost(official.hostname, domain))
    && (!chainDomains.length || chainDomains.some(domain => onHost(official.hostname, domain)))
    && !CHAINS.some(chain => chain.domains.some(domain => onHost(official.hostname, domain)) && !chain.name.test(restaurantName))
    ? hostname(official.hostname) : null;
  const pages = [...new Set([official?.toString() ?? '', ...sourcePages.slice(0, 20)].flatMap(raw => {
    const url = httpsUrl(raw);
    if (!url || NON_OFFICIAL.some(domain => onHost(url.hostname, domain))) return [];
    return (officialHost && onHost(url.hostname, officialHost)) || chainDomains.some(domain => onHost(url.hostname, domain)) ? [url.toString()] : [];
  }))].slice(0, 3);
  const key = JSON.stringify([normalized(restaurantName), normalized(itemName), description.trim().slice(0, 2000), pages]);
  return cached(key, imageCache, imagePending, async () => {
    if (!modifiedDish(itemName, description) && !unsupportedPortion(itemName, description)) {
      const fetched = await Promise.all(pages.map(fetchPage));
      for (const page of fetched) {
        if (!page) continue;
        const uri = matchingPhoto(page, itemName);
        if (uri) return { uri, kind: 'official_photo', sourceUrl: page.url };
      }
    }
    return fallbackRestaurantDishImage(itemName, description, restaurantName);
  }, 30 * 60000);
}
