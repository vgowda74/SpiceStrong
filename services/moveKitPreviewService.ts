import type { AVPlaybackSource } from 'expo-av';
import { MOVEKIT_VIDEO_BYTES } from './moveKitVideoManifest';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';

const previews = new Map<string, { url: string; expiresAt: number }>();

/** Short-lived playback links; guest previews never enter an account's offline library. */
export async function getMoveKitPreviewVideoSource(slug: string, signal?: AbortSignal, forceRefresh = false): Promise<AVPlaybackSource> {
  if (!/^[a-z0-9-]+$/.test(slug) || !Object.prototype.hasOwnProperty.call(MOVEKIT_VIDEO_BYTES, slug)) {
    throw new Error('This exercise demonstration is unavailable.');
  }
  if (signal?.aborted) throw new Error('Demonstration loading was cancelled.');
  const cached = previews.get(slug);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) return { uri: cached.url };
  previews.delete(slug);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 15000);
  try {
    const response = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/movekit-preview-video`, {
      method: 'POST', signal: controller.signal,
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
    });
    if (!response.ok) throw new Error(response.status === 429
      ? 'The demonstration preview limit has been reached. Please try again later.'
      : 'Could not load this demonstration. Please try again in a moment.');
    const payload: unknown = await response.json();
    const data = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload as Record<string, unknown> : {};
    if (typeof data.url !== 'string' || data.url.length > 4096 || data.expiresIn !== 300) throw new Error('Invalid demonstration link.');
    const url = new URL(data.url);
    const expected = new URL(`${SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/sign/movekit-videos/${slug}.mp4`);
    if (url.protocol !== 'https:' || url.origin !== expected.origin || url.pathname !== expected.pathname
      || url.username || url.password || url.hash || !url.searchParams.get('token') || url.searchParams.getAll('token').length !== 1
      || [...url.searchParams.keys()].some(key => key !== 'token')) throw new Error('Invalid demonstration link.');
    if (controller.signal.aborted) throw new Error('Demonstration loading was cancelled.');
    previews.set(slug, { url: url.href, expiresAt: Date.now() + 240000 });
    while (previews.size > 8) previews.delete(previews.keys().next().value!);
    return { uri: url.href };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}
