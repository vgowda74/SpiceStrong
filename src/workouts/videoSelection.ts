function onHost(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

function providerHost(host: string, platform: string) {
  if (platform === 'YouTube') return onHost(host, 'youtube.com') || host === 'youtu.be';
  if (platform === 'Instagram') return onHost(host, 'instagram.com');
  if (platform === 'TikTok') return onHost(host, 'tiktok.com');
  if (platform === 'Facebook') return onHost(host, 'facebook.com') || host === 'fb.watch';
  return false;
}

/** Only a provider video page is selectable, never search, login, or profile pages. */
export function selectedWorkoutVideoUrl(raw: string, platform: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || !providerHost(url.hostname.toLowerCase(), platform)) return null;
    const path = url.pathname;
    let video = false;
    if (platform === 'YouTube') video = url.hostname === 'youtu.be' ? /^\/[^/]+\/?$/.test(path)
      : path === '/watch' ? !!url.searchParams.get('v') : /^\/(shorts|live|embed)\/[^/]+/.test(path);
    if (platform === 'Instagram') video = /^\/(reel|reels|p)\/[^/]+\/?$/.test(path);
    if (platform === 'TikTok') video = /^\/@[^/]+\/video\/\d+\/?$/.test(path);
    if (platform === 'Facebook') video = url.hostname === 'fb.watch' ? /^\/[^/]+\/?$/.test(path)
      : /^\/(reel|share\/r|share\/v)\/[^/]+\/?$/.test(path) || /^\/[^/]+\/videos\/[^/]+\/?$/.test(path)
        || /^\/watch\/?$/.test(path) && !!url.searchParams.get('v');
    return video ? url.href : null;
  } catch { return null; }
}

export function isWorkoutBrowserUrl(raw: string, platform: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return providerHost(host, platform) || host === 'www.google.com' || host === 'google.com'
      || host === 'accounts.google.com' || host === 'consent.google.com';
  } catch { return false; }
}

/** Use TikTok's official embeddable player for direct video links. */
export function tiktokEmbedPlayerUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !onHost(url.hostname.toLowerCase(), 'tiktok.com')) return null;
    const videoId = /^\/@[^/]+\/video\/(\d+)\/?$/.exec(url.pathname)?.[1]
      ?? /^\/player\/v1\/(\d+)\/?$/.exec(url.pathname)?.[1];
    return videoId ? `https://www.tiktok.com/player/v1/${videoId}?controls=1&description=1&music_info=1` : null;
  } catch { return null; }
}

/** Keep Instagram posts inside the branded viewer using Instagram's public embed route. */
export function instagramEmbedUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !onHost(url.hostname.toLowerCase(), 'instagram.com')) return null;
    const shortcode = /^\/(?:reel|reels|p)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    return shortcode ? `https://www.instagram.com/p/${encodeURIComponent(shortcode)}/embed/` : null;
  } catch { return null; }
}

/** Google may wrap a result in /url; select only its validated provider target. */
export function workoutSearchResultUrl(raw: string, platform: string): string | null {
  const direct = selectedWorkoutVideoUrl(raw, platform);
  if (direct) return direct;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !['google.com', 'www.google.com'].includes(url.hostname) || url.pathname !== '/url') return null;
    return selectedWorkoutVideoUrl(url.searchParams.get('url') || url.searchParams.get('q') || '', platform);
  } catch { return null; }
}
