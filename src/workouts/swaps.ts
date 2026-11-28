import { newId, validateValues } from './domain';
import { EXERCISE_TEMPLATES, TIMED_EXERCISE_IDS } from './exercises';
import { exerciseTracksWeight } from './setRules';
import { avoidedMovementTags, getMovementProfile, movementProfileAllows, parseWorkoutPreferences, type HealthRestrictionId } from './preferences';
import { canonicalMoveKitEquipment, canonicalMoveKitMuscle } from './moveKitCatalog';
import { resolveMoveKitExercise } from './moveKitCompatibility';
import { normalizeWorkoutEquipment, RECOGNIZED_WORKOUT_EQUIPMENT } from './equipmentCatalog';
import type { PlannedSet, WorkoutExercise } from './types';

export type ExerciseSwapOption = (typeof EXERCISE_TEMPLATES)[number];
export type ExerciseSwapTargets = Pick<WorkoutExercise, 'sets' | 'restSeconds'>;
export const ALL_SWAP_EQUIPMENT = 'all';

const TIMED_TEMPLATES = TIMED_EXERCISE_IDS;
const identityName = (name: string) => name.trim().toLocaleLowerCase().replace(/[\s_-]+/g, ' ');
const muscleKey = (muscle: string) => {
  const name = identityName(muscle);
  return ['obliques', 'abdominals', 'abs'].includes(name) ? 'core'
    : name === 'quadriceps' ? 'quads' : identityName(canonicalMoveKitMuscle(muscle));
};
const equipmentKey = (equipment: string) => equipment.trim().toLowerCase() === 'adjustable bench'
  ? 'bench' : canonicalMoveKitEquipment(equipment).toLowerCase();

/** Bodyweight is always available; support hardware is never implied by it. */
export function normalizeSwapEquipment(equipment: readonly string[]): string[] {
  const recognized = Array.isArray(equipment) ? equipment.filter((item): item is string => typeof item === 'string')
    .map(value => RECOGNIZED_WORKOUT_EQUIPMENT.find(item => equipmentKey(item) === equipmentKey(value)) ?? value) : [];
  return [...new Set(['Bodyweight', ...normalizeWorkoutEquipment(recognized)])];
}

/** Legacy plans expose only equipment already required by the current movement. */
function availableEquipmentKeys(exercise: WorkoutExercise, equipment: readonly string[] | undefined): ReadonlySet<string> {
  if (equipment !== undefined) return new Set(normalizeSwapEquipment(equipment).map(equipmentKey));
  const exact = resolveMoveKitExercise(exercise);
  return new Set(['Bodyweight', exercise.equipment, ...(exact?.requiredEquipment ?? []),
    ...(getMovementProfile(exercise.libraryId)?.requiredEquipment ?? [])].map(equipmentKey));
}

/**
 * Return catalog strength identities for this exact primary muscle.
 * An absent equipment selection permits only the current movement's known kit;
 * an explicit empty list permits only support-free Bodyweight choices.
 * Unknown restrictions fail closed.
 */
export function getSwapOptions(
  exercise: WorkoutExercise,
  availableEquipment?: readonly string[],
  healthRestrictions?: readonly HealthRestrictionId[],
  equipmentFilter: string = ALL_SWAP_EQUIPMENT,
): ExerciseSwapOption[] {
  if (exercise.stage !== 'strength') return [];
  const preferences = parseWorkoutPreferences(undefined, healthRestrictions);
  if (preferences.hasUnknownHealthRestrictions) return [];
  const avoided = avoidedMovementTags(preferences.healthRestrictions);
  const equipment = availableEquipmentKeys(exercise, availableEquipment);
  if (!equipment.size) return [];
  const currentIdentity = resolveMoveKitExercise(exercise)?.id;
  const muscle = muscleKey(exercise.muscle);
  return EXERCISE_TEMPLATES.filter(template => {
    if (!template.primaryMuscles.some(primary => muscleKey(primary) === muscle)
      || template.id === exercise.libraryId || template.id === currentIdentity
      || identityName(template.name) === identityName(exercise.name)) return false;
    if (equipmentFilter !== ALL_SWAP_EQUIPMENT && equipmentKey(template.equipment) !== equipmentKey(equipmentFilter)) return false;
    const profile = getMovementProfile(template.id);
    if (!movementProfileAllows(profile, avoided)) return false;
    const required = [template.equipment, ...template.requiredEquipment, ...(profile?.requiredEquipment ?? [])];
    return required.every(item => equipment.has(equipmentKey(item)));
  });
}

/** Equipment chips come from eligible alternatives, never from a second catalog. */
export function getSwapEquipmentChoices(
  exercise: WorkoutExercise,
  availableEquipment?: readonly string[],
  healthRestrictions?: readonly HealthRestrictionId[],
): string[] {
  return [ALL_SWAP_EQUIPMENT, ...new Set(getSwapOptions(exercise, availableEquipment, healthRestrictions).map(template => template.equipment))];
}

/**
 * Replace an exercise with a different catalog identity in the same muscle
 * group. Callers choose from getSwapOptions with the plan's current filters.
 * New IDs keep old session results tied to the old exercise. Loads and video
 * references never carry over to a different movement.
 *
 * Moving between repetition-based and hold-based exercises uses editable
 * starting targets (10 reps / 20 seconds), never a reps-to-seconds conversion.
 */
export function applyExerciseSwap(
  exercise: WorkoutExercise,
  templateId: string,
  availableEquipment?: readonly string[],
  healthRestrictions?: readonly HealthRestrictionId[],
  reviewedTargets?: ExerciseSwapTargets,
): WorkoutExercise {
  const template = getSwapOptions(exercise, availableEquipment, healthRestrictions).find(candidate => candidate.id === templateId);
  if (!template) throw new Error('Choose an alternative that matches this muscle, your equipment and movement restrictions.');
  if (reviewedTargets !== undefined && (!reviewedTargets || typeof reviewedTargets !== 'object')) {
    throw new Error('Review the replacement sets before saving.');
  }
  const targetSets = reviewedTargets === undefined ? exercise.sets : reviewedTargets.sets;
  const restSeconds = reviewedTargets === undefined ? exercise.restSeconds : reviewedTargets.restSeconds;
  if (!Array.isArray(targetSets) || !targetSets.length || targetSets.length > 20) throw new Error('Use between 1 and 20 sets per exercise.');
  if (!Number.isInteger(restSeconds) || restSeconds < 0 || restSeconds > 1800) {
    throw new Error('Rest must be from 0 to 1,800 seconds.');
  }
  const timed = TIMED_TEMPLATES.has(template.id);
  const usesLoad = exerciseTracksWeight({ ...exercise, libraryId: template.id, name: template.name, equipment: template.equipment });
  const sets = targetSets.map((set): PlannedSet => {
    if (!set || typeof set !== 'object') throw new Error('Review every replacement set before saving.');
    if (set.restSeconds !== undefined && (!Number.isInteger(set.restSeconds) || set.restSeconds < 0 || set.restSeconds > 3600)) {
      throw new Error('Rest for each set must be from 0 to 3,600 seconds.');
    }
    const validReps = set.reps !== null && Number.isInteger(set.reps) && set.reps >= 1 && set.reps <= 1000;
    const validSeconds = set.seconds !== null && Number.isInteger(set.seconds) && set.seconds >= 1 && set.seconds <= 7200;
    if (reviewedTargets !== undefined) {
      validateValues(set);
      if (timed ? !validSeconds || set.reps !== null : !validReps || set.seconds !== null) {
        throw new Error(timed ? 'Enter a duration for every replacement set.' : 'Enter repetitions for every replacement set.');
      }
      if (!usesLoad && (set.weight !== null || set.basis !== 'bodyweight')) {
        throw new Error('This demonstration uses bodyweight without added load.');
      }
      if (usesLoad && set.basis === 'bodyweight') throw new Error('Choose a load format for this weighted exercise.');
    }
    const next: PlannedSet = {
      id: newId(), reps: timed ? null : validReps ? set.reps : 10,
      seconds: timed ? validSeconds ? set.seconds : 20 : null,
      weight: reviewedTargets === undefined ? null : set.weight, unit: set.unit,
      basis: reviewedTargets === undefined ? usesLoad ? 'unspecified' : 'bodyweight' : set.basis,
      ...(set.restSeconds !== undefined ? { restSeconds: set.restSeconds } : {}),
    };
    validateValues(next);
    return next;
  });
  return {
    id: newId(), libraryId: template.id, name: template.name, stage: 'strength',
    muscle: template.primaryMuscles.find(primary => muscleKey(primary) === muscleKey(exercise.muscle))!, equipment: template.equipment,
    description: 'description' in template ? template.description : '',
    video: null, restSeconds, sets,
  };
}
