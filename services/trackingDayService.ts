import { assertAccount } from './accountData';
import { trackerDateKey } from './mealPlanService';
import { supabase } from './supabase';

type TrackingKind = 'meal' | 'workout_session' | 'workout_video_completion';
type TrackingRow = {
  id: string;
  day: string | null;
  consumption: string | null;
  mealDate: string | null;
  mealConsumption: string | null;
  status: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  completedDate: string | null;
  completedAt: string | null;
};

function validDay(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function trackingDay(kind: TrackingKind, row: TrackingRow): string | null {
  if (kind === 'meal') {
    // Match Cal Tracker: the separate consumption column overrides legacy JSON.
    if ((row.consumption ?? row.mealConsumption) !== 'consumed') return null;
    return validDay(row.mealDate) ? row.mealDate : row.day;
  }
  if (kind === 'workout_session') {
    if (row.status !== 'completed') return null;
    const timestamp = row.finishedAt ?? row.startedAt;
    if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return null;
    // Match workout history, including sessions that finish after midnight.
    return trackerDateKey(new Date(timestamp));
  }
  // A video counts only after an explicit completion, never merely playing it.
  if (!row.completedAt || !Number.isFinite(Date.parse(row.completedAt))) return null;
  return validDay(row.completedDate) ? row.completedDate : row.day;
}

async function readTrackingDays(owner: string, kind: TrackingKind, through: string, since?: string, videoGroup?: 'mindBody' | 'physical'): Promise<Set<string>> {
  const days = new Set<string>();
  let lastId: string | null = null;
  for (;;) {
    await assertAccount(owner);
    // Read only dates/statuses, not meal photos, nutrition, exercises or Watch samples.
    // Page within each record kind so long histories and duplicate dates count correctly.
    let query = supabase.from('account_records')
      .select('id,day,consumption,mealDate:value->>date,mealConsumption:value->>consumptionStatus,status:value->>status,startedAt:value->>startedAt,finishedAt:value->>finishedAt,completedDate:value->>completedDate,completedAt:value->>completedAt')
      .eq('user_id', owner).eq('kind', kind).order('id').limit(250);
    if (lastId !== null) query = query.gt('id', lastId);
    if (kind === 'workout_video_completion') query = videoGroup === 'mindBody'
      ? query.in('value->>category', ['yoga', 'meditation'])
      : query.in('value->>category', ['strength', 'running', 'calisthenics', 'cardio', 'pilates', 'zumba', 'stretching', 'imported']);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    await assertAccount(owner);
    const rows = (data ?? []) as TrackingRow[];
    for (const row of rows) {
      const day = trackingDay(kind, row);
      if (validDay(day) && day <= through && (!since || day >= since)) {
        // Meals count unique dates; completed workouts count individual records.
        days.add(kind === 'meal' ? day : row.id);
      }
    }
    if (rows.length < 250) return days;
    lastId = rows[rows.length - 1].id;
  }
}

/** All saved consumed-meal dates, independent of the dashboard's selected date. */
export async function getCalorieTrackingDays(owner: string, through: string, since?: string): Promise<number> {
  return (await readTrackingDays(owner, 'meal', through, since)).size;
}

/** Completed guided sessions and physical videos each contribute one session. */
export async function getWorkoutTrackingDays(owner: string, through: string, since?: string): Promise<number> {
  const [sessions, videos] = await Promise.all([
    readTrackingDays(owner, 'workout_session', through, since),
    readTrackingDays(owner, 'workout_video_completion', through, since, 'physical'),
  ]);
  await assertAccount(owner);
  return sessions.size + videos.size;
}

/** Count each completed yoga or meditation session, including multiple on one date. */
export async function getMindBodyTrackingDays(owner: string, through: string, since: string): Promise<number> {
  return (await readTrackingDays(owner, 'workout_video_completion', through, since, 'mindBody')).size;
}
