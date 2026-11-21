import { Image, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { workoutExerciseImage } from '@/src/workouts/exerciseImages';
import { WORKOUT_MUSCLE_IMAGES, workoutMuscleImageKey } from '@/src/workouts/muscleImages';
import type { WorkoutExercise } from '@/src/workouts/types';

type WatchArtworkNative = {
  // Optional while a development app still has the previous native module.
  publishExerciseImage?: (path: string, exerciseId: string) => Promise<boolean>;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<WatchArtworkNative>('WatchWorkout') : null;
const inFlight = new Map<string, Promise<void>>();
const preparing = new Map<string, Promise<string | undefined>>();
const sent = new Set<string>();

function sourceUri(exercise: WorkoutExercise): string | undefined {
  if (exercise.imageUri) return exercise.imageUri;
  const asset = workoutExerciseImage(exercise)
    ?? WORKOUT_MUSCLE_IMAGES[workoutMuscleImageKey(exercise.muscle)];
  // RN's asset resolver works for bundled requires without adding expo-asset as
  // a direct dependency. In development it may resolve to the Metro asset URL.
  return Image.resolveAssetSource(asset)?.uri;
}

async function prepareImage(uri: string): Promise<string | undefined> {
  if (!FileSystem.cacheDirectory) return;
  const directory = `${FileSystem.cacheDirectory}watch-workout-art/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const key = await digestStringAsync(CryptoDigestAlgorithm.SHA256, `watch-art-v2:${uri}`);
  const destination = `${directory}${key}.jpg`;
  if ((await FileSystem.getInfoAsync(destination)).exists) return destination;

  let localUri = uri;
  let download: string | undefined;
  let resized: string | undefined;
  try {
    if (/^https?:\/\//i.test(uri)) {
      download = `${directory}${key}.source`;
      const result = await FileSystem.downloadAsync(uri, download);
      if (result.status < 200 || result.status >= 300) return;
      localUri = result.uri;
    }
    const dimensions = await Image.getSize(localUri);
    const scale = Math.min(1, 320 / Math.max(dimensions.width, dimensions.height));
    const image = await manipulateAsync(localUri, [{ resize: {
      width: Math.max(1, Math.round(dimensions.width * scale)),
      height: Math.max(1, Math.round(dimensions.height * scale)),
    } }], {
      format: SaveFormat.JPEG, compress: 0.78,
    });
    resized = image.uri;
    await FileSystem.copyAsync({ from: image.uri, to: destination });
    return destination;
  } finally {
    // The stable JPEG stays cached for queued Watch transfers and later sessions.
    if (download) await FileSystem.deleteAsync(download, { idempotent: true }).catch(() => {});
    if (resized) await FileSystem.deleteAsync(resized, { idempotent: true }).catch(() => {});
  }
}

async function cachedImage(uri: string): Promise<string | undefined> {
  const pending = preparing.get(uri);
  if (pending) return pending;
  const task = prepareImage(uri);
  preparing.set(uri, task);
  try { return await task; } finally { preparing.delete(uri); }
}

/** Queue the phone's movement artwork separately from its workout snapshot. */
export async function publishWatchWorkoutExerciseImage(exercise: WorkoutExercise): Promise<void> {
  if (typeof native?.publishExerciseImage !== 'function') return;
  let uri: string | undefined;
  try { uri = sourceUri(exercise); } catch { return; }
  if (!uri) return;
  const requestKey = `${exercise.id}:${uri}`;
  if (sent.has(requestKey)) return;
  const pending = inFlight.get(requestKey);
  if (pending) return pending;
  const task = (async () => {
    try {
      const file = await cachedImage(uri);
      if (!file) return;
      // Activation may still be settling when the workout screen first opens.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (await native?.publishExerciseImage?.(file, exercise.id)) {
          sent.add(requestKey);
          if (sent.size > 512) sent.delete(sent.values().next().value!);
          return;
        }
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 350));
      }
    } catch { /* Artwork is optional; set controls and the phone remain usable. */ }
  })();
  inFlight.set(requestKey, task);
  try { await task; } finally { inFlight.delete(requestKey); }
}
