import { instagramEmbedUrl, tiktokEmbedPlayerUrl } from '@/src/workouts/videoSelection';

/**
 * Small external-video previews; never scrape a page or forward arbitrary URLs.
 * Provider references checked 2026-11-16:
 * https://developers.google.com/youtube/data/getting-started (thumbnail URLs)
 * https://developers.google.com/youtube/player_parameters (embed video IDs)
 * https://developer.vimeo.com/api/oembed/videos (public oEmbed thumbnail_url)
 * A thumbnail does not establish that a private/deleted video can be played.
 */

export type WorkoutVideoProvider = 'youtube' | 'vimeo' | 'instagram' | 'tiktok' | 'video';
export type WorkoutVideoPreview = {
  url: string;
  provider: WorkoutVideoProvider;
  providerLabel: string;
  thumbnailUrl: string | null;
};

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);
const SHORT_YOUTUBE_HOSTS = new Set(['youtu.be', 'www.youtu.be']);
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);
const CACHE_LIMIT = 96;
const CACHE_TTL = 15 * 60 * 1000;
const FALLBACK_TTL = 60 * 1000;
const cache = new Map<string, { preview: WorkoutVideoPreview; expires: number }>();
const inFlight = new Map<string, Promise<WorkoutVideoPreview>>();

function publicHttpsUrl(raw: string): URL | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > 4096 || /[\\\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || (parsed.port && parsed.port !== '443')) return null;
    // IP literals, local/single-label hosts and development-only domains are not
    // public video references. This also catches normalized decimal IPv4 URLs.
    if (!host.includes('.') || host.includes(':') || /^\d+(?:\.\d+){3}$/.test(host)) return null;
    if (host === 'localhost' || /\.(?:localhost|local|internal|lan|home|test|invalid)$/.test(host)) return null;
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
    return parsed;
  } catch { return null; }
}

function youtubeId(url: URL): string | null {
  let id: string | null = null;
  if (SHORT_YOUTUBE_HOSTS.has(url.hostname)) id = /^\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
  else if (YOUTUBE_HOSTS.has(url.hostname)) {
    if (/^\/watch\/?$/.test(url.pathname) && url.searchParams.getAll('v').length === 1) id = url.searchParams.get('v');
    else id = /^\/(?:shorts|embed|live)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** Only known provider players belong in the exercise area; other links keep the full viewer. */
export function workoutVideoEmbedUrl(raw: string): string | null {
  const url = publicHttpsUrl(raw);
  if (!url) return null;
  const id = youtubeId(url);
  // Use the original YouTube page in the branded viewer. Inline playback can
  // present verification that the app cannot dismiss for the user.
  if (id) return null;
  const vimeoId = publicVimeoId(url.href);
  if (vimeoId) return `https://player.vimeo.com/video/${vimeoId}?autoplay=0&playsinline=1`;
  if (['facebook.com', 'www.facebook.com', 'm.facebook.com'].includes(url.hostname)) {
    const directVideo = /^\/(?:[^/]+\/)?videos\/\d+\/?$/.test(url.pathname)
      || /^\/reel\/\d+\/?$/.test(url.pathname)
      || /^\/(?:watch\/?|video\.php)$/.test(url.pathname) && /^\d+$/.test(url.searchParams.get('v') ?? '');
    // Short/share links still use the full viewer until they resolve to a post.
    // The official plugin decides whether the post is public and embeddable.
    if (directVideo) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url.href)}&show_text=false&autoplay=false`;
  }
  return instagramEmbedUrl(url.href) ?? tiktokEmbedPlayerUrl(url.href);
}

/** Synchronous validated fallback, also used while an optional preview loads. */
export function describeWorkoutVideoReference(raw: string): WorkoutVideoPreview | null {
  const url = publicHttpsUrl(raw);
  if (!url) return null;
  const host = url.hostname;
  if (YOUTUBE_HOSTS.has(host) || SHORT_YOUTUBE_HOSTS.has(host)) {
    const id = youtubeId(url);
    return { url: url.href, provider: 'youtube', providerLabel: 'YouTube', thumbnailUrl: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null };
  }
  if (VIMEO_HOSTS.has(host)) return { url: url.href, provider: 'vimeo', providerLabel: 'Vimeo', thumbnailUrl: null };
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) return { url: url.href, provider: 'instagram', providerLabel: 'Instagram', thumbnailUrl: null };
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return { url: url.href, provider: 'tiktok', providerLabel: 'TikTok', thumbnailUrl: null };
  return { url: url.href, provider: 'video', providerLabel: host.replace(/^www\./, ''), thumbnailUrl: null };
}

function publicVimeoId(raw: string): string | null {
  const url = publicHttpsUrl(raw);
  if (!url || !VIMEO_HOSTS.has(url.hostname) || url.searchParams.has('h')) return null;
  // Unlisted path hashes, private tokens and custom/player paths get the icon
  // fallback. No private query string is sent to another endpoint.
  const match = url.hostname === 'player.vimeo.com'
    ? /^\/video\/(\d{1,12})\/?$/.exec(url.pathname)
    : /^\/(\d{1,12})\/?$/.exec(url.pathname);
  return match?.[1] ?? null;
}

async function vimeoThumbnail(id: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${id}`)}&maxwidth=320`, {
    method: 'GET', credentials: 'omit', redirect: 'error', signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok || Number(response.headers.get('content-length')) > 65536) return null;
  const text = await response.text();
  if (text.length > 65536) return null;
  const data: unknown = JSON.parse(text);
  if (!data || typeof data !== 'object') return null;
  const result = data as Record<string, unknown>;
  if (result.provider_name !== 'Vimeo' || result.type !== 'video' || typeof result.thumbnail_url !== 'string') return null;
  if (result.video_id !== undefined && String(result.video_id) !== id) return null;
  const thumbnail = publicHttpsUrl(result.thumbnail_url);
  return thumbnail?.hostname === 'i.vimeocdn.com' && thumbnail.pathname.startsWith('/video/') ? thumbnail.href : null;
}

async function resolvePreview(fallback: WorkoutVideoPreview): Promise<WorkoutVideoPreview> {
  const id = fallback.provider === 'vimeo' ? publicVimeoId(fallback.url) : null;
  if (!id) return fallback;
  const controller = new AbortController();
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const thumbnailUrl = await Promise.race([
      vimeoThumbnail(id, controller.signal).catch(() => null),
      new Promise<null>(resolve => {
        deadline = setTimeout(() => { controller.abort(); resolve(null); }, 4000);
      }),
    ]);
    return thumbnailUrl ? { ...fallback, thumbnailUrl } : fallback;
  } finally {
    if (deadline) clearTimeout(deadline);
    controller.abort();
  }
}

/** Bounded memory cache and shared lookups; no stored account/video credentials. */
export async function getWorkoutVideoPreview(raw: string): Promise<WorkoutVideoPreview | null> {
  const fallback = describeWorkoutVideoReference(raw);
  if (!fallback) return null;
  const key = fallback.url;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.preview;
  cache.delete(key);
  const pending = inFlight.get(key);
  if (pending) return pending;
  // A screen can contain up to 40 exercise references. Limit unique simultaneous
  // provider lookups as well as completed entries; overflow gets the usable link.
  if (inFlight.size >= CACHE_LIMIT) return fallback;
  const request: Promise<WorkoutVideoPreview> = resolvePreview(fallback).catch(() => fallback).then(preview => {
    while (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    cache.set(key, { preview, expires: Date.now() + (preview.thumbnailUrl ? CACHE_TTL : FALLBACK_TTL) });
    return preview;
  }).finally(() => { if (inFlight.get(key) === request) inFlight.delete(key); });
  inFlight.set(key, request);
  return request;
}
