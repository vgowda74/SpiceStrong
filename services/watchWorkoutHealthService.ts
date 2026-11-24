import type { WorkoutSession } from '@/src/workouts/types';
import type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
import { assertAccount, readRecord } from './accountData';
import { saveCompletedWorkoutHealthMetrics } from './workoutPlannerService';
import { saveRunningEvents } from './runningWorkoutService';
import { watchWorkoutHealthMetrics } from './workoutHealthMetrics';
import { mirrorVideoTrackingCompletionHealth } from './workoutVideoCompletionService';
import { saveVideoTrackingHealthSummary, type VideoTrackingSession } from './workoutVideoTrackingService';
import { acknowledgeWatchWorkoutCommand, pendingWatchWorkoutCommands, type WatchWorkoutCommand } from './watchWorkoutService';

export { watchWorkoutHealthMetrics } from './workoutHealthMetrics';
export type WatchHealthSummaryResult = {
  handled: boolean;
  session: WorkoutSession | null;
  videoTracking?: VideoTrackingSession;
  completion?: WorkoutVideoCompletion;
};
const syncing = new Map<string, Promise<WatchHealthSummaryResult>>();
const deferredUntil = new Map<string, number>();

async function saveSummary(owner: string, command: WatchWorkoutCommand): Promise<WatchHealthSummaryResult> {
  const metrics = watchWorkoutHealthMetrics(command);
  if (Array.isArray(command.runningEvents)) {
    const session = await saveRunningEvents(owner, command.sessionId, command.runningEvents, metrics ?? undefined);
    if (!session) return { handled: false, session: null };
    await assertAccount(owner);
    await acknowledgeWatchWorkoutCommand(command.id);
    return { handled: true, session };
  }
  // Video runs have no strength plan or set data. Route even empty finish
  // messages here before the structured handler; ending sensors is not Completed.
  if (command.sessionId.startsWith('video:')) {
    const videoTracking = await saveVideoTrackingHealthSummary(owner, command.sessionId, metrics, command.endedAt);
    if (!videoTracking) return { handled: false, session: null };
    const completion = await mirrorVideoTrackingCompletionHealth(owner, videoTracking);
    await assertAccount(owner);
    await acknowledgeWatchWorkoutCommand(command.id);
    return { handled: true, session: null, videoTracking, ...(completion ? { completion } : {}) };
  }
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
  if (command.type !== 'healthSummary' && command.type !== 'finish' && command.type !== 'runningUpdate') return { handled: false, session: null };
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
export async function drainCompletedWatchWorkoutHealthSummaries(owner: string, options: {
  onVideoTracking?: (session: VideoTrackingSession, completion?: WorkoutVideoCompletion) => void;
} = {}): Promise<WorkoutSession[]> {
  await assertAccount(owner);
  const updated: WorkoutSession[] = [];
  for (const command of await pendingWatchWorkoutCommands()) {
    if (command.type !== 'healthSummary' && command.type !== 'finish' && command.type !== 'runningUpdate') continue;
    try {
      const result = await syncCompletedWatchWorkoutHealthSummary(owner, command);
      if (result.session) updated.push(result.session);
      if (result.videoTracking) options.onVideoTracking?.(result.videoTracking, result.completion);
    } catch { /* Preserve the native command until its account-scoped save succeeds. */ }
  }
  await assertAccount(owner);
  return updated;
}
