import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { RunningEvent } from '@/src/workouts/types';

export type WatchWorkoutAvailability = {
  supported: boolean; paired: boolean; installed: boolean; reachable: boolean;
  /** True only after this phone and its currently paired Watch negotiate video mode. */
  videoTrackingSupported?: boolean;
  runningSupported?: boolean;
};
type WatchWorkoutNative = {
  status(): Promise<WatchWorkoutAvailability>;
  publishSnapshot(json: string): Promise<boolean>;
  startWatchWorkout?(): Promise<boolean>;
  transcribeSetAudio?(base64: string): Promise<string>;
  pendingCommands(): Promise<string>;
  acknowledgeCommand(id: string): Promise<void>;
};
export type WatchWorkoutCommand = {
  id: string; sessionId: string; type: 'runningUpdate' | 'logSet' | 'completeSet' | 'completeActivity' | 'pauseMovement' | 'resumeMovement' | 'skipMovement' | 'skipRest' | 'adjustRest' | 'finish' | 'voiceNote' | 'confirmVoiceDraft' | 'discardVoiceDraft' | 'healthSummary' | 'heartRate';
  runningEvents?: RunningEvent[];
  // Dictation proposes values for one current set; it never logs automatically.
  dictatingSet?: boolean;
  audioBase64?: string;
  watchControls?: boolean;
  exerciseId?: string; setId?: string; reps?: number; weight?: number; seconds?: number;
  unit?: 'lb' | 'kg'; basis?: 'per_hand' | 'total' | 'bodyweight' | 'unspecified'; transcript?: string;
  activeCalories?: number; averageHeartRate?: number; maxHeartRate?: number;
  estimatedMaxHeartRate?: number; heartRateZoneMinutes?: number[];
  reviewId?: string;
  restDeltaSeconds?: number; heartRate?: number; capturedAt?: number;
  /** Watch-local stop time for a video tracking session, independent of sync time. */
  endedAt?: number;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<WatchWorkoutNative>('WatchWorkout') : null;
export async function transcribeWatchSetAudio(base64: string): Promise<string> {
  if (!native?.transcribeSetAudio) throw new Error('Update the iPhone and Watch apps together to use voice recording.');
  if (!base64 || base64.length > 60_000) throw new Error('Try a shorter voice recording.');
  return native.transcribeSetAudio(base64);
}
export const watchWorkoutAvailable = (): Promise<WatchWorkoutAvailability> => native?.status()
  ?? Promise.resolve({ supported: false, paired: false, installed: false, reachable: false, videoTrackingSupported: false });
let latestSnapshotSession: string | null = null;
let requestedSnapshotSession: string | null = null;
let snapshotRevision = 0;
let publishingSnapshot = Promise.resolve();
export async function requestWatchWorkoutStart(): Promise<boolean> {
  if (!native?.startWatchWorkout) return false;
  try {
    if (await native.startWatchWorkout()) return true;
    await new Promise(resolve => setTimeout(resolve, 700));
    return await native.startWatchWorkout();
  }
  catch { return false; }
}
export async function publishWatchWorkoutSnapshot(snapshot: Record<string, unknown>): Promise<boolean> {
  if (!native) return false;
  const sessionId = typeof snapshot.sessionId === 'string' ? snapshot.sessionId : null;
  if (snapshot.status === 'active' && sessionId) requestedSnapshotSession = sessionId;
  // A delayed stop/receipt from a previous screen must not replace the current
  // workout's single WatchConnectivity application context.
  else if (sessionId && (requestedSnapshotSession ?? latestSnapshotSession)
    && sessionId !== (requestedSnapshotSession ?? latestSnapshotSession)) return false;
  const revision = ++snapshotRevision;
  let acceptedSnapshot = false;
  const publish = async () => {
    if (revision !== snapshotRevision) return;
    const previousSession = latestSnapshotSession;
    const needsCapability = (snapshot.mode === 'video' || snapshot.mode === 'running') && snapshot.status === 'active';
    try {
      if (needsCapability && (await native.status())[snapshot.mode === 'running' ? 'runningSupported' : 'videoTrackingSupported'] !== true) {
        if (revision === snapshotRevision) requestedSnapshotSession = latestSnapshotSession;
        return;
      }
      if (revision !== snapshotRevision) return;
      if (snapshot.status === 'active' && sessionId) latestSnapshotSession = sessionId;
      const accepted = await native.publishSnapshot(JSON.stringify(snapshot));
      acceptedSnapshot = accepted;
      if (needsCapability && !accepted && revision === snapshotRevision) {
        latestSnapshotSession = previousSession; requestedSnapshotSession = previousSession;
      }
    } catch {
      if (needsCapability && revision === snapshotRevision) {
        latestSnapshotSession = previousSession; requestedSnapshotSession = previousSession;
      }
      // The phone workout remains usable without a Watch.
    }
  };
  // Serialize native calls as well as guarding awaits: an older native publish
  // cannot finish after a newly requested session has already been published.
  publishingSnapshot = publishingSnapshot.then(publish, publish);
  await publishingSnapshot;
  return acceptedSnapshot;
}
export async function pendingWatchWorkoutCommands(): Promise<WatchWorkoutCommand[]> {
  if (!native) return [];
  try {
    const parsed: unknown = JSON.parse(await native.pendingCommands());
    return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.id === 'string' && typeof item.sessionId === 'string') as WatchWorkoutCommand[] : [];
  } catch { return []; }
}
export async function acknowledgeWatchWorkoutCommand(id: string): Promise<void> {
  try { await native?.acknowledgeCommand(id); } catch { /* Keep Watch support optional if native sync is unavailable. */ }
}
