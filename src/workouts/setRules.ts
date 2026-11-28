import { TIMED_EXERCISE_IDS } from './exercises';
import type { WorkoutExercise } from './types';
import { getMoveKitExercise } from './moveKitCatalog';

const ADDED_LOAD_EQUIPMENT = new Set(['Dumbbells', 'Barbell', 'Kettlebell', 'Cable', 'Machine', 'Weight Plate', 'Medicine Ball', 'Sled', 'Backpack', 'Wrist Roller', 'Landmine']);

/** Added load belongs to explicit weighted variants, never an ordinary bodyweight hold. */
export function exerciseTracksWeight(exercise: Pick<WorkoutExercise, 'name' | 'libraryId' | 'equipment' | 'stage'>): boolean {
  if (exercise.stage !== 'strength') return false;
  const identity = `${exercise.libraryId ?? ''} ${exercise.name}`.toLowerCase();
  if (exercise.libraryId?.startsWith('movekit:')) {
    const template = getMoveKitExercise(exercise.libraryId);
    // These bodyweight movements use the barbell as an anchor, not added load.
    if (template?.slug === 'inverted-row' || template?.slug === 'nordic-hamstring-curl') return false;
    return !!template && template.stage === 'strength' && template.requiredEquipment.some(item => ADDED_LOAD_EQUIPMENT.has(item));
  }
  // Retain the existing behavior of old/custom plank entries. The catalog can
  // separately identify a weighted dumbbell side plank without weighing a
  // regular forearm plank merely because both names contain the same word.
  if (/\bplank\b/.test(identity)) return false;
  const equipment = exercise.equipment.trim().toLowerCase();
  if (!equipment || /^(body ?weight|resistance band|band|exercise mat|mat|chair|bench|adjustable bench|no equipment|none|other)$/.test(equipment)) return false;
  // Recognize free-text gym equipment too (for example, a Smith machine).
  // Unknown nonempty equipment is treated as weighted so actual loads aren't
  // silently skipped when the user enters a custom machine name.
  return true;
}

/** Timed exercise targets are recorded as seconds per set instead of reps. */
export function exerciseUsesTimedSets(exercise: Pick<WorkoutExercise, 'name' | 'libraryId'>): boolean {
  if (exercise.libraryId?.startsWith('movekit:')) return getMoveKitExercise(exercise.libraryId)?.timed ?? false;
  return (exercise.libraryId ? TIMED_EXERCISE_IDS.has(exercise.libraryId) : false)
    || /\bplank\b/i.test(exercise.name);
}
