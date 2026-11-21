import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

type WatchWorkoutNative = {
  status(): Promise<{ supported: boolean; paired: boolean; installed: boolean; reachable: boolean }>;
  publishSnapshot(json: string): Promise<boolean>;
  startWatchWorkout?(): Promise<boolean>;
  pendingCommands(): Promise<string>;
  acknowledgeCommand(id: string): Promise<void>;
};
export type WatchWorkoutCommand = {
  id: string; sessionId: string; type: 'logSet' | 'completeSet' | 'completeActivity' | 'skipRest' | 'adjustRest' | 'finish' | 'voiceNote' | 'confirmVoiceDraft' | 'discardVoiceDraft' | 'healthSummary' | 'heartRate';
  exerciseId?: string; setId?: string; reps?: number; weight?: number; seconds?: number;
  unit?: 'lb' | 'kg'; basis?: 'per_hand' | 'total' | 'bodyweight' | 'unspecified'; transcript?: string;
  activeCalories?: number; averageHeartRate?: number; maxHeartRate?: number;
  estimatedMaxHeartRate?: number; heartRateZoneMinutes?: number[];
  reviewId?: string;
  restDeltaSeconds?: number; heartRate?: number; capturedAt?: number;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<WatchWorkoutNative>('WatchWorkout') : null;
export const watchWorkoutAvailable = () => native?.status() ?? Promise.resolve({ supported: false, paired: false, installed: false, reachable: false });
export async function requestWatchWorkoutStart(): Promise<boolean> {
  if (!native?.startWatchWorkout) return false;
  try {
    if (await native.startWatchWorkout()) return true;
    await new Promise(resolve => setTimeout(resolve, 700));
    return await native.startWatchWorkout();
  }
  catch { return false; }
}
export async function publishWatchWorkoutSnapshot(snapshot: Record<string, unknown>): Promise<void> {
  if (!native) return;
  try { await native.publishSnapshot(JSON.stringify(snapshot)); } catch { /* The phone workout remains usable without a Watch. */ }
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
