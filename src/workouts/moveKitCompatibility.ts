import type { WorkoutExercise } from './types';
import { canonicalMoveKitEquipment, findMoveKitExercisesByName, getMoveKitExercise, type MoveKitExercise } from './moveKitCatalog';
import { LEGACY_EXERCISE_TEMPLATES } from './legacyExercises';

const sameEquipment = (exercise: MoveKitExercise, equipment: string) =>
  exercise.equipment.toLowerCase() === canonicalMoveKitEquipment(equipment).toLowerCase();

/** Reviewed identity aliases only. These never rewrite saved workout records. */
const LEGACY_ALIASES: Readonly<Record<string, { slug: string; equipment: string }>> = {
  squat: { slug: 'bodyweight-squat', equipment: 'Bodyweight' },
  'goblet-squat': { slug: 'dumbbell-goblet-squat', equipment: 'Dumbbells' },
  lunge: { slug: 'forward-lunge', equipment: 'Bodyweight' },
  'bench-press': { slug: 'dumbbell-bench-press', equipment: 'Dumbbells' },
  'shoulder-press': { slug: 'standing-dumbbell-overhead-press', equipment: 'Dumbbells' },
  'lateral-raise': { slug: 'dumbbell-lateral-raise', equipment: 'Dumbbells' },
  'biceps-curl': { slug: 'dumbbell-curl', equipment: 'Dumbbells' },
  'wrist-curl': { slug: 'dumbbell-wrist-curl', equipment: 'Dumbbells' },
  plank: { slug: 'front-plank', equipment: 'Bodyweight' },
  'side-plank': { slug: 'elbow-side-plank', equipment: 'Bodyweight' },
  'band-biceps-curl': { slug: 'band-curl', equipment: 'Resistance band' },
  'barbell-curl': { slug: 'barbell-curl', equipment: 'Barbell' },
  'reverse-barbell-curl': { slug: 'reverse-grip-barbell-curl', equipment: 'Barbell' },
  'barbell-row': { slug: 'barbell-bent-over-row', equipment: 'Barbell' },
  'band-rdl': { slug: 'band-romanian-deadlift', equipment: 'Resistance band' },
  'barbell-rdl': { slug: 'barbell-romanian-deadlift', equipment: 'Barbell' },
  'kettlebell-rdl': { slug: 'kettlebell-romanian-deadlift', equipment: 'Kettlebell' },
  'reverse-lunge': { slug: 'bodyweight-reverse-lunge', equipment: 'Bodyweight' },
  'knee-push-up': { slug: 'bodyweight-knee-push-ups', equipment: 'Bodyweight' },
  'triceps-kickback': { slug: 'dumbbell-tricep-kickback', equipment: 'Dumbbells' },
  'band-triceps-kickback': { slug: 'band-tricep-kickbacks', equipment: 'Resistance band' },
  'dumbbell-single-leg-rdl': { slug: 'single-leg-dumbbell-romanian-deadlift', equipment: 'Dumbbells' },
  'incline-dumbbell-bench-press': { slug: 'dumbbell-incline-bench-press', equipment: 'Dumbbells' },
};
const UNRESOLVED_LEGACY_VARIANTS = new Set(['row', 'romanian-deadlift', 'kettlebell-row', 'seated-calf-raise']);

/** Resolve identity and equipment; ambiguous variants stay without an attached demo. */
export function resolveMoveKitExercise(exercise: Pick<WorkoutExercise, 'name' | 'equipment' | 'libraryId'>): MoveKitExercise | undefined {
  if (exercise.libraryId?.startsWith('movekit:')) {
    const direct = getMoveKitExercise(exercise.libraryId);
    return direct && sameEquipment(direct, exercise.equipment) ? direct : undefined;
  }
  if (exercise.libraryId && UNRESOLVED_LEGACY_VARIANTS.has(exercise.libraryId)) return undefined;
  const alias = exercise.libraryId && Object.prototype.hasOwnProperty.call(LEGACY_ALIASES, exercise.libraryId)
    ? LEGACY_ALIASES[exercise.libraryId] : undefined;
  if (alias) {
    if (canonicalMoveKitEquipment(exercise.equipment).toLowerCase() !== alias.equipment.toLowerCase()) return undefined;
    const exact = getMoveKitExercise(alias.slug);
    return exact && sameEquipment(exact, exercise.equipment) ? exact : undefined;
  }
  const legacy = exercise.libraryId ? LEGACY_EXERCISE_TEMPLATES.find(item => item.id === exercise.libraryId) : undefined;
  if (legacy && legacy.name.trim().toLowerCase() !== exercise.name.trim().toLowerCase()) return undefined;
  const candidates = findMoveKitExercisesByName(exercise.name).filter(item => sameEquipment(item, exercise.equipment));
  return candidates.length === 1 ? candidates[0] : undefined;
}
