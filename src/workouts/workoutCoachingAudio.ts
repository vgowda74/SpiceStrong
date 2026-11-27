import type { AVPlaybackSource } from 'expo-av';
import manifest from './workoutCoachingManifest.json';
import { resolveWorkoutCoachingAudio, type WorkoutCoachingAudioEntry } from '@/services/workoutCoachingAudioCache';

const normalized = (text: string) => text.trim().replace(/\s+/g, ' ');
const entries = new Map((manifest.entries as WorkoutCoachingAudioEntry[]).map(entry => [normalized(entry.text), entry]));

/** Resolve only verified-manifest text; recordings are hosted, never bundled. */
export async function getWorkoutCoachingAudio(text: string, signal?: AbortSignal): Promise<AVPlaybackSource | undefined> {
  if (manifest.bucket !== 'workout-coaching') return undefined;
  const entry = entries.get(normalized(text));
  return entry ? resolveWorkoutCoachingAudio(entry, manifest.revision, signal) : undefined;
}

/** A single next cue may prepare quietly without blocking playback or navigation. */
export async function prefetchWorkoutCoachingAudio(text: string, signal?: AbortSignal): Promise<void> {
  try { await getWorkoutCoachingAudio(text, signal); } catch { /* Playback retains its device-voice fallback. */ }
}
