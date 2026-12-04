import { supabase } from './supabase';
import { assertAccount, getAccountDataRevision, type AccountRecord } from './accountData';
import type { BodyStatsEntry, FitnessProfile } from './fitnessProfileService';
import type { WorkoutSession } from '@/src/workouts/types';
import { completionsFromRows } from './workoutVideoCompletionService';
import type { WorkoutVideoCompletion } from '@/src/workouts/calendar';

export type DailyProgress = {
  day: string;
  nutrition: { calories: number; proteinG: number; carbsG: number; fatG: number; missingSnapshots: number; consumedEntries: number };
  workouts: WorkoutSession[];
  videos: AccountRecord<unknown>[];
  measurements: BodyStatsEntry[];
  updated_at: string;
};
export type ProgressSnapshot = { days: DailyProgress[]; workouts: WorkoutSession[]; videos: WorkoutVideoCompletion[]; measurements: BodyStatsEntry[]; profile?: FitnessProfile | null };
const snapshots = new Map<string, { owner: string; value: ProgressSnapshot; until: number; revision: string }>();
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const key = (owner: string, from: string, through: string) => JSON.stringify([owner, from, through, zone()]);
const revision = (owner: string) => ['meal', 'measurements', 'workout_session', 'workout_video_completion', 'profile'].map(kind => getAccountDataRevision(owner, kind)).join('|');
supabase.auth.onAuthStateChange(() => snapshots.clear());

export function peekProgressSummary(owner: string, from: string, through: string): ProgressSnapshot | undefined {
  const entry = snapshots.get(key(owner, from, through));
  if (!entry || entry.owner !== owner || entry.until < Date.now() || entry.revision !== revision(owner)) return;
  return entry.value;
}

/** A single indexed daily-summary read replaces meals + per-recipe lookups.
 * The server updates affected days in the same transaction as every save/delete.
 * No scheduler or midnight boundary is required for today's data.
 */
export async function readProgressSummary(owner: string, from: string, through: string): Promise<ProgressSnapshot | null> {
  await assertAccount(owner);
  const days: DailyProgress[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.rpc('read_daily_progress', { from_day: from, through_day: through, report_timezone: zone() }).range(offset, offset + 499);
    if (error) {
      // A source-only development build remains compatible before migration.
      if (error.code === 'PGRST202' || error.code === '42883') return null;
      throw new Error('Could not refresh saved progress.');
    }
    const page = data as DailyProgress[];
    days.push(...page);
    if (page.length < 500) break;
  }
  await assertAccount(owner);
  // Legacy meals without saved nutrition must use the existing recipe resolver,
  // rather than quietly changing historic totals to zero.
  if (days.some(day => day.nutrition.missingSnapshots > 0)) return null;
  const value: ProgressSnapshot = {
    days,
    workouts: days.flatMap(day => day.workouts),
    videos: completionsFromRows(days.flatMap(day => day.videos).map(row => ({ ...row, kind: 'workout_video_completion' }))),
    measurements: days.flatMap(day => day.measurements),
  };
  snapshots.set(key(owner, from, through), { owner, value, until: Date.now() + 60000, revision: revision(owner) });
  while (snapshots.size > 6) snapshots.delete(snapshots.keys().next().value!);
  return value;
}
