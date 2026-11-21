import type { WorkoutSession } from '@/src/workouts/types';
import { assertAccount, readRecord } from './accountData';
import { saveCompletedWorkoutHealthMetrics } from './workoutPlannerService';
import { acknowledgeWatchWorkoutCommand, pendingWatchWorkoutCommands, type WatchWorkoutCommand } from './watchWorkoutService';

type HealthMetrics = NonNullable<WorkoutSession['healthMetrics']>;
export type WatchHealthSummaryResult = { handled: boolean; session: WorkoutSession | null };
const syncing = new Map<string, Promise<WatchHealthSummaryResult>>();
const deferredUntil = new Map<string, number>();

function within(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;
}

/** Keep only supplied measurements; never fill missing Watch data with estimates. */
export function watchWorkoutHealthMetrics(command: WatchWorkoutCommand): HealthMetrics | null {
  const metrics: HealthMetrics = {};
  if (within(command.activeCalories, 0, 100_000)) metrics.activeCalories = command.activeCalories;
  if (within(command.averageHeartRate, 20, 300)) metrics.averageHeartRate = Math.round(command.averageHeartRate);
  if (within(command.maxHeartRate, 20, 300)
    && (metrics.averageHeartRate === undefined || command.maxHeartRate >= metrics.averageHeartRate)) {
    metrics.maxHeartRate = Math.round(command.maxHeartRate);
  }
  const zones = command.heartRateZoneMinutes;
  const validZones = Array.isArray(zones) && zones.length === 5
    && zones.every(minutes => within(minutes, 0, 1440))
    && zones.reduce((sum, minutes) => sum + minutes, 0) <= 1440;
  // This Watch protocol derives zones from the reported age-based maximum.
  // A partial/invalid zone payload must not be presented as measured zones.
  if (validZones && zones && within(command.estimatedMaxHeartRate, 100, 240)
    && (metrics.averageHeartRate !== undefined || metrics.maxHeartRate !== undefined || zones.some(minutes => minutes > 0))) {
    metrics.estimatedMaxHeartRate = Math.round(command.estimatedMaxHeartRate);
    metrics.heartRateZoneMinutes = [...zones];
    metrics.heartRateZonesEstimated = true;
  }
  return Object.keys(metrics).length ? metrics : null;
}

async function saveSummary(owner: string, command: WatchWorkoutCommand): Promise<WatchHealthSummaryResult> {
  const metrics = watchWorkoutHealthMetrics(command);
  if (!metrics) {
    if (command.type === 'healthSummary') {
      // Empty/invalid summaries have no measurements to preserve.
      await assertAccount(owner);
      await acknowledgeWatchWorkoutCommand(command.id);
      return { handled: true, session: null };
    }
    // A delayed Finish with no sensor data is harmless only after this exact
    // session is already saved as completed; active Finish remains for its UI.
    const saved = await readRecord<WorkoutSession>(owner, 'workout_session', command.sessionId);
    if (saved?.status !== 'completed') return { handled: false, session: null };
    await acknowledgeWatchWorkoutCommand(command.id);
    return { handled: true, session: saved };
  }
  const saved = await saveCompletedWorkoutHealthMetrics(owner, command.sessionId, metrics);
  if (!saved) return { handled: false, session: null };
  // Never acknowledge a valid summary before its own account/session is saved.
  await assertAccount(owner);
  await acknowledgeWatchWorkoutCommand(command.id);
  return { handled: true, session: saved };
}

/** Route late sensor summaries by their recorded session, independent of the open workout. */
export async function syncCompletedWatchWorkoutHealthSummary(owner: string, command: WatchWorkoutCommand): Promise<WatchHealthSummaryResult> {
  if (command.type !== 'healthSummary' && command.type !== 'finish') return { handled: false, session: null };
  await assertAccount(owner);
  const key = `${owner}:${command.id}`;
  if ((deferredUntil.get(key) ?? 0) > Date.now()) return { handled: false, session: null };
  let request = syncing.get(key);
  if (!request) {
    request = saveSummary(owner, command);
    syncing.set(key, request);
  }
  try {
    const result = await request;
    await assertAccount(owner);
    if (result.handled) deferredUntil.delete(key);
    else {
      // Unmatched account/session summaries stay queued without re-reading the
      // database on every UI poll. Another account has a separate retry key.
      deferredUntil.set(key, Date.now() + 15_000);
      if (deferredUntil.size > 1024) deferredUntil.delete(deferredUntil.keys().next().value!);
    }
    return result;
  } finally {
    if (syncing.get(key) === request) syncing.delete(key);
  }
}

/** A failed/unmatched save stays queued for a later focus or connection retry. */
export async function drainCompletedWatchWorkoutHealthSummaries(owner: string): Promise<WorkoutSession[]> {
  await assertAccount(owner);
  const updated: WorkoutSession[] = [];
  for (const command of await pendingWatchWorkoutCommands()) {
    if (command.type !== 'healthSummary' && command.type !== 'finish') continue;
    try {
      const result = await syncCompletedWatchWorkoutHealthSummary(owner, command);
      if (result.session) updated.push(result.session);
    } catch { /* Preserve the native command until its account-scoped save succeeds. */ }
  }
  await assertAccount(owner);
  return updated;
}
