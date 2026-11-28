import { parseWorkoutPreferences } from './preferences';
import { applyExerciseSwap, getSwapOptions, normalizeSwapEquipment, type ExerciseSwapTargets } from './swaps';
import type { WorkoutExercise, WorkoutSession } from './types';

export interface SessionSwapPosition {
  sessionId: string;
  exerciseId: string;
  setId: string;
}

function currentUnstartedStrength(session: WorkoutSession): WorkoutExercise | null {
  if (session.status !== 'active' || session.finishedAt !== null || session.plan.workoutType === 'running'
    || session.plan.hasUnknownHealthRestrictions
    || parseWorkoutPreferences(undefined, session.plan.healthRestrictions).hasUnknownHealthRestrictions
    || !Number.isInteger(session.exerciseIndex) || session.exerciseIndex < 0 || session.setIndex !== 0
    || session.restUntil !== null || session.restPausedSeconds !== null) return null;
  const exercise = session.plan.exercises[session.exerciseIndex];
  if (!exercise || exercise.stage !== 'strength' || exercise.guidedRoutine !== undefined
    || !exercise.id || session.plan.exercises.filter(item => item.id === exercise.id).length !== 1
    || !exercise.sets.length || exercise.sets.length > 20
    || exercise.sets.some(set => !set.id) || new Set(exercise.sets.map(set => set.id)).size !== exercise.sets.length
    || session.results.some(row => row.exerciseId === exercise.id)
    || session.completedSets?.some(row => row.exerciseId === exercise.id)
    || session.completedExercises?.some(row => row.exerciseId === exercise.id)
    || session.notes.some(row => row.exerciseId === exercise.id)) return null;
  return exercise;
}

/** A started exercise keeps its identity so its recorded sets remain visible. */
export function canSwapCurrentSessionExercise(session: WorkoutSession): boolean {
  // The picker explains an empty shortlist; availability is rechecked when
  // applying a choice, separately from whether recorded work may be replaced.
  return currentUnstartedStrength(session) !== null;
}

/** Apply to the freshly read active session while its caller owns the save lock.
 * Only the session snapshot changes; this helper never updates a recurring plan.
 */
export function swapCurrentSessionExercise(
  active: WorkoutSession,
  expected: SessionSwapPosition,
  templateId: string,
  selectedEquipment?: readonly string[],
  reviewedTargets?: ExerciseSwapTargets,
): WorkoutSession {
  const exercise = currentUnstartedStrength(active);
  if (!exercise || active.id !== expected.sessionId || exercise.id !== expected.exerciseId
    || exercise.sets[0].id !== expected.setId) {
    throw new Error('This exercise has started or changed. Close the swap and continue with your current workout.');
  }
  const canChooseEquipment = active.plan.customTemplate === true || active.plan.availableEquipment === undefined;
  if (canChooseEquipment && selectedEquipment === undefined) throw new Error('Choose your available equipment before swapping this exercise.');
  if (selectedEquipment !== undefined && !Array.isArray(selectedEquipment)) throw new Error('Review the selected workout equipment.');
  const availableEquipment = normalizeSwapEquipment(canChooseEquipment ? selectedEquipment! : active.plan.availableEquipment!);
  if (!canChooseEquipment && selectedEquipment !== undefined
    && normalizeSwapEquipment(selectedEquipment).some(item => !availableEquipment.includes(item))) {
    throw new Error('The workout equipment changed. Reopen Swap to use the current selection.');
  }
  if (!getSwapOptions(exercise, availableEquipment, active.plan.healthRestrictions)
    .some(option => option.id === templateId)) {
    throw new Error('Choose an alternative that matches this muscle group, your equipment and movement restrictions.');
  }
  const replacement = applyExerciseSwap(exercise, templateId, availableEquipment, active.plan.healthRestrictions, reviewedTargets);
  const existingExerciseIds = new Set(active.plan.exercises.map(item => item.id));
  const existingSetIds = new Set(active.plan.exercises.flatMap(item => item.sets.map(set => set.id)));
  if (existingExerciseIds.has(replacement.id) || new Set(replacement.sets.map(set => set.id)).size !== replacement.sets.length
    || replacement.sets.some(set => existingSetIds.has(set.id))) {
    throw new Error('Could not create a new exercise identity. Please choose the alternative again.');
  }
  return { ...active, plan: { ...active.plan,
    availableEquipment,
    exercises: active.plan.exercises.map((item, index) => index === active.exerciseIndex ? replacement : item) },
    setIndex: 0, restUntil: null, restPausedSeconds: null,
    movementExerciseId: null, movementUntil: null, movementPausedSeconds: null };
}
