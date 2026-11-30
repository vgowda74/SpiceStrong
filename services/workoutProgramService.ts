import { assertAccount, readRecord, saveRecords, withRecordListInvalidation } from './accountData';
import { getWorkoutPlans } from './workoutPlannerService';
import { supabase } from './supabase';
import { localDay, validatePlan } from '@/src/workouts/domain';
import { normalizeWorkoutEquipment } from '@/src/workouts/equipmentCatalog';
import { selectGuidedRoutine, type GuidedRoutineKind, type GuidedRoutineSlot } from '@/src/workouts/guidedRoutineSelection';
import { getMoveKitExercise } from '@/src/workouts/moveKitCatalog';
import { resolveMoveKitExercise } from '@/src/workouts/moveKitCompatibility';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import { avoidedMovementTags, getMovementProfile, movementProfileAllows, parseWorkoutPreferences, type HealthRestrictionId } from '@/src/workouts/preferences';
import { getWorkoutProgram, getWorkoutProgramExerciseTemplate, type WorkoutProgram } from '@/src/workouts/programs';
import { exerciseTracksWeight } from '@/src/workouts/setRules';
import { withStartingLoads } from '@/src/workouts/startingLoads';
import { prepareWorkoutStartingLoads } from './workoutStartingLoadService';
import type { WorkoutExercise, WorkoutPlan } from '@/src/workouts/types';
import { createAlternatingWorkoutCycles, getWorkoutRepeatWeekdays, isWorkoutRepeatCycle,
  nextAlternatingWeekAnchor, validateWorkoutWeekdays } from '@/src/workouts/calendar';

/** Existing strength-editor default, not a rest prescription from the program. */
const DEFAULT_REST_SECONDS = 60;
const GUIDED_SLOT_LIMIT = 10;
const PROGRAM_GUIDED_SLOT_SECONDS = 30;
const MIN_PROGRAM_GUIDED_SLOTS = 8;
const LEGACY_GUIDED_SLOT_SECONDS = 20;
/** Editable starting value when the source lists a timed set without prescribing time. */
const DEFAULT_TIMED_SET_SECONDS = 30;
/** Editable starting value when a repetition-based source omits its rep count. */
const DEFAULT_STRENGTH_REPS = 10;

export interface WorkoutProgramPlanOptions {
  healthRestrictions?: readonly HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
}

export function workoutProgramPlanId(programId: string, routineId: string): string {
  return `program:${programId}:${routineId}`;
}

function guidedMovement(kind: GuidedRoutineKind, slot: GuidedRoutineSlot, planId: string, index: number,
  seconds = PROGRAM_GUIDED_SLOT_SECONDS): WorkoutExercise {
  const { exercise, side } = slot;
  const id = `${planId}:${kind}:${index}`;
  return {
    id, libraryId: exercise.id,
    name: side ? `${exercise.name} (${side} side)` : exercise.name,
    description: `${exercise.shortDescription}${side ? ` Use your ${side} side for this segment.` : ''}`,
    stage: kind, muscle: exercise.muscle, equipment: exercise.equipment, video: null,
    guidedRoutine: { kind, ...(side ? { side } : {}) }, restSeconds: 0,
    sets: [{ id: `${id}:set`, reps: null, seconds, weight: null, unit: 'lb', basis: 'bodyweight', restSeconds: 0 }],
  };
}

function packageGuidedSlots(kind: GuidedRoutineKind, muscles: readonly string[], equipment: readonly string[], restrictions: readonly HealthRestrictionId[]): GuidedRoutineSlot[] {
  const selected = selectGuidedRoutine({ kind, targetMuscles: muscles, availableEquipment: equipment,
    avoidedTags: avoidedMovementTags(restrictions), maxSlots: GUIDED_SLOT_LIMIT,
    bodyweightOnly: true, includeGeneralBodyweight: true, slotSeconds: PROGRAM_GUIDED_SLOT_SECONDS });
  if (selected.slots.length < MIN_PROGRAM_GUIDED_SLOTS) {
    throw new Error(`A four-to-five-minute bodyweight ${kind === 'warmup' ? 'warm-up' : 'cool-down'} cannot be matched with this routine’s movement filters. Review its settings.`);
  }
  return selected.slots;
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
    const template = getWorkoutProgramExerciseTemplate(specification);
    if (!movementProfileAllows(getMovementProfile(template.id), avoidedTags)) {
      throw new Error(`${template.name} does not match your saved movement filters or has not been reviewed against them. Choose another program or review your workout settings.`);
    }
    return { specification, template };
  });
  const equipment = [...new Set(['Bodyweight', ...program.requiredEquipment])];
  const muscles = [...new Set(templates.flatMap(({ template }) => [...template.primaryMuscles, ...template.secondaryMuscles]))];
  const warmup = packageGuidedSlots('warmup', muscles, equipment, preferences.healthRestrictions);
  const cooldown = packageGuidedSlots('cooldown', muscles, equipment, preferences.healthRestrictions);
  const main: WorkoutExercise[] = templates.map(({ specification, template }, index) => {
    const exerciseId = `${id}:${template.stage}:${index}`;
    const weighted = exerciseTracksWeight({ libraryId: template.id, name: template.name, equipment: template.equipment, stage: template.stage });
    return {
      id: exerciseId, libraryId: template.id, name: template.name, description: template.shortDescription,
      stage: template.stage, muscle: template.muscle, equipment: template.equipment, video: null, restSeconds: DEFAULT_REST_SECONDS,
      sets: Array.from({ length: specification.sets }, (_, setIndex) => ({
        id: `${exerciseId}:set:${setIndex}`, reps: specification.reps !== undefined ? specification.reps?.min ?? DEFAULT_STRENGTH_REPS : null,
        seconds: specification.reps !== undefined ? null : specification.seconds ?? DEFAULT_TIMED_SET_SECONDS,
        weight: null, unit: 'lb' as const, basis: weighted ? 'unspecified' as const : 'bodyweight' as const,
      })),
    };
  });
  const primaryMuscles = new Set(templates.flatMap(({ template }) => [...template.primaryMuscles]));
  const targetMuscles = MUSCLE_FOCUS_OPTIONS.filter(option => option.muscles.some(muscle => primaryMuscles.has(muscle))).map(option => option.id);
  return validatePlan(withStartingLoads({
    id, version: 1, name: `${program.name} · ${routine.name}`, area: 'full', location: program.location, workoutType: 'strength',
    programSource: { programId: program.id, routineId: routine.id, guidedRevision: 2 },
    availableEquipment: equipment, targetMuscles, healthRestrictions: preferences.healthRestrictions,
    weekdays: [weekday], exercises: [
      ...warmup.map((slot, index) => guidedMovement('warmup', slot, id, index)),
      ...main,
      ...cooldown.map((slot, index) => guidedMovement('cooldown', slot, id, index)),
    ],
    updatedAt: new Date().toISOString(),
  }), { requireWeights: false });
}

/** JSONB may reorder object keys; arrays and every saved field remain significant. */
function sectionSignature(section: readonly WorkoutExercise[]): string {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, canonical(item)])) : value;
  return JSON.stringify(canonical(section));
}

/** Reconstruct only known original defaults, never a user's replacement section. */
function legacyDefaultSection(program: WorkoutProgram, routineId: string, kind: GuidedRoutineKind,
  restrictions: readonly HealthRestrictionId[]): WorkoutExercise[] {
  const routine = program.routines.find(item => item.id === routineId);
  if (!routine) throw new Error('This program routine is unavailable.');
  const templates = routine.exercises.map(specification => {
    const template = getMoveKitExercise(specification.libraryId);
    if (!template) throw new Error('An original program exercise is unavailable.');
    return template;
  });
  const slots = selectGuidedRoutine({ kind,
    targetMuscles: [...new Set(templates.flatMap(template => [...template.primaryMuscles, ...template.secondaryMuscles]))],
    availableEquipment: [...new Set(['Bodyweight', ...program.requiredEquipment])],
    avoidedTags: avoidedMovementTags(restrictions), maxSlots: GUIDED_SLOT_LIMIT,
  }).slots;
  const id = workoutProgramPlanId(program.id, routineId);
  return slots.map((slot, index) => guidedMovement(kind, slot, id, index, LEGACY_GUIDED_SLOT_SECONDS));
}

function untouchedLegacySection(current: WorkoutPlan, kind: GuidedRoutineKind, expected: readonly WorkoutExercise[]): boolean {
  const section = current.exercises.filter(exercise => exercise.stage === kind);
  if (!section.length || section.length !== expected.length) return false;
  // A section moved away from its original prefix/suffix is an intentional edit.
  const positioned = kind === 'warmup' ? current.exercises.slice(0, section.length)
    : current.exercises.slice(-section.length);
  return positioned.every((exercise, index) => exercise === section[index])
    && sectionSignature(section) === sectionSignature(expected);
}

function savedGuidedContext(current: WorkoutPlan): { muscles: string[]; equipment: string[]; restrictions: HealthRestrictionId[] } {
  const preferences = parseWorkoutPreferences(undefined, current.healthRestrictions);
  if (current.hasUnknownHealthRestrictions || preferences.hasUnknownHealthRestrictions) {
    throw new Error('Review this routine’s movement restrictions before updating its guided sections.');
  }
  const main = current.exercises.filter(exercise => exercise.stage === 'strength' || exercise.stage === 'cardio');
  const movements = main.map(exercise => ({ exercise, template: resolveMoveKitExercise(exercise) }));
  const muscles = [...new Set(movements.flatMap(({ exercise, template }) => [exercise.muscle,
    ...(template?.primaryMuscles ?? []), ...(template?.secondaryMuscles ?? [])]).filter(Boolean))];
  const equipment = normalizeWorkoutEquipment(current.availableEquipment ?? movements.flatMap(({ exercise, template }) => [
    exercise.equipment, ...(template?.requiredEquipment ?? []),
  ]));
  return { muscles, equipment, restrictions: preferences.healthRestrictions };
}

/** Retained movements keep their exercise/set identities; additions receive unused IDs. */
function replacementGuidedSection(current: WorkoutPlan, kind: GuidedRoutineKind, slots: readonly GuidedRoutineSlot[]): WorkoutExercise[] {
  const existing = current.exercises.filter(exercise => exercise.stage === kind);
  const available = [...existing];
  const usedIds = new Set(current.exercises.map(exercise => exercise.id));
  let index = 0;
  return slots.map(slot => {
    const matchingIndex = available.findIndex(exercise => exercise.libraryId === slot.exercise.id
      && exercise.guidedRoutine?.side === slot.side);
    if (matchingIndex >= 0) {
      const previous = available.splice(matchingIndex, 1)[0];
      const movement = guidedMovement(kind, slot, current.id, 0);
      return { ...movement, id: previous.id, sets: [{ ...movement.sets[0], id: previous.sets[0].id }] };
    }
    while (usedIds.has(`${current.id}:${kind}:${index}`)) index++;
    const movement = guidedMovement(kind, slot, current.id, index++);
    usedIds.add(movement.id);
    return movement;
  });
}

/** Only an explicit package save upgrades matching defaults; edited sections win. */
async function upgradeSavedProgramRoutine(owner: string, program: WorkoutProgram, routineId: string): Promise<void> {
  const programId = program.id;
  const id = workoutProgramPlanId(programId, routineId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readRecord<WorkoutPlan>(owner, 'workout_plan', id);
    if (!current || current.id !== id || !Array.isArray(current.exercises) || !Array.isArray(current.weekdays)) {
      throw new Error('A program routine was removed or is unavailable. Refresh your workouts before trying again.');
    }
    if (current.programSource !== undefined) {
      if (current.programSource?.programId !== programId || current.programSource.routineId !== routineId
        || ![1, 2].includes(current.programSource.guidedRevision)) {
        throw new Error('This saved routine has unrecognized program information. Reopen your workouts before trying again.');
      }
      if (current.programSource.guidedRevision === 2) return;
    }
    if (typeof current.updatedAt !== 'string' || !Number.isFinite(Date.parse(current.updatedAt))) {
      throw new Error('This saved routine needs review before its guided sections can be updated.');
    }
    // Validate without applying normalization to the user's saved schedule,
    // ordering, loads or targets. Normalized validation output is not applied.
    validatePlan(current, { requireWeights: false, requireTargets: false, requireName: false });
    const preferences = parseWorkoutPreferences(undefined, current.healthRestrictions);
    const replaceWarmup = untouchedLegacySection(current, 'warmup', legacyDefaultSection(program, routineId, 'warmup', preferences.healthRestrictions));
    const replaceCooldown = untouchedLegacySection(current, 'cooldown', legacyDefaultSection(program, routineId, 'cooldown', preferences.healthRestrictions));
    // Revision1 means a missing section was removed after being supplied. Only
    // older unmarked copies retain the original explicit-add-cooldown behavior.
    const addCooldown = current.programSource === undefined && !current.exercises.some(exercise => exercise.stage === 'cooldown');
    let exercises = current.exercises;
    if (replaceWarmup || replaceCooldown || addCooldown) {
      const context = savedGuidedContext(current);
      if (replaceWarmup) {
        const slots = packageGuidedSlots('warmup', context.muscles, context.equipment, context.restrictions);
        exercises = [...replacementGuidedSection(current, 'warmup', slots), ...exercises.filter(exercise => exercise.stage !== 'warmup')];
      }
      if (replaceCooldown || addCooldown) {
        const slots = packageGuidedSlots('cooldown', context.muscles, context.equipment, context.restrictions);
        exercises = [...exercises.filter(exercise => exercise.stage !== 'cooldown'), ...replacementGuidedSection(current, 'cooldown', slots)];
      }
    }
    const updated: WorkoutPlan = { ...current, exercises,
      programSource: { programId, routineId, guidedRevision: 2 },
      updatedAt: new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString() };
    validatePlan(updated, { requireWeights: false, requireTargets: false, requireName: false });
    await assertAccount(owner);
    // Update existing only. A concurrent edit is reread; a deletion is never
    // recreated. Active sessions and history keep their original snapshots.
    const { data, error } = await withRecordListInvalidation(owner, 'workout_plan', () => supabase.from('account_records').update({ value: updated })
      .eq('user_id', owner).eq('kind', 'workout_plan').eq('id', id)
      .eq('value->>updatedAt', current.updatedAt).select('id').maybeSingle());
    await assertAccount(owner);
    if (error) throw new Error(error.message);
    if (data) return;
  }
  throw new Error('This routine changed while its guided sections were being updated. Reopen the package and save again.');
}

function retainedAlternatingCycles(program: WorkoutProgram, plans: readonly (WorkoutPlan | undefined)[]) {
  const reference = plans.find((plan): plan is WorkoutPlan => plan !== undefined);
  if (!reference) return null;
  if (!isWorkoutRepeatCycle(reference.repeatCycle) || !Array.isArray(reference.weekdays) || reference.weekdays.length || reference.oneTimeDate) {
    throw new Error('A saved alternating routine has a different schedule. Review it before adding this program again.');
  }
  const weekdays = getWorkoutRepeatWeekdays(reference);
  const cycles = createAlternatingWorkoutCycles(weekdays, reference.repeatCycle.anchorDate);
  for (const [index, plan] of plans.entries()) {
    if (!plan) continue;
    const cycle = plan.repeatCycle;
    if (plan.id !== workoutProgramPlanId(program.id, program.routines[index].id)
      || plan.programSource?.programId !== program.id || plan.programSource.routineId !== program.routines[index].id
      || !isWorkoutRepeatCycle(cycle) || !Array.isArray(plan.weekdays) || plan.weekdays.length || plan.oneTimeDate
      || cycle.anchorDate !== cycles[index].anchorDate || cycle.lengthDays !== 14
      || [...cycle.dayOffsets].sort((a, b) => a - b).join(',') !== cycles[index].dayOffsets.join(',')) {
      throw new Error('The saved alternating routines have different schedules. Review them before adding this program again.');
    }
  }
  return cycles;
}

async function saveAlternatingWorkoutProgram(owner: string, program: WorkoutProgram, days: readonly number[]): Promise<WorkoutPlan[]> {
  if (program.routines.length !== 2 || days.length !== 3 || new Set(days).size !== 3) {
    throw new Error('Choose three different training days for the alternating A/B program.');
  }
  const weekdays = validateWorkoutWeekdays([...days]);
  const plans = await getWorkoutPlans(owner);
  const existing = program.routines.map(routine => plans.find(plan => plan.id === workoutProgramPlanId(program.id, routine.id)));
  // A retained sibling owns the recurrence. Re-adding never resets an anchor,
  // weekday choices, removed dates, exercise targets or media on saved copies.
  const cycles = retainedAlternatingCycles(program, existing)
    ?? createAlternatingWorkoutCycles(weekdays, nextAlternatingWeekAnchor(weekdays, localDay(new Date().toISOString())));
  const latest = plans[0];
  const preferences = parseWorkoutPreferences(undefined, latest?.healthRestrictions);
  const missing = program.routines.flatMap((routine, index) => {
    if (existing[index]) return [];
    const draft = createRoutinePlan(program, routine.id, weekdays[0], {
      healthRestrictions: preferences.healthRestrictions,
      ...(latest?.hasUnknownHealthRestrictions || preferences.hasUnknownHealthRestrictions ? { hasUnknownHealthRestrictions: true as const } : {}),
    });
    return [validatePlan({ ...draft, weekdays: [], repeatCycle: cycles[index] }, { requireWeights: false })];
  });
  if (missing.length) {
    const prepared = await prepareWorkoutStartingLoads(owner, missing);
    await assertAccount(owner);
    await saveRecords(owner, prepared.map(plan => ({ kind: 'workout_plan', id: plan.id, value: plan })), true);
    await assertAccount(owner);
  }
  for (const routine of program.routines) await upgradeSavedProgramRoutine(owner, program, routine.id);
  const saved = await Promise.all(program.routines.map(routine =>
    readRecord<WorkoutPlan>(owner, 'workout_plan', workoutProgramPlanId(program.id, routine.id))));
  await assertAccount(owner);
  if (saved.some(plan => plan === null)) throw new Error('An alternating routine was removed. Refresh your workouts before trying again.');
  const complete = saved as WorkoutPlan[];
  // Another complete save may have won the insert; return that coherent cycle
  // instead of claiming that our unused draft's selected days were saved.
  retainedAlternatingCycles(program, complete);
  return complete;
}

/** One statement inserts the package's missing routines, without overwriting edits. */
export async function saveWorkoutProgram(owner: string, programId: string, days: Record<string, number> | readonly number[]): Promise<WorkoutPlan[]> {
  await assertAccount(owner);
  const program = getWorkoutProgram(programId);
  if (!program) throw new Error('This workout program is unavailable.');
  if (program.schedule?.kind === 'alternating') {
    if (!Array.isArray(days)) throw new Error('Choose three training days for this alternating program.');
    return saveAlternatingWorkoutProgram(owner, program, days);
  }
  const fixedDays = days as Record<string, number>;
  const routineIds = program.routines.map(routine => routine.id);
  if (!days || typeof days !== 'object' || Array.isArray(days)
    || Object.keys(days).length !== routineIds.length || Object.keys(days).some(id => !routineIds.includes(id))
    || routineIds.some(id => !Object.prototype.hasOwnProperty.call(days, id) || !Number.isInteger(fixedDays[id]) || fixedDays[id] < 0 || fixedDays[id] > 6)
    || new Set(routineIds.map(id => fixedDays[id])).size !== routineIds.length) {
    throw new Error('Choose a different weekday for each program routine.');
  }
  const plans = await getWorkoutPlans(owner);
  const existing = new Map(plans.map(plan => [plan.id, plan]));
  const missing = program.routines.filter(routine => !existing.has(workoutProgramPlanId(program.id, routine.id)));
  if (missing.length) {
    const retainedDays = new Set(program.routines.flatMap(routine => existing.get(workoutProgramPlanId(program.id, routine.id))?.weekdays ?? []));
    if (missing.some(routine => retainedDays.has(fixedDays[routine.id]))) {
      throw new Error('A saved program routine already uses that weekday. Choose another day for the new routine; saved routines stay unchanged.');
    }
    // Workout setup currently carries movement preferences on the latest plan.
    // Follow the same source as the weekly planner; never drop fixed exercises.
    const latest = plans[0];
    const preferences = parseWorkoutPreferences(undefined, latest?.healthRestrictions);
    const drafts = missing.map(routine => createRoutinePlan(program, routine.id, fixedDays[routine.id], {
      healthRestrictions: preferences.healthRestrictions,
      ...(latest?.hasUnknownHealthRestrictions || preferences.hasUnknownHealthRestrictions ? { hasUnknownHealthRestrictions: true as const } : {}),
    }));
    const prepared = await prepareWorkoutStartingLoads(owner, drafts);
    await assertAccount(owner);
    await saveRecords(owner, prepared.map(plan => ({ kind: 'workout_plan', id: plan.id, value: plan })), true);
    await assertAccount(owner);
  }
  for (const routine of program.routines) await upgradeSavedProgramRoutine(owner, program, routine.id);
  // Read back after the ignore-duplicates insert so a concurrent save's existing
  // customization and weekdays are returned, rather than the unused draft.
  const saved = await Promise.all(program.routines.map(routine => readRecord<WorkoutPlan>(owner, 'workout_plan', workoutProgramPlanId(program.id, routine.id))));
  await assertAccount(owner);
  if (saved.some(plan => plan === null)) throw new Error('A program routine was removed. Refresh your workouts before trying again.');
  return saved as WorkoutPlan[];
}
