// Deploy with JWT verification enabled. Keep the API key server-side.
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
// Short-lived cache reduces quota use; never stores video files or persists metadata.
const cache = new Map<string, { expires: number; result: unknown }>();
const requests = new Map<string, number[]>();
async function youtube(path: string, parameters: Record<string, string>, key: string) {
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...parameters, key })}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('YouTube search unavailable');
  return response.json();
}
function seconds(duration: string) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration);
  return match ? Number(match[1] || 0) * 86400 + Number(match[2] || 0) * 3600 + Number(match[3] || 0) * 60 + Number(match[4] || 0) : 0;
}
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  if (request.method !== 'POST') return reply({ error: 'POST required' }, 405);
  if (!request.headers.get('authorization')) return reply({ error: 'Authorization required' }, 401);
  const key = Deno.env.get('YOUTUBE_API_KEY');
  if (!key) return reply({ error: 'Workout video search is not configured yet' }, 503);
  try {
    const body = await request.text();
    if (body.length > 3000) return reply({ error: 'Request too large' }, 413);
    const { query, pageToken } = JSON.parse(body);
    if (typeof query !== 'string' || !query.trim() || query.length > 1500 || (pageToken !== undefined && (typeof pageToken !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(pageToken)))) return reply({ error: 'Invalid search' }, 400);
    const cacheKey = `${query}:${pageToken || ''}`;
    const saved = cache.get(cacheKey);
    if (saved && saved.expires > Date.now()) return reply(saved.result);
    // Best-effort per-instance throttling; configure gateway limits before public rollout.
    const client = request.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown';
    const recent = (requests.get(client) || []).filter(time => time > Date.now() - 60000);
    if (recent.length >= 12) return reply({ error: 'Please wait before searching again' }, 429);
    if (requests.size > 2000) requests.clear();
    requests.set(client, [...recent, Date.now()]);
    const search = await youtube('search', { part: 'snippet', type: 'video', q: query, order: 'relevance', maxResults: '25', safeSearch: 'strict', ...(pageToken ? { pageToken } : {}) }, key);
    const ids = (search.items || []).map((item: { id?: { videoId?: string } }) => item.id?.videoId).filter(Boolean);
    const details = ids.length ? await youtube('videos', { part: 'snippet,contentDetails,statistics,status', id: ids.join(',') }, key) : { items: [] };
    const videos = (details.items || []).filter((video: any) => video.status?.privacyStatus === 'public' && video.snippet?.liveBroadcastContent === 'none' && seconds(video.contentDetails?.duration || '') > 0).map((video: any) => ({
      id: video.id, title: video.snippet.title, description: video.snippet.description.slice(0, 400), creator: video.snippet.channelTitle,
      thumbnail: video.snippet.thumbnails.high?.url || video.snippet.thumbnails.medium?.url || video.snippet.thumbnails.default?.url,
      seconds: seconds(video.contentDetails.duration), views: Number(video.statistics?.viewCount || 0),
    }));
    const result = { videos, nextPageToken: search.nextPageToken };
    if (cache.size >= 200) cache.clear();
    cache.set(cacheKey, { expires: Date.now() + 300000, result });
    return reply(result);
  } catch { return reply({ error: 'Unable to search YouTube right now' }, 502); }
});
