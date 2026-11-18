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
    if (platform === 'Instagram') video = /^\/(reel|reels)\/[^/]+\/?$/.test(path);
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
