import { canonicalMoveKitEquipment, getMoveKitExercise } from './moveKitCatalog';
import { GUIDED_ROUTINE_BOUNDARY_REST_SECONDS } from './guidedRoutineSelection';
import type { WorkoutExercise, WorkoutSession } from './types';
import { canStartSessionExercise, nextSessionExerciseIndex } from './sessionStages';

const MAX_DATE_MS = 8_640_000_000_000_000;

function validNow(now: number): boolean {
  return Number.isSafeInteger(now) && now >= 0 && now < MAX_DATE_MS - 7_200_000;
}
function validDeadline(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value < MAX_DATE_MS;
}
function isComplete(session: WorkoutSession, exercise: WorkoutExercise): boolean {
  return !!session.completedExercises?.some(row => row.exerciseId === exercise.id)
    || exercise.sets.length > 0 && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id));
}
function hasBlockingRest(session: WorkoutSession, now: number): boolean {
  return session.restPausedSeconds != null && session.restPausedSeconds !== 0
    || session.restUntil != null && (!validDeadline(session.restUntil) || session.restUntil > now);
}

/** Explicit guided slots with validated saved durations only; ordinary timed exercises stay manual.
 * A reviewed Mobility demo may be assigned to cooldown, so vendor stage/timed
 * classification is deliberately not used as proof of the prescribed routine.
 */
export function getGuidedMovementSeconds(exercise: WorkoutExercise): number | null {
  const metadata = exercise.guidedRoutine;
  if (!metadata || (metadata.kind !== 'warmup' && metadata.kind !== 'cooldown') || exercise.stage !== metadata.kind
    || (metadata.side !== undefined && metadata.side !== 'left' && metadata.side !== 'right')
    || typeof exercise.id !== 'string' || !exercise.id.trim() || typeof exercise.equipment !== 'string'
    || typeof exercise.libraryId !== 'string' || !exercise.libraryId.startsWith('movekit:') || exercise.video?.source === 'external'
    || !Array.isArray(exercise.sets) || exercise.sets.length !== 1 || exercise.restSeconds !== 0) return null;
  const record = getMoveKitExercise(exercise.libraryId);
  if (!record || record.id !== exercise.libraryId
    || record.equipment.toLowerCase() !== canonicalMoveKitEquipment(exercise.equipment).toLowerCase()) return null;
  const set = exercise.sets[0];
  if (!set || typeof set.id !== 'string' || !set.id.trim() || typeof set.seconds !== 'number'
    || !Number.isInteger(set.seconds) || set.seconds < 1 || set.seconds > 7200 || set.reps !== null || set.weight !== null
    || set.basis !== 'bodyweight' || (set.unit !== 'lb' && set.unit !== 'kg') || (set.restSeconds ?? 0) !== 0) return null;
  return set.seconds;
}

function currentGuidedExercise(session: WorkoutSession, exerciseId: string, now: number): WorkoutExercise | null {
  if (!validNow(now) || session.status !== 'active' || session.finishedAt !== null
    || !Number.isInteger(session.exerciseIndex) || session.exerciseIndex < 0 || session.setIndex !== 0) return null;
  const exercise = session.plan.exercises[session.exerciseIndex];
  if (!exercise || !exerciseId || exercise.id !== exerciseId || getGuidedMovementSeconds(exercise) === null
    || !canStartSessionExercise(session, exercise)
    || isComplete(session, exercise) || session.plan.exercises.filter(item => item.id === exerciseId).length !== 1) return null;
  return exercise;
}

/** Start or resume the CURRENT movement. A preceding exercise's paused time is
 * never transferred to another slot, and an existing deadline is never reset.
 */
export function startGuidedMovement(current: WorkoutSession, exerciseId: string, now = Date.now()): WorkoutSession {
  const exercise = currentGuidedExercise(current, exerciseId, now);
  if (!exercise || hasBlockingRest(current, now)) return current;
  const target = getGuidedMovementSeconds(exercise)!;
  const ownsTimer = current.movementExerciseId === exerciseId;
  let seconds = target;
  if (ownsTimer) {
    if (current.movementUntil != null) return current;
    if (current.movementPausedSeconds != null) {
      const paused = current.movementPausedSeconds;
      if (!Number.isInteger(paused) || paused < 1 || paused > target) return current;
      seconds = paused;
    }
  }
  return { ...current, movementExerciseId: exerciseId, movementUntil: now + seconds * 1000, movementPausedSeconds: null,
    restUntil: null, restPausedSeconds: null };
}

/** Pause keeps at least one second, so a delayed/background pause cannot turn
 * an expired callback into an automatically completed movement on resume.
 */
export function pauseGuidedMovement(current: WorkoutSession, exerciseId: string, now = Date.now()): WorkoutSession {
  const exercise = currentGuidedExercise(current, exerciseId, now);
  if (!exercise || current.movementExerciseId !== exerciseId || current.movementPausedSeconds != null
    || !validDeadline(current.movementUntil)) return current;
  const target = getGuidedMovementSeconds(exercise)!;
  const remaining = Math.max(1, Math.min(target, Math.ceil((current.movementUntil - now) / 1000)));
  return { ...current, movementUntil: null, movementPausedSeconds: remaining };
}

/** Complete only an elapsed, owned guided timer. This never invents actual reps,
 * load or logged sets and never marks a strength/cardio exercise complete.
 * The caller starts the next movement once its page is visible and active.
 */
export function advanceGuidedMovement(current: WorkoutSession, exerciseId: string, now = Date.now()): WorkoutSession {
  const exercise = currentGuidedExercise(current, exerciseId, now);
  if (!exercise || current.movementExerciseId !== exerciseId || current.movementPausedSeconds != null
    || !validDeadline(current.movementUntil) || current.movementUntil > now || hasBlockingRest(current, now)) return current;
  return leaveGuidedMovement(current, exercise, now, false);
}

/** Skip only this guided slot, including a paused or not-yet-started slot.
 * The explicit marker survives resume without claiming any performed duration.
 */
export function skipGuidedMovement(current: WorkoutSession, exerciseId: string, now = Date.now()): WorkoutSession {
  const exercise = currentGuidedExercise(current, exerciseId, now);
  if (!exercise || hasBlockingRest(current, now)
    || current.movementExerciseId != null && current.movementExerciseId !== exerciseId) return current;
  return leaveGuidedMovement(current, exercise, now, true);
}

function leaveGuidedMovement(current: WorkoutSession, exercise: WorkoutExercise, now: number, skipped: boolean): WorkoutSession {
  const completedAt = new Date(now).toISOString();
  const completedExercises = [...(current.completedExercises ?? []), { exerciseId: exercise.id, completedAt, ...(skipped ? { skipped: true as const } : {}) }];
  const nextIndex = nextSessionExerciseIndex({ ...current, completedExercises }, current.exerciseIndex);
  const nextExercise = nextIndex >= 0 ? current.plan.exercises[nextIndex] : undefined;
  const boundaryRest = exercise.guidedRoutine!.kind === 'warmup'
    && (nextExercise?.stage === 'strength' || nextExercise?.stage === 'cardio')
    ? GUIDED_ROUTINE_BOUNDARY_REST_SECONDS : 0;
  return { ...current, completedExercises,
    exerciseIndex: nextIndex >= 0 ? nextIndex : current.plan.exercises.length, setIndex: 0,
    movementExerciseId: null, movementUntil: null, movementPausedSeconds: null,
    restUntil: boundaryRest > 0 ? now + boundaryRest * 1000 : null, restPausedSeconds: null };
}
