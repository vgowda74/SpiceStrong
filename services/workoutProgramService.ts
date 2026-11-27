import { assertAccount, readRecord, saveRecords } from './accountData';
import { getWorkoutPlans } from './workoutPlannerService';
import { supabase } from './supabase';
import { validatePlan } from '@/src/workouts/domain';
import { normalizeWorkoutEquipment } from '@/src/workouts/equipmentCatalog';
import { selectGuidedRoutine, GUIDED_ROUTINE_SLOT_SECONDS, type GuidedRoutineKind, type GuidedRoutineSlot } from '@/src/workouts/guidedRoutineSelection';
import { getMoveKitExercise } from '@/src/workouts/moveKitCatalog';
import { resolveMoveKitExercise } from '@/src/workouts/moveKitCompatibility';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import { avoidedMovementTags, getMovementProfile, movementProfileAllows, parseWorkoutPreferences, type HealthRestrictionId } from '@/src/workouts/preferences';
import { getWorkoutProgram, type WorkoutProgram } from '@/src/workouts/programs';
import type { WorkoutExercise, WorkoutPlan } from '@/src/workouts/types';

/** Existing strength-editor default, not a rest prescription from the program. */
const DEFAULT_REST_SECONDS = 60;
const GUIDED_SLOT_LIMIT = 10;

export interface WorkoutProgramPlanOptions {
  healthRestrictions?: readonly HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
}

export function workoutProgramPlanId(programId: string, routineId: string): string {
  return `program:${programId}:${routineId}`;
}

function guidedMovement(kind: GuidedRoutineKind, slot: GuidedRoutineSlot, planId: string, index: number): WorkoutExercise {
  const { exercise, side } = slot;
  const id = `${planId}:${kind}:${index}`;
  return {
    id, libraryId: exercise.id,
    name: side ? `${exercise.name} (${side} side)` : exercise.name,
    description: `${exercise.shortDescription}${side ? ` Use your ${side} side for this segment.` : ''}`,
    stage: kind, muscle: exercise.muscle, equipment: exercise.equipment, video: null,
    guidedRoutine: { kind, ...(side ? { side } : {}) }, restSeconds: 0,
    sets: [{ id: `${id}:set`, reps: null, seconds: GUIDED_ROUTINE_SLOT_SECONDS, weight: null, unit: 'lb', basis: 'bodyweight', restSeconds: 0 }],
  };
}

/** Materialize the exact program identity; do not substitute missing variants. */
export function createRoutinePlan(program: WorkoutProgram, routineId: string, weekday: number, options: WorkoutProgramPlanOptions = {}): WorkoutPlan {
  const routine = program.routines.find(item => item.id === routineId);
  if (!routine) throw new Error('This program routine is unavailable.');
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new Error('Choose a valid day for this routine.');
  const preferences = parseWorkoutPreferences(undefined, options.healthRestrictions);
  if (options.hasUnknownHealthRestrictions || preferences.hasUnknownHealthRestrictions) {
    throw new Error('Review your saved movement restrictions before adding this program.');
  }
  const avoidedTags = avoidedMovementTags(preferences.healthRestrictions);
  const id = workoutProgramPlanId(program.id, routine.id);
  const templates = routine.exercises.map(specification => {
    const template = getMoveKitExercise(specification.libraryId);
    if (!template || template.stage !== 'strength' || template.timed) throw new Error(`Program exercise is unavailable: ${specification.sourceName}.`);
    if (!movementProfileAllows(getMovementProfile(template.id), avoidedTags)) {
      throw new Error(`${template.name} does not match your saved movement filters or has not been reviewed against them. Choose another program or review your workout settings.`);
    }
    return { specification, template };
  });
  const equipment = [...new Set(['Bodyweight', ...program.requiredEquipment])];
  const muscles = [...new Set(templates.flatMap(({ template }) => [...template.primaryMuscles, ...template.secondaryMuscles]))];
  const guidedOptions = { targetMuscles: muscles, availableEquipment: equipment, avoidedTags, maxSlots: GUIDED_SLOT_LIMIT };
  const warmup = selectGuidedRoutine({ ...guidedOptions, kind: 'warmup' });
  if (!warmup.slots.length) throw new Error('No guided warm-up matches this routine and your movement filters. Review your workout settings.');
  const cooldown = selectGuidedRoutine({ ...guidedOptions, kind: 'cooldown' });
  if (!cooldown.slots.length) throw new Error('No guided cool-down matches this routine and your movement filters. Review your workout settings.');
  const strength: WorkoutExercise[] = templates.map(({ specification, template }, index) => {
    const exerciseId = `${id}:strength:${index}`;
    return {
      id: exerciseId, libraryId: template.id, name: template.name, description: template.shortDescription,
      stage: 'strength', muscle: template.muscle, equipment: template.equipment, video: null, restSeconds: DEFAULT_REST_SECONDS,
      sets: Array.from({ length: specification.sets }, (_, setIndex) => ({
        id: `${exerciseId}:set:${setIndex}`, reps: specification.reps.min, seconds: null, weight: null, unit: 'lb' as const, basis: 'unspecified' as const,
      })),
    };
  });
  const primaryMuscles = new Set(templates.flatMap(({ template }) => [...template.primaryMuscles]));
  const targetMuscles = MUSCLE_FOCUS_OPTIONS.filter(option => option.muscles.some(muscle => primaryMuscles.has(muscle))).map(option => option.id);
  return validatePlan({
    id, version: 1, name: `${program.name} · ${routine.name}`, area: 'full', location: program.location, workoutType: 'strength',
    programSource: { programId: program.id, routineId: routine.id, guidedRevision: 1 },
    availableEquipment: equipment, targetMuscles, healthRestrictions: preferences.healthRestrictions,
    weekdays: [weekday], exercises: [
      ...warmup.slots.map((slot, index) => guidedMovement('warmup', slot, id, index)),
      ...strength,
      ...cooldown.slots.map((slot, index) => guidedMovement('cooldown', slot, id, index)),
    ],
    updatedAt: new Date().toISOString(),
  }, { requireWeights: false });
}

/** An explicit package save upgrades only unmarked, existing routine records. */
async function upgradeSavedProgramRoutine(owner: string, programId: string, routineId: string): Promise<void> {
  const id = workoutProgramPlanId(programId, routineId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readRecord<WorkoutPlan>(owner, 'workout_plan', id);
    if (!current || current.id !== id || !Array.isArray(current.exercises) || !Array.isArray(current.weekdays)) {
      throw new Error('A program routine was removed or is unavailable. Refresh your workouts before trying again.');
    }
    if (current.programSource !== undefined) {
      if (current.programSource?.programId === programId && current.programSource.routineId === routineId
        && current.programSource.guidedRevision === 1) return;
      throw new Error('This saved routine has different program information. Reopen your workouts before trying again.');
    }
    if (typeof current.updatedAt !== 'string' || !Number.isFinite(Date.parse(current.updatedAt))) {
      throw new Error('This saved routine needs review before its cool-down can be added.');
    }
    // Validate without applying normalization to the user's saved schedule,
    // ordering, loads or targets. Only the appended section and marker change.
    validatePlan(current, { requireWeights: false, requireTargets: false, requireName: false });
    let exercises = current.exercises;
    if (!exercises.some(exercise => exercise.stage === 'cooldown')) {
      const preferences = parseWorkoutPreferences(undefined, current.healthRestrictions);
      if (current.hasUnknownHealthRestrictions || preferences.hasUnknownHealthRestrictions) {
        throw new Error('Review this routine’s movement restrictions before adding its cool-down.');
      }
      const main = current.exercises.filter(exercise => exercise.stage === 'strength' || exercise.stage === 'cardio');
      const movements = main.map(exercise => ({ exercise, template: resolveMoveKitExercise(exercise) }));
      const muscles = [...new Set(movements.flatMap(({ exercise, template }) => [exercise.muscle,
        ...(template?.primaryMuscles ?? []), ...(template?.secondaryMuscles ?? [])]).filter(Boolean))];
      const equipment = normalizeWorkoutEquipment(current.availableEquipment ?? movements.flatMap(({ exercise, template }) => [
        exercise.equipment, ...(template?.requiredEquipment ?? []),
      ]));
      const cooldown = selectGuidedRoutine({ kind: 'cooldown', targetMuscles: muscles, availableEquipment: equipment,
        avoidedTags: avoidedMovementTags(preferences.healthRestrictions), maxSlots: GUIDED_SLOT_LIMIT });
      if (!cooldown.slots.length) {
        throw new Error('No reviewed cool-down matches this saved routine’s current exercises, equipment and movement filters. Review its settings.');
      }
      const usedIds = new Set(exercises.map(exercise => exercise.id));
      let index = 0;
      const added = cooldown.slots.map(slot => {
        while (usedIds.has(`${id}:cooldown:${index}`)) index++;
        const movement = guidedMovement('cooldown', slot, id, index++);
        usedIds.add(movement.id);
        return movement;
      });
      exercises = [...exercises, ...added];
    }
    const updated: WorkoutPlan = { ...current, exercises,
      programSource: { programId, routineId, guidedRevision: 1 },
      updatedAt: new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString() };
    validatePlan(updated, { requireWeights: false, requireTargets: false, requireName: false });
    await assertAccount(owner);
    // Update existing only. A concurrent edit is reread; a deletion is never
    // recreated. Active sessions and history keep their original snapshots.
    const { data, error } = await supabase.from('account_records').update({ value: updated })
      .eq('user_id', owner).eq('kind', 'workout_plan').eq('id', id)
      .eq('value->>updatedAt', current.updatedAt).select('id').maybeSingle();
    await assertAccount(owner);
    if (error) throw new Error(error.message);
    if (data) return;
  }
  throw new Error('This routine changed while its cool-down was being added. Reopen the package and save again.');
}

/** One statement inserts the package's missing routines, without overwriting edits. */
export async function saveWorkoutProgram(owner: string, programId: string, days: Record<string, number>): Promise<WorkoutPlan[]> {
  await assertAccount(owner);
  const program = getWorkoutProgram(programId);
  if (!program) throw new Error('This workout program is unavailable.');
  const routineIds = program.routines.map(routine => routine.id);
  if (!days || typeof days !== 'object' || Array.isArray(days)
    || Object.keys(days).length !== routineIds.length || Object.keys(days).some(id => !routineIds.includes(id))
    || routineIds.some(id => !Object.prototype.hasOwnProperty.call(days, id) || !Number.isInteger(days[id]) || days[id] < 0 || days[id] > 6)
    || new Set(routineIds.map(id => days[id])).size !== routineIds.length) {
    throw new Error('Choose a different weekday for each program routine.');
  }
  const plans = await getWorkoutPlans(owner);
  const existing = new Map(plans.map(plan => [plan.id, plan]));
  const missing = program.routines.filter(routine => !existing.has(workoutProgramPlanId(program.id, routine.id)));
  if (missing.length) {
    const retainedDays = new Set(program.routines.flatMap(routine => existing.get(workoutProgramPlanId(program.id, routine.id))?.weekdays ?? []));
    if (missing.some(routine => retainedDays.has(days[routine.id]))) {
      throw new Error('A saved program routine already uses that weekday. Choose another day for the new routine; saved routines stay unchanged.');
    }
    // Workout setup currently carries movement preferences on the latest plan.
    // Follow the same source as the weekly planner; never drop fixed exercises.
    const latest = plans[0];
    const preferences = parseWorkoutPreferences(undefined, latest?.healthRestrictions);
    const drafts = missing.map(routine => createRoutinePlan(program, routine.id, days[routine.id], {
      healthRestrictions: preferences.healthRestrictions,
      ...(latest?.hasUnknownHealthRestrictions || preferences.hasUnknownHealthRestrictions ? { hasUnknownHealthRestrictions: true as const } : {}),
    }));
    await assertAccount(owner);
    await saveRecords(owner, drafts.map(plan => ({ kind: 'workout_plan', id: plan.id, value: plan })), true);
    await assertAccount(owner);
  }
  for (const routine of program.routines) await upgradeSavedProgramRoutine(owner, program.id, routine.id);
  // Read back after the ignore-duplicates insert so a concurrent save's existing
  // customization and weekdays are returned, rather than the unused draft.
  const saved = await Promise.all(program.routines.map(routine => readRecord<WorkoutPlan>(owner, 'workout_plan', workoutProgramPlanId(program.id, routine.id))));
  await assertAccount(owner);
  if (saved.some(plan => plan === null)) throw new Error('A program routine was removed. Refresh your workouts before trying again.');
  return saved as WorkoutPlan[];
}
