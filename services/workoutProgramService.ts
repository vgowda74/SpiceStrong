import { assertAccount, readRecord, saveRecords } from './accountData';
import { getWorkoutPlans } from './workoutPlannerService';
import { validatePlan } from '@/src/workouts/domain';
import { selectGuidedRoutine, GUIDED_ROUTINE_SLOT_SECONDS, type GuidedRoutineSlot } from '@/src/workouts/guidedRoutineSelection';
import { getMoveKitExercise } from '@/src/workouts/moveKitCatalog';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import { avoidedMovementTags, getMovementProfile, movementProfileAllows, parseWorkoutPreferences, type HealthRestrictionId } from '@/src/workouts/preferences';
import { getWorkoutProgram, type WorkoutProgram } from '@/src/workouts/programs';
import type { WorkoutExercise, WorkoutPlan } from '@/src/workouts/types';

/** Existing strength-editor default, not a rest prescription from the program. */
const DEFAULT_REST_SECONDS = 60;
const WARMUP_SLOT_LIMIT = 10;

export interface WorkoutProgramPlanOptions {
  healthRestrictions?: readonly HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
}

export function workoutProgramPlanId(programId: string, routineId: string): string {
  return `program:${programId}:${routineId}`;
}

function guidedWarmup(slot: GuidedRoutineSlot, planId: string, index: number): WorkoutExercise {
  const { exercise, side } = slot;
  const id = `${planId}:warmup:${index}`;
  return {
    id, libraryId: exercise.id,
    name: side ? `${exercise.name} (${side} side)` : exercise.name,
    description: `${exercise.shortDescription}${side ? ` Use your ${side} side for this segment.` : ''}`,
    stage: 'warmup', muscle: exercise.muscle, equipment: exercise.equipment, video: null,
    guidedRoutine: { kind: 'warmup', ...(side ? { side } : {}) }, restSeconds: 0,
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
  const warmup = selectGuidedRoutine({ kind: 'warmup', targetMuscles: muscles, availableEquipment: equipment, avoidedTags, maxSlots: WARMUP_SLOT_LIMIT });
  if (!warmup.slots.length) throw new Error('No guided warm-up matches this routine and your movement filters. Review your workout settings.');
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
    availableEquipment: equipment, targetMuscles, healthRestrictions: preferences.healthRestrictions,
    weekdays: [weekday], exercises: [...warmup.slots.map((slot, index) => guidedWarmup(slot, id, index)), ...strength],
    updatedAt: new Date().toISOString(),
  }, { requireWeights: false });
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
  // Read back after the ignore-duplicates insert so a concurrent save's existing
  // customization and weekdays are returned, rather than the unused draft.
  const saved = await Promise.all(program.routines.map(routine => readRecord<WorkoutPlan>(owner, 'workout_plan', workoutProgramPlanId(program.id, routine.id))));
  await assertAccount(owner);
  if (saved.some(plan => plan === null)) throw new Error('A program routine was removed. Refresh your workouts before trying again.');
  return saved as WorkoutPlan[];
}
