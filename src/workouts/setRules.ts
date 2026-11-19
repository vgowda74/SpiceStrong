import { TIMED_EXERCISE_IDS } from './exercises';
import type { WorkoutExercise } from './types';

/** Added load is not a target for bodyweight, band, plank, or hip-thrust work. */
export function exerciseTracksWeight(exercise: Pick<WorkoutExercise, 'name' | 'libraryId' | 'equipment' | 'stage'>): boolean {
  if (exercise.stage !== 'strength') return false;
  const identity = `${exercise.libraryId ?? ''} ${exercise.name}`.toLowerCase();
  if (/\bhip[- ]?thrust\b/.test(identity) || /\bplank\b/.test(identity)) return false;
  const equipment = exercise.equipment.trim().toLowerCase();
  if (!equipment || /^(body ?weight|resistance band|band|exercise mat|mat|chair|bench|adjustable bench|no equipment|none|other)$/.test(equipment)) return false;
  // Recognize free-text gym equipment too (for example, a Smith machine).
  // Unknown nonempty equipment is treated as weighted so actual loads aren't
  // silently skipped when the user enters a custom machine name.
  return true;
}

/** Timed exercise targets are recorded as seconds per set instead of reps. */
export function exerciseUsesTimedSets(exercise: Pick<WorkoutExercise, 'name' | 'libraryId'>): boolean {
  return (exercise.libraryId ? TIMED_EXERCISE_IDS.has(exercise.libraryId) : false)
    || /\bplank\b/i.test(exercise.name);
}
