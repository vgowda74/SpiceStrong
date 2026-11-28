import * as Crypto from 'expo-crypto';
import type { LoggedSet, SetValues, WorkoutArea, WorkoutExercise, WorkoutPlan, WorkoutSession, WorkoutStage } from './types';
import { SUPPORTED_WORKOUT_DURATIONS, WORKOUT_INTENSITIES, WORKOUT_LOCATIONS } from './setup';
import { WORKOUT_FOCUS_PRESETS } from './muscleFocus';
import { CARDIO_TRAINING_OPTIONS, HEALTH_RESTRICTION_OPTIONS, isRecognizedCardioPreference } from './preferences';
import { WORKOUT_EQUIPMENT } from './equipmentCatalog';
import { normalizeWarmupExerciseIds } from './warmups';
import { exerciseTracksWeight, exerciseUsesTimedSets } from './setRules';
import { isWorkoutDate, isWorkoutRepeatCycle } from './calendar';
import { getMoveKitExercise } from './moveKitCatalog';
import { canStartSessionExercise, COOLDOWN_LOCK_MESSAGE, normalizeCooldownPosition } from './sessionStages';

export const STAGES: { id: WorkoutStage; label: string }[] = [
  { id: 'warmup', label: 'Warm-up' }, { id: 'strength', label: 'Strength' }, { id: 'cardio', label: 'Cardio' }, { id: 'cooldown', label: 'Cooldown' },
];
export const AREAS: { id: WorkoutArea; label: string; muscles: string[] }[] = [
  { id: 'full', label: 'Full body', muscles: ['Chest', 'Back', 'Lower back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core', 'Trapezius', 'Adductors', 'Tibialis', 'Neck'] },
  { id: 'upper', label: 'Upper body', muscles: ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Trapezius', 'Neck'] },
  { id: 'lower', label: 'Lower body', muscles: ['Quads', 'Hamstrings', 'Glutes', 'Calves', 'Hip muscles', 'Adductors', 'Tibialis'] },
  { id: 'back', label: 'Back', muscles: ['Back', 'Lower back', 'Trapezius'] },
  { id: 'core', label: 'Core', muscles: ['Core', 'Abdominals', 'Obliques', 'Lower back'] },
];
export const EQUIPMENT = [...new Set<string>([...WORKOUT_EQUIPMENT, 'Adjustable bench', 'Chair', 'Exercise mat', 'Other'])];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const BASIS_LABELS = { per_hand: 'Per hand', total: 'Total load', bodyweight: 'Bodyweight', unspecified: 'Choose load basis' } as const;
export function newId() { return Crypto.randomUUID(); }
export function emptyPlan(): WorkoutPlan {
  return { id: newId(), version: 1, name: '', area: 'full', weekdays: [], exercises: [], updatedAt: new Date().toISOString() };
}
export function newExercise(stage: WorkoutStage): WorkoutExercise {
  return { id: newId(), name: '', description: '', stage, muscle: '', equipment: 'Bodyweight', video: null, restSeconds: stage === 'strength' ? 60 : 15,
    sets: [{ id: newId(), reps: stage === 'strength' ? 10 : null, seconds: stage === 'strength' ? null : 30, weight: null, unit: 'lb', basis: 'bodyweight' }] };
}
export function readNumber(text: string): number | null {
  if (!text.trim()) return null;
  if (!/^\d+(?:[.,]\d*)?$/.test(text.trim())) return NaN;
  return Number(text.trim().replace(',', '.'));
}
export function validReference(raw: string): string {
  if (!raw.trim()) return '';
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new Error('Use a complete video link beginning with https://.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hostname === 'localhost' || !url.hostname.includes('.')) throw new Error('Use a public HTTPS video link.');
  return url.href;
}
/** Added load is not bodyweight-only; keep the stated load without guessing its basis. */
export function normalizeActualSetValues(value: SetValues): SetValues {
  return value.weight !== null && value.weight > 0 && value.basis === 'bodyweight'
    ? { ...value, basis: 'unspecified' } : value;
}
export function validateValues(input: SetValues, actual = false, requireTarget = true): void {
  const value = actual ? normalizeActualSetValues(input) : input;
  const { reps, seconds, weight } = value;
  if (reps !== null && (!Number.isInteger(reps) || reps < 1 || reps > 1000)) throw new Error('Reps must be a whole number from 1 to 1,000.');
  if (seconds !== null && (!Number.isInteger(seconds) || seconds < 1 || seconds > 7200)) throw new Error('Duration must be from 1 to 7,200 seconds.');
  if (requireTarget && reps === null && seconds === null) throw new Error('Enter repetitions or a duration for each set.');
  if (weight !== null && (!Number.isFinite(weight) || weight < 0 || weight > 2000)) throw new Error('Enter a valid weight from 0 to 2,000.');
  if (!['lb', 'kg'].includes(value.unit)) throw new Error('Choose lb or kg for the weight unit.');
  if (!Object.prototype.hasOwnProperty.call(BASIS_LABELS, value.basis)) throw new Error('This set has an unrecognized load format. Re-enter the set.');
  if (weight !== null && weight > 0 && value.basis === 'bodyweight') throw new Error('A weighted set cannot use bodyweight-only metadata. Re-enter its weight.');
}
export function validatePlan(plan: WorkoutPlan, options: { requireWeights?: boolean; requireTargets?: boolean; requireName?: boolean } = {}): WorkoutPlan {
  if (plan.hasUnknownHealthRestrictions) throw new Error('Some movement restrictions were not recognized. Return to workout setup and review them before saving.');
  if ((options.requireName !== false && !plan.name.trim()) || plan.name.length > 120) throw new Error('Give your workout a name (up to 120 characters).');
  if (plan.location !== undefined && !WORKOUT_LOCATIONS.some(option => option.value === plan.location)) throw new Error('Choose Gym or Home for your workout location.');
  if (plan.targetMinutes !== undefined && ![...SUPPORTED_WORKOUT_DURATIONS, ...(plan.workoutType === 'running' ? [20] : [])].some(minutes => minutes === plan.targetMinutes)) throw new Error('Choose a supported workout session length.');
  if (plan.intensity !== undefined && !WORKOUT_INTENSITIES.some(option => option.value === plan.intensity)) throw new Error('Choose Basic, Moderate or High intensity.');
  if (plan.workoutType !== undefined && !['strength', 'running'].includes(plan.workoutType)) throw new Error('Choose Strength Training or Running.');
  if (plan.oneTimeDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(plan.oneTimeDate)) throw new Error('Choose a valid date for this one-time workout.');
  if (plan.repeatCycle !== undefined && (!isWorkoutRepeatCycle(plan.repeatCycle) || plan.weekdays.length
    || plan.oneTimeDate !== undefined || plan.workoutType === 'running')) {
    throw new Error('This alternating workout schedule is invalid. Reopen its program before saving.');
  }
  if (plan.excludedDates !== undefined && (!Array.isArray(plan.excludedDates) || plan.excludedDates.some(date => !isWorkoutDate(date)))) {
    throw new Error('A removed workout date is invalid. Reopen your plan and try again.');
  }
  if (plan.availableEquipment !== undefined && (!Array.isArray(plan.availableEquipment) || !plan.availableEquipment.length
    || plan.availableEquipment.length > EQUIPMENT.length || plan.availableEquipment.some(item => !EQUIPMENT.includes(item)))) throw new Error('Choose the equipment available for your workout.');
  if (plan.cardioPreferences !== undefined && (!Array.isArray(plan.cardioPreferences) || plan.cardioPreferences.length > CARDIO_TRAINING_OPTIONS.length
    || plan.cardioPreferences.some(id => !isRecognizedCardioPreference(id)))) throw new Error('Choose recognized cardio preferences.');
  if (plan.healthRestrictions !== undefined && (!Array.isArray(plan.healthRestrictions) || plan.healthRestrictions.length > HEALTH_RESTRICTION_OPTIONS.length
    || plan.healthRestrictions.some(id => !HEALTH_RESTRICTION_OPTIONS.some(option => option.id === id)))) throw new Error('Review the selected movement restrictions.');
  if (!plan.exercises.length && plan.workoutType !== 'running' && !(plan.customTemplate === true && plan.targetMuscles?.length)) throw new Error('Add at least one exercise.');
  if (plan.workoutType === 'running' && (!plan.targetMinutes || plan.exercises.length)) throw new Error('Choose a session length for your running plan.');
  if (plan.running && (plan.workoutType !== 'running' || !['beginner', 'intermediate', 'advanced', 'custom'].includes(plan.running.level)
    || !Number.isInteger(plan.running.runSeconds) || plan.running.runSeconds < 15 || plan.running.runSeconds > 1800
    || !Number.isInteger(plan.running.walkSeconds) || plan.running.walkSeconds < 15 || plan.running.walkSeconds > 600
    || typeof plan.running.autoProgress !== 'boolean' || !Number.isInteger(plan.running.revision)
    || !Number.isFinite(Date.parse(plan.running.changedAt)))) throw new Error('Review the run and recovery targets.');
  if (plan.exercises.length > 100) throw new Error('Use up to 100 exercises per workout.');
  if (!AREAS.some(area => area.id === plan.area) || plan.weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6)) throw new Error('Choose valid workout days and a body focus.');
  if (plan.targetMuscles !== undefined) {
    const allowed = WORKOUT_FOCUS_PRESETS.find(preset => preset.area === plan.area)!.muscleIds;
    if (!Array.isArray(plan.targetMuscles) || !plan.targetMuscles.length || plan.targetMuscles.length > allowed.length
      || plan.targetMuscles.some(id => !allowed.includes(id))) throw new Error('Choose at least one valid muscle group for your body focus.');
  }
  const exerciseIds = new Set<string>();
  const normalizedExercises: WorkoutExercise[] = [];
  for (const exercise of plan.exercises) {
    if (exerciseIds.has(exercise.id)) throw new Error('Each exercise must have a unique identifier.');
    exerciseIds.add(exercise.id);
    if (!STAGES.some(stage => stage.id === exercise.stage)) throw new Error('Choose a workout section.');
    let normalizedExercise = exercise;
    if (exercise.warmupExerciseIds !== undefined) {
      if (exercise.stage !== 'warmup') throw new Error('Warm-up movements belong in the Warm-up section.');
      normalizedExercise = { ...exercise, name: 'Warm-up', warmupExerciseIds: normalizeWarmupExerciseIds(exercise.warmupExerciseIds) };
    }
    if (!normalizedExercise.name.trim() || normalizedExercise.name.length > 120) throw new Error('Name each exercise (up to 120 characters).');
    if (exercise.stage === 'strength' && !exercise.muscle.trim()) throw new Error(`Choose a muscle group for ${exercise.name}.`);
    if (!Number.isInteger(exercise.restSeconds) || exercise.restSeconds < 0 || exercise.restSeconds > 1800) throw new Error('Rest must be from 0 to 1,800 seconds.');
    if (!exercise.sets.length || exercise.sets.length > 20) throw new Error('Use between 1 and 20 sets per exercise.');
    if (exercise.guidedRoutine !== undefined) {
      const routine = exercise.guidedRoutine;
      const movement = exercise.libraryId?.startsWith('movekit:') ? getMoveKitExercise(exercise.libraryId) : undefined;
      const timed = exercise.sets[0];
      if (!routine || !['warmup', 'cooldown'].includes(routine.kind) || routine.kind !== exercise.stage
        || (routine.side !== undefined && routine.side !== 'left' && routine.side !== 'right')
        || !movement || movement.id !== exercise.libraryId || movement.equipment !== exercise.equipment
        || exercise.warmupExerciseIds !== undefined || exercise.sets.length !== 1
        || typeof timed.seconds !== 'number' || !Number.isInteger(timed.seconds) || timed.seconds < 1 || timed.seconds > 7200
        || timed.reps !== null || timed.weight !== null || timed.basis !== 'bodyweight'
        || exercise.restSeconds !== 0 || (timed.restSeconds !== undefined && timed.restSeconds !== 0)) {
        throw new Error('Guided warm-up and cool-down segments need one timed MoveKit movement (1 to 7,200 seconds) with no added load or between-movement rest.');
      }
    }
    if (options.requireWeights !== false && exerciseTracksWeight(exercise) && exercise.sets.some(set => set.weight === null || !Number.isFinite(set.weight) || set.weight <= 0)) {
      throw new Error(`Enter a weight greater than zero for every set of ${exercise.name}.`);
    }
    if (new Set(exercise.sets.map(set => set.id)).size !== exercise.sets.length) throw new Error('Each set must have a unique identifier.');
    exercise.sets.forEach(set => {
      const requireTarget = options.requireTargets !== false && exercise.stage === 'strength';
      validateValues(set, false, requireTarget);
      if (requireTarget && exerciseUsesTimedSets(exercise) && (set.seconds === null || set.reps !== null)) {
        throw new Error(`Enter a duration for every set of ${exercise.name}.`);
      }
      if (requireTarget && !exerciseUsesTimedSets(exercise) && (set.reps === null || set.seconds !== null)) {
        throw new Error(`Enter repetitions for every set of ${exercise.name}.`);
      }
      if (set.restSeconds !== undefined && (!Number.isFinite(set.restSeconds) || !Number.isInteger(set.restSeconds)
        || set.restSeconds < 0 || set.restSeconds > 3600)) throw new Error('Rest for each set must be from 0 to 3,600 seconds.');
    });
    if (exercise.video) validReference(exercise.video.url);
    normalizedExercises.push(normalizedExercise);
  }
  return { ...plan, name: plan.name.trim(), weekdays: [...new Set(plan.weekdays)].sort(),
    ...(plan.targetMuscles ? { targetMuscles: [...new Set(plan.targetMuscles)] } : {}),
    ...(plan.availableEquipment ? { availableEquipment: [...new Set(plan.availableEquipment)] } : {}),
    ...(plan.cardioPreferences ? { cardioPreferences: [...new Set(plan.cardioPreferences)] } : {}),
    ...(plan.healthRestrictions ? { healthRestrictions: [...new Set(plan.healthRestrictions)] } : {}),
    exercises: STAGES.flatMap(stage => normalizedExercises.filter(exercise => exercise.stage === stage.id)), updatedAt: new Date().toISOString() };
}
export function createSession(plan: WorkoutPlan): WorkoutSession {
  if (!plan.exercises.length && plan.workoutType !== 'running' && plan.customTemplate !== true) throw new Error('Add at least one exercise before starting this workout.');
  // A planned load is optional so people can start without guessing. The
  // actual load is still required when logging each weighted strength set.
  const snapshot = JSON.parse(JSON.stringify(validatePlan(plan, { requireWeights: false }))) as WorkoutPlan;
  const startedAt = new Date().toISOString();
  return normalizeCooldownPosition({ id: newId(), version: 1, plan: snapshot, startedAt, finishedAt: null, status: 'active',
    ...(plan.workoutType === 'running' ? { runningEvents: [{ id: newId(), at: Date.parse(startedAt), phase: 'run' as const }] } : {}),
    exerciseIndex: 0, setIndex: 0, results: [], notes: [], restUntil: null, restPausedSeconds: null,
    movementUntil: null, movementPausedSeconds: null, movementExerciseId: null });
}
export function isWorkoutExerciseComplete(session: WorkoutSession, exercise: WorkoutExercise): boolean {
  return !!session.completedExercises?.some(item => item.exerciseId === exercise.id)
    || exercise.sets.length > 0 && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id));
}
export function logSet(session: WorkoutSession, exerciseId: string, setId: string, values: SetValues, source: LoggedSet['source'] = 'manual'): WorkoutSession {
  const normalizedValues = normalizeActualSetValues(values);
  validateValues(normalizedValues, true);
  const exercise = session.plan.exercises.find(item => item.id === exerciseId);
  if (session.status !== 'active' || !exercise?.sets.some(set => set.id === setId)) throw new Error('This set is no longer active.');
  if (!canStartSessionExercise(session, exercise)) throw new Error(COOLDOWN_LOCK_MESSAGE);
  if (exerciseTracksWeight(exercise) && (normalizedValues.weight === null || normalizedValues.weight <= 0)) {
    throw new Error(`Enter a weight for ${exercise.name} before saving this set.`);
  }
  const entry: LoggedSet = { ...normalizedValues, exerciseId, setId, source, completedAt: new Date().toISOString() };
  return { ...session, results: [...session.results.filter(item => item.exerciseId !== exerciseId || item.setId !== setId), entry] };
}
export function secondsLeft(until: number | null, paused: number | null): number {
  return paused ?? (until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0);
}
export function clock(seconds: number): string { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }
export function formatSet(value: SetValues): string {
  const effort = [value.reps !== null ? `${value.reps} reps` : '', value.seconds !== null ? `${value.seconds}s` : ''].filter(Boolean).join(' · ');
  return `${effort}${value.weight !== null && value.weight > 0 ? ` · ${value.weight} ${value.unit}${value.basis === 'per_hand' ? ' per hand' : value.basis === 'total' ? ' total' : ''}` : value.basis === 'bodyweight' ? ' · bodyweight' : ''}`;
}
export function sessionTotals(session: WorkoutSession) {
  return { sets: session.results.length, exercises: new Set(session.results.map(row => row.exerciseId)).size,
    reps: session.results.reduce((total, row) => total + (row.reps ?? 0), 0), seconds: session.results.reduce((total, row) => total + (row.seconds ?? 0), 0) };
}
export function localDay(iso: string): string {
  const day = new Date(iso);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}
