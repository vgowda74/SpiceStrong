/** Public Facebook captions are data inside JSON envelopes, never executable JS. */
const MAX_HTML_CHARS = 1_600_000;
const MAX_SCRIPT_CHARS = 1_000_000;
const MAX_JSON_CHARS = 1_500_000;
const MAX_SCRIPTS = 128;
const MAX_NODES = 40_000;
const MAX_DEPTH = 40;
const MAX_CAPTION_CHARS = 24_000;

type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue => !!value && typeof value === 'object' && !Array.isArray(value);

function facebookUrl(raw: string, base?: string): URL | null {
  try {
    const url = new URL(raw, base);
    return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443')
      && /(^|\.)(facebook\.com|fb\.watch)$/.test(url.hostname.toLowerCase()) ? url : null;
  } catch { return null; }
}

function videoId(value: unknown): string | null {
  if (typeof value === 'string' && /^\d{1,30}$/.test(value)) return value;
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : null;
}

function urlVideoId(url: URL): string | null {
  if (!/(^|\.)facebook\.com$/.test(url.hostname.toLowerCase())) return null;
  return url.pathname.match(/\/reel\/(\d+)(?:\/|$)/)?.[1]
    ?? url.pathname.match(/\/videos\/(?:[^/]+\/)?(\d+)(?:\/|$)/)?.[1]
    ?? (/^\/(?:watch\/?|video\.php)$/.test(url.pathname) ? videoId(url.searchParams.get('v')) : null);
}

function decodeUrlAttribute(value: string): string {
  return value.replace(/&amp;/gi, '&').replace(/&#(x[0-9a-f]+|\d+);/gi, (original, code: string) => {
    const number = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : parseInt(code, 10);
    return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : original;
  });
}

function attribute(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? match[1] ?? match[2] ?? match[3] : null;
}

function targetVideoId(raw: string, page: { url: string; html: string }): string | null {
  const original = facebookUrl(raw), resolved = facebookUrl(page.url);
  if (!original || !resolved) return null;
  const ids = new Set<string>();
  for (const url of [original, resolved]) { const id = urlVideoId(url); if (id) ids.add(id); }
  for (const match of page.html.matchAll(/<(?:meta|link)\b[^>]*>/gi)) {
    const tag = match[0];
    const property = attribute(tag, 'property') ?? attribute(tag, 'name');
    const canonical = attribute(tag, 'rel')?.toLowerCase().split(/\s+/).includes('canonical');
    if (property?.toLowerCase() !== 'og:url' && !canonical) continue;
    const value = canonical ? attribute(tag, 'href') : attribute(tag, 'content');
    const url = value ? facebookUrl(decodeUrlAttribute(value), resolved.toString()) : null;
    const id = url ? urlVideoId(url) : null;
    if (id) ids.add(id);
  }
  // A redirected URL and its metadata must agree; a share slug is not an ID.
  return ids.size === 1 ? [...ids][0] : null;
}

/** Collect only known video identity fields, never actor IDs or story post IDs. */
function identifiesTarget(video: RecordValue, story: RecordValue, target: string): boolean {
  const ids: string[] = [];
  let invalid = false;
  const add = (value: unknown) => {
    if (value === undefined || value === null) return;
    const id = videoId(value);
    if (id) ids.push(id); else invalid = true;
  };
  add(video.id);
  const context = record(story.short_form_video_context) ? story.short_form_video_context : null;
  if (context) {
    for (const key of ['video', 'playback_video']) {
      const candidate = context[key];
      if (!record(candidate)) continue;
      add(candidate.id);
      if (record(candidate.videoDeliveryLegacyFields)) add(candidate.videoDeliveryLegacyFields.id);
    }
  }
  const stack: { value: unknown; depth: number }[] = [{ value: story.attachments, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    if (++visited > 1500) return false;
    const item = stack.pop()!;
    if (item.depth > 10) continue;
    if (Array.isArray(item.value)) {
      for (const value of item.value) stack.push({ value, depth: item.depth + 1 });
    } else if (record(item.value)) {
      for (const [key, value] of Object.entries(item.value)) {
        if (key === 'media') {
          if (record(value)) add(value.id);
          // Covers and other descendants of a video can have different IDs.
        } else if (value && typeof value === 'object') stack.push({ value, depth: item.depth + 1 });
      }
    }
  }
  return !invalid && ids.length > 0 && ids.every(id => id === target);
}

/** Return one verified target caption, or empty text so other evidence can run. */
export function facebookRecipeCaption(rawUrl: string, page: { url: string; html: string }): string {
  if (!page || typeof page.url !== 'string' || typeof page.html !== 'string' || page.html.length > MAX_HTML_CHARS) return '';
  const target = targetVideoId(rawUrl, page);
  if (!target) return '';
  const captions = new Set<string>();
  const html = page.html, lower = html.toLowerCase();
  const tags = /<script\b[^>]*>/gi;
  let scripts = 0, parsedChars = 0, nodes = 0;
  let match: RegExpExecArray | null;
  while ((match = tags.exec(html))) {
    const bodyStart = tags.lastIndex;
    const bodyEnd = lower.indexOf('</script', bodyStart);
    if (bodyEnd < 0) break;
    tags.lastIndex = bodyEnd + 8;
    if (attribute(match[0], 'type')?.toLowerCase().split(';')[0].trim() !== 'application/json') continue;
    if (++scripts > MAX_SCRIPTS) return '';
    const text = html.slice(bodyStart, bodyEnd).trim();
    if (!text || text.length > MAX_SCRIPT_CHARS || (parsedChars += text.length) > MAX_JSON_CHARS) return '';
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { continue; }
    const stack: { value: unknown; depth: number }[] = [{ value: parsed, depth: 0 }];
    while (stack.length) {
      if (++nodes > MAX_NODES) return '';
      const item = stack.pop()!;
      if (item.depth > MAX_DEPTH) continue;
      if (Array.isArray(item.value)) {
        for (const value of item.value) if (value && typeof value === 'object') stack.push({ value, depth: item.depth + 1 });
      } else if (record(item.value)) {
        const story = item.value.creation_story;
        if (record(story) && record(story.message) && typeof story.message.text === 'string'
          && identifiesTarget(item.value, story, target)) {
          const caption = story.message.text.trim();
          if (caption && caption.length <= MAX_CAPTION_CHARS) captions.add(caption);
        }
        for (const value of Object.values(item.value)) if (value && typeof value === 'object') stack.push({ value, depth: item.depth + 1 });
      }
    }
  }
  // Duplicate copies of the same story are harmless; conflicting captions are
  // not combined or selected by their length, title, or recommendation order.
  return captions.size === 1 ? [...captions][0] : '';
}
