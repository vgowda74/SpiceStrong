import { resolveMoveKitExercise } from './moveKitCompatibility';
import { MOVEKIT_POSTER_ASSETS } from './moveKitPosterAssets';
import type { WorkoutExercise } from './types';

/** Only the licensed, matching MoveKit poster is built-in exercise artwork. */
export function workoutExerciseImage(exercise: Pick<WorkoutExercise, 'name' | 'equipment' | 'libraryId'>) {
  const movement = resolveMoveKitExercise(exercise);
  return movement ? MOVEKIT_POSTER_ASSETS[movement.slug] : undefined;
}
