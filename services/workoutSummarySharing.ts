import { Image, type ImageSourcePropType } from 'react-native';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { assertAccount } from './accountData';
import { withWorkoutReportFiles, workoutReportDirectory, pruneWorkoutReportFiles } from './workoutReportFiles';
import type { CompletedWorkoutReport } from '@/src/workouts/completedWorkoutReport';
import type { WorkoutPdfArtwork, WorkoutPdfRaster } from '@/src/workouts/completedWorkoutPdf';
import type { WorkoutExercise } from '@/src/workouts/types';
import { getMoveKitMedia } from '@/src/workouts/moveKitMedia';
import { regionalMuscleArtwork } from '@/src/workouts/muscleArtwork';

const bases = {
  front: require('@/assets/images/muscle-groups-v2/body-front.png'),
  back: require('@/assets/images/muscle-groups-v2/body-back.png'),
};
async function reportArtwork(report: CompletedWorkoutReport, exercises: readonly WorkoutExercise[], guard: () => Promise<void>): Promise<WorkoutPdfArtwork> {
  const artwork: WorkoutPdfArtwork = {};
  const prepare = async (source: ImageSourcePropType, width: number, format: 'png' | 'jpg'): Promise<WorkoutPdfRaster | undefined> => {
    await guard();
    let temporary: string | undefined;
    try {
      const asset = Image.resolveAssetSource(source);
      if (!asset?.uri) return undefined;
      const image = await manipulateAsync(asset.uri, [{ resize: { width: asset.width > 0 ? Math.min(width, asset.width) : width } }],
        { format: format === 'png' ? SaveFormat.PNG : SaveFormat.JPEG, compress: 0.88, base64: true });
      temporary = image.uri;
      return image.base64 ? { data: image.base64, format } : undefined;
    } catch { return undefined; }
    finally {
      if (temporary) try { const file = new File(temporary); if (file.exists) file.delete(); } catch { /* OS cache cleanup is best effort. */ }
      await guard();
    }
  };
  if (report.muscles.length) for (const view of ['front', 'back'] as const) {
    const image = await prepare(bases[view], 650, 'png');
    if (image) artwork[view] = image.data;
  }
  const thumbnails: Record<string, WorkoutPdfRaster> = {}, badges: Record<string, WorkoutPdfRaster> = {};
  const originalById = new Map(exercises.map(exercise => [exercise.id, exercise]));
  const prepared = new Map<string, WorkoutPdfRaster | undefined>();
  for (const entry of report.exercises) {
    if (!entry.imageKey) continue;
    const original = originalById.get(entry.imageKey);
    if (original) {
      // Match the app: a user-selected image takes precedence over the exact
      // saved MoveKit identity. Only a resized thumbnail enters the PDF.
      const media = !original.imageUri ? getMoveKitMedia(original) : undefined;
      const source = original.imageUri ? { uri: original.imageUri } : media?.poster;
      const key = original.imageUri ? `custom:${original.imageUri}` : media ? `movekit:${media.slug}` : undefined;
      if (source && key) {
        if (!prepared.has(key)) prepared.set(key, await prepare(source, 360, 'jpg'));
        const image = prepared.get(key);
        if (image) thumbnails[entry.imageKey] = image;
      }
    }
    if (entry.muscleKey && !badges[entry.muscleKey]) {
      const source = regionalMuscleArtwork(entry.muscleKey) ?? (entry.muscleKey === 'full_body' ? bases.front : undefined);
      const image = source ? await prepare(source, 100, 'png') : undefined;
      if (image) badges[entry.muscleKey] = image;
    }
  }
  return { ...artwork, exerciseThumbnails: thumbnails, muscleBadges: badges };
}

/** Invoked only by the explicit Share PDF button; generation stays on device. */
export async function shareCompletedWorkoutPdf(owner: string, report: CompletedWorkoutReport, isCurrent: () => boolean, exercises: readonly WorkoutExercise[]): Promise<void> {
  return withWorkoutReportFiles(async () => {
    const guard = async () => {
      if (!isCurrent()) throw new Error('Reopen the workout before sharing it.');
      await assertAccount(owner);
      if (!isCurrent()) throw new Error('Reopen the workout before sharing it.');
    };
    await guard();
    if (!await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
    const artwork = await reportArtwork(report, exercises, guard);
    await guard();
    const { renderCompletedWorkoutPdf } = await import('@/src/workouts/completedWorkoutPdf');
    const bytes = await renderCompletedWorkoutPdf(report, artwork);
    await guard();
    const directory = workoutReportDirectory();
    pruneWorkoutReportFiles(directory);
    const title = report.title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 48) || 'workout';
    const file = new File(directory, `SpiceStrong-${title}-${randomUUID().slice(0, 8)}.pdf`);
    let shared = false;
    try {
      file.create({ overwrite: false }); file.write(bytes);
      await guard();
      await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Share workout PDF' });
      shared = true;
      // Retain a bounded cache so an Android recipient can finish reading after
      // its chooser closes. Account changes clear it through the same queue.
    } finally { if (!shared) try { if (file.exists) file.delete(); } catch { /* Retired cache files are cleared on account transitions. */ } }
  });
}
