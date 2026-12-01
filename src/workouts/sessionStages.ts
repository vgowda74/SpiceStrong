import { MUSCLE_FOCUS_OPTIONS } from './muscleFocus';
import type { WorkoutExercise, WorkoutSession } from './types';

export const COOLDOWN_LOCK_MESSAGE = 'Complete all selected strength exercises before starting cooldown.';

/** Navigation/Watch completion markers, including skips, are not logged sets. */
export function isStrengthExerciseComplete(session: WorkoutSession, exercise: WorkoutExercise): boolean {
  if (session.plan.customTemplate && session.completedExercises?.some(row => row.exerciseId === exercise.id && !row.skipped)) return true;
  return exercise.stage === 'strength' && exercise.sets.length > 0
    && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id));
}

export function isSessionExerciseComplete(session: WorkoutSession, exercise: WorkoutExercise): boolean {
  return exercise.stage === 'strength' ? isStrengthExerciseComplete(session, exercise)
    : !!session.completedExercises?.some(row => row.exerciseId === exercise.id)
      || exercise.sets.length > 0 && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id));
}

/** A blank template's selected, still-empty muscle slots are work left to add. */
export function canStartCooldown(session: WorkoutSession): boolean {
  const strength = session.plan.exercises.filter(exercise => exercise.stage === 'strength');
  if (strength.some(exercise => !isStrengthExerciseComplete(session, exercise))) return false;
  return session.plan.customTemplate !== true || !(session.plan.targetMuscles ?? []).some(id => {
    const choice = MUSCLE_FOCUS_OPTIONS.find(option => option.id === id);
    return !choice || !strength.some(exercise => (choice.muscles as readonly string[]).includes(exercise.muscle));
  });
}

export function canStartSessionExercise(session: WorkoutSession, exercise: WorkoutExercise): boolean {
  return exercise.stage !== 'cooldown' || canStartCooldown(session);
}

/** Prefer forward navigation; an unfinished strength slot before the cursor
 * must be resumed instead of entering cooldown after an explicit skip/restore.
 */
export function nextSessionExerciseIndex(session: WorkoutSession, afterIndex = -1): number {
  const eligible = (exercise: WorkoutExercise) => !isSessionExerciseComplete(session, exercise)
    && canStartSessionExercise(session, exercise);
  const forward = session.plan.exercises.findIndex((exercise, index) => index > afterIndex && eligible(exercise));
  return forward >= 0 ? forward : session.plan.exercises.findIndex(exercise => exercise.stage === 'strength' && eligible(exercise));
}

/** Older sessions may already point at a now-locked cooldown. Stop its timer
 * and return to strength (or the blank-template choices) without completing it.
 */
export function normalizeCooldownPosition(session: WorkoutSession): WorkoutSession {
  const current = session.plan.exercises[session.exerciseIndex];
  if (session.status !== 'active' || current?.stage !== 'cooldown' || canStartCooldown(session)) return session;
  const index = nextSessionExerciseIndex(session);
  const next = index >= 0 ? session.plan.exercises[index] : undefined;
  const setIndex = next?.stage === 'strength'
    ? Math.max(0, next.sets.findIndex(set => !session.results.some(row => row.exerciseId === next.id && row.setId === set.id))) : 0;
  return { ...session, exerciseIndex: index >= 0 ? index : session.plan.exercises.length, setIndex,
    restUntil: null, restPausedSeconds: null, movementUntil: null, movementPausedSeconds: null, movementExerciseId: null };
}

/** Shared persistence/mutation boundary, including non-guided cooldown slots. */
export function assertCooldownEntry(session: WorkoutSession): void {
  const exercise = session.plan.exercises[session.exerciseIndex];
  if (session.status === 'active' && exercise?.stage === 'cooldown' && !canStartCooldown(session)) {
    throw new Error(COOLDOWN_LOCK_MESSAGE);
  }
}
