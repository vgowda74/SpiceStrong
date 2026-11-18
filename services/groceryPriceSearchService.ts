import { supabase } from '@/services/supabase';

export type GroceryPriceSearchInput = {
  items: Array<{ name: string; quantity?: string }>;
  stores: Array<{ id: string; name: string; address?: string }>;
};

export type GroceryPriceSearchResult = {
  itemName: string;
  quantity: string;
  storeId: string;
  storeName: string;
  productName: string;
  packageSize: string;
  price: number | null;
  currency: string;
  priceStatus: 'verified' | 'suggested' | 'unavailable';
  reason: string;
  sourceTitle: string | null;
  sourceUrl: string | null;
};

type SearchResponse = {
  output?: Array<Record<string, any>>;
  status?: string;
  error?: string | { message?: string };
};
type SearchSource = { title: string; url: string };

function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(text.slice(start, index + 1));
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? parsed as Record<string, unknown> : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function cleanText(value: unknown, limit = 180): string {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, limit) : '';
}

function lookupKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function parsePrice(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value !== 'string') return null;
  const match = value.replace(/,/g, '').match(/\d+(?:\.\d{1,2})?/);
  if (!match) return null;
  const price = Number(match[0]);
  return Number.isFinite(price) && price >= 0 ? price : null;
}

function sourceLooksLikeStore(sourceUrl: string, storeName: string): boolean {
  try {
    const host = new URL(sourceUrl).hostname.toLocaleLowerCase();
    const ignored = new Set(['grocery', 'market', 'store', 'foods', 'food', 'supermarket', 'wholesale', 'inc', 'llc']);
    const storeWords = storeName.toLocaleLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 2 && !ignored.has(word));
    return storeWords.some(word => host.includes(word));
  } catch {
    return false;
  }
}

export async function searchGroceryPrices(input: GroceryPriceSearchInput): Promise<GroceryPriceSearchResult[]> {
  const items = input.items.slice(0, 12).map(item => ({
    name: cleanText(item.name, 100),
    quantity: cleanText(item.quantity, 60),
  })).filter(item => item.name);
  const stores = input.stores.slice(0, 10).map(store => ({
    id: cleanText(store.id, 120),
    name: cleanText(store.name, 100),
    address: cleanText(store.address, 180),
  })).filter(store => store.id && store.name);
  if (!items.length || !stores.length) return [];

  const { data, error } = await supabase.functions.invoke<SearchResponse>('muse-grocery-search', {
    body: { items, stores },
  });
  if (error) {
    let detail = error.message || 'Muse grocery search failed';
    try {
      const responseText = await (error as any).context?.text?.();
      if (responseText) {
        const parsed = JSON.parse(responseText);
        detail = typeof parsed?.error === 'string' ? parsed.error : parsed?.error?.message || detail;
      }
    } catch {
      // Keep the generic Supabase error if the response isn't JSON.
    }
    throw new Error(detail);
  }
  const response = data ?? {};
  if (response.error) throw new Error(typeof response.error === 'string' ? response.error : response.error.message || 'Muse grocery search failed');

  const blocks = Array.isArray(response.output) ? response.output : [];
  const didSearch = blocks.some(block => block.type === 'web_search_call');
  if (!didSearch) throw new Error('Muse could not verify current grocery listings. Try again in a moment.');
  const sources = new Map<string, SearchSource>();
  const addSource = (source: any) => {
    if (typeof source?.url !== 'string' || !/^https?:\/\//i.test(source.url)) return;
    sources.set(source.url, { title: cleanText(source.title, 160) || 'Price source', url: source.url });
  };
  for (const block of blocks) {
    if (block.type !== 'message' || !Array.isArray(block.content)) continue;
    for (const content of block.content) {
      if (content?.type !== 'output_text' || !Array.isArray(content.annotations)) continue;
      content.annotations.filter((annotation: any) => annotation?.type === 'url_citation').forEach(addSource);
    }
  }
  const finalText = blocks.filter(block => block.type === 'message' && Array.isArray(block.content))
    .flatMap(block => block.content.filter((content: any) => content?.type === 'output_text'))
    .map((content: any) => typeof content.text === 'string' ? content.text : '').join('\n');
  const parsed = parseJsonObject(finalText);
  if (!Array.isArray(parsed?.items)) throw new Error('The grocery price search returned an unreadable result. Try again.');

  const allowedStores = new Map(stores.map(store => [store.id, store]));
  const results = parsed.items.flatMap((raw: any): GroceryPriceSearchResult[] => {
    if (!raw || typeof raw !== 'object') return [];
    const requestedName = cleanText(raw.itemName, 100);
    const requestedKey = lookupKey(requestedName);
    const item = items.find(candidate => lookupKey(candidate.name) === requestedKey)
      ?? items.find(candidate => {
        const candidateKey = lookupKey(candidate.name);
        return candidateKey.length >= 4 && requestedKey.length >= 4
          && (candidateKey.startsWith(`${requestedKey} `) || requestedKey.startsWith(`${candidateKey} `));
      });
    const storeId = cleanText(raw.storeId, 120);
    const returnedStoreName = cleanText(raw.storeName, 100);
    const store = allowedStores.get(storeId)
      ?? stores.find(candidate => lookupKey(candidate.name) === lookupKey(returnedStoreName))
      ?? stores.find(candidate => lookupKey(candidate.name) === lookupKey(storeId));
    if (!item || !store) return [];
    const itemName = item.name;

    const sourceUrlValue = typeof raw.sourceUrl === 'string' ? raw.sourceUrl : '';
    const source = sources.get(sourceUrlValue)
      ?? [...sources.values()].find(candidate => sourceLooksLikeStore(candidate.url, store.name))
      ?? null;
    const parsedPrice = parsePrice(raw.price);
    let priceStatus: GroceryPriceSearchResult['priceStatus'] = raw.priceStatus === 'suggested' ? 'suggested' : 'unavailable';
    if (raw.priceStatus === 'verified' && parsedPrice !== null && source && sourceLooksLikeStore(source.url, store.name)) priceStatus = 'verified';
    else if (raw.priceStatus === 'verified' && parsedPrice !== null) priceStatus = 'suggested';
    if (priceStatus === 'suggested' && (parsedPrice === null || !source)) priceStatus = 'unavailable';

    return [{
      itemName,
      quantity: cleanText(raw.quantity, 100) || cleanText(raw.packageSize, 80) || item.quantity || '1 package',
      storeId: store.id,
      storeName: store.name,
      productName: cleanText(raw.productName, 140) || itemName,
      packageSize: cleanText(raw.packageSize, 80),
      price: priceStatus === 'unavailable' ? null : parsedPrice,
      currency: cleanText(raw.currency, 8) || 'USD',
      priceStatus,
      reason: cleanText(raw.reason, 220) || 'Price and availability may vary by location.',
      sourceTitle: source?.title ?? null,
      sourceUrl: source?.url ?? null,
    }];
  });
  if (parsed.items.length > 0 && results.length === 0) {
    throw new Error('Muse returned results, but their item or store names did not match your list. Please try again.');
  }
  if (results.length > 0 && results.every(result => result.price === null)) {
    throw new Error('Muse searched, but returned no prices linked to cited sources. Try including the brand and package size.');
  }
  return results;
}
