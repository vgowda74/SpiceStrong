import OpeningHours from 'npm:opening_hours@3.16.0';

/** OSM hours are local wall-clock schedules, not server-time schedules. */
export function restaurantOpenWindow(properties: Record<string, any>, now: number): { validUntil: number } | null {
  const raw = properties.datasource?.raw ?? {};
  const hours = properties.opening_hours ?? raw.opening_hours;
  if (typeof hours !== 'string' || !hours.trim() || hours.length > 2048) return null;
  // Solar times depend on the parser host's timezone; don't guess those schedules.
  if (/sunrise|sunset|dawn|dusk/i.test(hours)) return null;
  try {
    let localNow: Date;
    if (hours.trim() === '24/7') localNow = new Date(now);
    else {
      const zone = properties.timezone?.name;
      if (typeof zone !== 'string' || !zone) return null;
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric',
        day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now));
      const part = (type: string) => Number(parts.find(value => value.type === type)?.value);
      localNow = new Date(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
    }
    const schedule = new OpeningHours(hours, { lat: properties.lat, lon: properties.lon,
      address: { country_code: properties.country_code, state: properties.state } }, { tag_key: 'opening_hours' });
    if (schedule.getUnknown(localNow) || !schedule.getState(localNow)) return null;
    const next = schedule.getNextChange(localNow, new Date(localNow.getTime() + 120000));
    const remaining = next ? next.getTime() - localNow.getTime() : 60000;
    // Subtract a second for rounding/network transit, and re-evaluate at least every minute.
    const validUntil = now + Math.min(60000, remaining) - 1000;
    return validUntil > now ? { validUntil } : null;
  } catch {
    // Missing timezone/holiday context or unsupported hours are never treated as open.
    return null;
  }
}
