import type { WorkoutExercise } from './types';
import { resolveMoveKitExercise } from './moveKitCompatibility';
import { MOVEKIT_POSTER_ASSETS } from './moveKitPosterAssets';

/** Neutral studio canvas, intentionally independent of the app's selected theme. */
export const MOVEKIT_VIDEO_BACKGROUND = '#ECECE9';

/** Posters are bundled; videos are resolved on demand from this exact vendor identity. */
export function getMoveKitMedia(exercise: Pick<WorkoutExercise, 'name' | 'equipment' | 'libraryId'>) {
  const match = resolveMoveKitExercise(exercise);
  if (!match) return undefined;
  return {
    slug: match.slug,
    name: match.name,
    poster: MOVEKIT_POSTER_ASSETS[match.slug],
    videoFile: match.videoFile,
    backgroundColor: MOVEKIT_VIDEO_BACKGROUND,
  } as const;
}
