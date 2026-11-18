import { TIMED_EXERCISE_IDS } from './exercises';
import type { WorkoutExercise } from './types';

/** Added load is not a target for bodyweight, band, plank, or hip-thrust work. */
export function exerciseTracksWeight(exercise: Pick<WorkoutExercise, 'name' | 'libraryId' | 'equipment' | 'stage'>): boolean {
  if (exercise.stage !== 'strength') return false;
  const identity = `${exercise.libraryId ?? ''} ${exercise.name}`.toLowerCase();
  if (/\bhip[- ]?thrust\b/.test(identity) || /\bplank\b/.test(identity)) return false;
  return ['dumbbells', 'kettlebell', 'barbell', 'cable', 'machine'].includes(exercise.equipment.trim().toLowerCase());
}

/** Timed exercise targets are recorded as seconds per set instead of reps. */
export function exerciseUsesTimedSets(exercise: Pick<WorkoutExercise, 'name' | 'libraryId'>): boolean {
  return (exercise.libraryId ? TIMED_EXERCISE_IDS.has(exercise.libraryId) : false)
    || /\bplank\b/i.test(exercise.name);
}
