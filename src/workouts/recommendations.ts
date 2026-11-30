import { STAGES, emptyPlan, newId } from './domain';
import { EXERCISE_TEMPLATES, TIMED_EXERCISE_IDS, exerciseTemplateMatchesMuscle } from './exercises';
import { exerciseTracksWeight } from './setRules';
import { withStartingLoads } from './startingLoads';
import { MUSCLE_FOCUS_OPTIONS, parseWorkoutFocus, type MuscleFocusId } from './muscleFocus';
import { parseWorkoutSetup, type WorkoutIntensity, type WorkoutLocation } from './setup';
import { avoidedMovementTags, getMovementProfile, movementProfileAllows, resolveCardioPreferenceExercise,
  type CardioExerciseTemplate, type CardioPreferenceId, type HealthRestrictionId } from './preferences';
import type { PlannedSet, WorkoutArea, WorkoutExercise, WorkoutPlan } from './types';
import { GUIDED_ROUTINE_BOUNDARY_REST_SECONDS, GUIDED_ROUTINE_SLOT_SECONDS, selectGuidedRoutine,
  type GuidedRoutineKind, type GuidedRoutineSlot } from './guidedRoutineSelection';

export interface WorkoutRecommendationOptions {
  location: WorkoutLocation;
  targetMinutes: number;
  intensity: WorkoutIntensity;
  availableEquipment: readonly string[];
  area: WorkoutArea;
  targetMuscles: readonly MuscleFocusId[];
  cardioPreferences?: readonly CardioPreferenceId[];
  healthRestrictions?: readonly HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
}

// Product defaults for an editable draft, not a personalized load prescription.
// General resistance-training references (reviewed 2026-11-16):
// https://acsm.org/resistance-training-guidelines-update-2026/
// https://www.nhs.uk/live-well/exercise/how-to-improve-strength-flexibility/
// These sources do not prescribe this app's duration or intensity algorithm.
// Higher settings increase repetitions/hold time per set, not prescribed load.
// Time and the bounded round-robin budget below determine the number of sets.
const INTENSITY_TARGETS = {
  basic: { reps: 8, holdSeconds: 15, restSeconds: 45 },
  moderate: { reps: 10, holdSeconds: 20, restSeconds: 45 },
  high: { reps: 12, holdSeconds: 25, restSeconds: 45 },
} as const;
const MAX_RECOMMENDED_MOVEMENTS = 8;
const MAX_RECOMMENDED_SETS = 3;

// Alternate lower- and upper-body choices before adding a second movement for a
// group. This is variety in the draft, not a claim about physiological balance.
const GROUP_ORDER: readonly MuscleFocusId[] = ['quads', 'back', 'chest', 'hamstrings', 'shoulders', 'glutes', 'abs', 'biceps', 'triceps', 'calves', 'forearms', 'lower_back', 'trapezius', 'adductors', 'tibialis', 'neck'];
const TIMED_TEMPLATES = TIMED_EXERCISE_IDS;

/**
 * Rough planning estimate: three seconds per repetition when no set duration is
 * supplied, each planned rest except after the workout's very last set, 30
 * seconds between movements and 60 seconds of setup. Rest uses the per-set
 * override or the exercise default, matching session advancement. Actual pace,
 * pauses can differ. Explicit guided segments have no internal rests or setup
 * gaps; their warm-up-to-main boundary reserves one 45-second rest.
 */
export function estimateWorkoutMinutes(plan: Pick<WorkoutPlan, 'exercises'>): number {
  if (!plan.exercises.length) return 0;
  // The builder renders and validatePlan saves in this same stage order.
  const ordered = STAGES.flatMap(stage => plan.exercises.filter(exercise => exercise.stage === stage.id));
  const workAndRest = ordered.reduce((total, exercise, exerciseIndex) => total
    + exercise.sets.reduce((sum, set) => sum + (set.seconds ?? (set.reps ?? 0) * 3), 0)
    + (exercise.guidedRoutine ? 0 : exercise.sets.reduce((sum, set, setIndex) => sum
      + (exerciseIndex === ordered.length - 1 && setIndex === exercise.sets.length - 1
        ? 0 : set.restSeconds ?? exercise.restSeconds), 0)), 0);
  const transitions = ordered.reduce((total, exercise, index) => {
    const next = ordered[index + 1];
    if (!next) return total;
    if (exercise.guidedRoutine) return total + (next.guidedRoutine?.kind === exercise.guidedRoutine.kind
      ? 0 : GUIDED_ROUTINE_BOUNDARY_REST_SECONDS);
    return total + 30;
  }, 0);
  const seconds = 60 + workAndRest + transitions;
  return Math.round(seconds / 60 * 10) / 10;
}

function plannedGuidedMovement(kind: GuidedRoutineKind, slot: GuidedRoutineSlot): WorkoutExercise {
  const { exercise, side } = slot;
  return {
    id: newId(), libraryId: exercise.id,
    name: side ? `${exercise.name} (${side} side)` : exercise.name,
    description: `${exercise.shortDescription} ${side ? `Use your ${side} side for this segment. ` : ''}Follow the demonstration at a comfortable pace for 20 seconds.`,
    stage: kind, muscle: exercise.muscle, equipment: exercise.equipment, video: null,
    guidedRoutine: { kind, ...(side ? { side } : {}) }, restSeconds: 0,
    sets: [{ id: newId(), reps: null, seconds: GUIDED_ROUTINE_SLOT_SECONDS, weight: null, unit: 'lb', basis: 'bodyweight', restSeconds: 0 }],
  };
}

/** Select only existing library identities; missing coverage remains explicit. */
export function createRecommendedWorkout(options: WorkoutRecommendationOptions): {
  plan: WorkoutPlan;
  uncoveredMuscles: string[];
  estimatedMinutes: number;
  notes: string[];
} {
  const setup = {
    ...parseWorkoutSetup(options.location, options.targetMinutes, options.intensity, options.availableEquipment, options.cardioPreferences, options.healthRestrictions),
    ...(options.hasUnknownHealthRestrictions ? { hasUnknownHealthRestrictions: true as const } : {}),
  };
  const focus = parseWorkoutFocus(options.area, options.targetMuscles.join(','));
  const notes: string[] = [];
  const base: WorkoutPlan = { ...emptyPlan(), ...setup, ...focus, workoutType: 'strength',
    name: `${setup.targetMinutes} min ${setup.location === 'home' ? 'Home' : 'Gym'} Strength`, exercises: [] };
  if (setup.hasUnknownHealthRestrictions) {
    return { plan: base, estimatedMinutes: 0,
      uncoveredMuscles: MUSCLE_FOCUS_OPTIONS.filter(option => focus.targetMuscles.includes(option.id)).map(option => option.label),
      notes: ['Some movement restrictions were not recognized. No movements were recommended. Return to workout setup and review your restrictions.'],
    };
  }
  const targets = INTENSITY_TARGETS[setup.intensity];
  const avoided = avoidedMovementTags(setup.healthRestrictions);
  const passesMovementFilters = (id: string) => {
    const profile = getMovementProfile(id);
    // An unreviewed identity cannot bypass an active movement preference.
    return movementProfileAllows(profile, avoided);
  };
  const hasEquipment = (id: string, primary: string) => setup.availableEquipment.includes(primary)
    && (getMovementProfile(id)?.requiredEquipment ?? []).filter(item => item !== 'Bodyweight').every(item => setup.availableEquipment.includes(item));
  const selectedGroups = GROUP_ORDER.filter(id => focus.targetMuscles.includes(id));
  const groups = selectedGroups.map(id => {
    const names = MUSCLE_FOCUS_OPTIONS.find(option => option.id === id)!.muscles as readonly string[];
    return EXERCISE_TEMPLATES.filter(template => exerciseTemplateMatchesMuscle(template, names)
      && template.difficulty === 'beginner' && !template.manualSelectionOnly
      && hasEquipment(template.id, template.equipment) && passesMovementFilters(template.id));
  });
  const ordered: (typeof EXERCISE_TEMPLATES)[number][] = [];
  const seen = new Set<string>();
  const equipmentUses = new Map<string, number>();
  const equipmentFor = (template: (typeof EXERCISE_TEMPLATES)[number]) => [...new Set([
    template.equipment, ...(getMovementProfile(template.id)?.requiredEquipment ?? []),
  ])].filter(item => item !== 'Exercise mat');
  // Keep muscle-group round-robin order while preferring equipment not yet used.
  // Supporting equipment (for example Bench + Dumbbells) counts too.
  for (let round = 0; round < Math.max(0, ...groups.map(group => group.length)); round += 1) {
    for (const group of groups) {
      const candidates = group.filter(template => !seen.has(template.id));
      candidates.sort((left, right) => {
        const leftEquipment = equipmentFor(left), rightEquipment = equipmentFor(right);
        const newLeft = leftEquipment.filter(item => !equipmentUses.has(item)).length;
        const newRight = rightEquipment.filter(item => !equipmentUses.has(item)).length;
        return newRight - newLeft
          || leftEquipment.reduce((sum, item) => sum + (equipmentUses.get(item) ?? 0), 0)
            - rightEquipment.reduce((sum, item) => sum + (equipmentUses.get(item) ?? 0), 0);
      });
      const template = candidates[0];
      if (!template) continue;
      seen.add(template.id); ordered.push(template);
      equipmentFor(template).forEach(item => equipmentUses.set(item, (equipmentUses.get(item) ?? 0) + 1));
    }
  }

  const requestedCardio = setup.cardioPreferences.map(id => ({ id, template: resolveCardioPreferenceExercise(id) }));
  const cardioTemplates = requestedCardio.flatMap(option => option.template && option.template.difficulty !== 'advanced'
    && hasEquipment(option.template.id, option.template.equipment) && passesMovementFilters(option.template.id) ? [option.template] : [])
    .filter((template, index, values) => values.findIndex(value => value.id === template.id) === index);
  const excludedCardio = requestedCardio.filter(option => !option.template || !cardioTemplates.some(template => template.id === option.template!.id));
  if (excludedCardio.length) notes.push(`Some selected cardio could not be included with this catalog, equipment or movement filters: ${excludedCardio.map(option => option.template?.name ?? option.id.replace(/_/g, ' ')).join(', ')}.`);
  if (requestedCardio.some(option => option.template?.equipment === 'Bodyweight') && !setup.availableEquipment.includes('Bodyweight')) notes.push('Select Bodyweight equipment to include the selected no-equipment cardio movements.');

  // Reserve both guided sections before allocating strength sets. Keep room
  // for up to three main movements even for the shortest supported plans.
  const routineTargetSlots = setup.targetMinutes <= 15 ? 10 : 12;
  const minimumMainSeconds = Math.min(3, ordered.length)
    * (Math.max(targets.reps * 3, targets.holdSeconds) + targets.restSeconds + 30);
  const routineBudgetSlots = ordered.length ? Math.max(0, Math.floor(
    (setup.targetMinutes * 60 - 60 - minimumMainSeconds - GUIDED_ROUTINE_BOUNDARY_REST_SECONDS) / GUIDED_ROUTINE_SLOT_SECONDS,
  )) : 0;
  const routineLimit = Math.min(routineTargetSlots, Math.floor(routineBudgetSlots / 2));
  const routineOptions = {
    targetMuscles: selectedGroups.flatMap(id => [...MUSCLE_FOCUS_OPTIONS.find(option => option.id === id)!.muscles]),
    availableEquipment: setup.availableEquipment, avoidedTags: avoided, maxSlots: routineLimit,
  };
  const selectedWarmup = selectGuidedRoutine({ ...routineOptions, kind: 'warmup' });
  const selectedCooldown = selectGuidedRoutine({ ...routineOptions, kind: 'cooldown' });
  const warmup = selectedWarmup.slots.map(slot => plannedGuidedMovement('warmup', slot));
  const cooldown = selectedCooldown.slots.map(slot => plannedGuidedMovement('cooldown', slot));
  if (ordered.length) notes.push(...selectedWarmup.notes, ...selectedCooldown.notes);
  const withRoutines = (main: readonly WorkoutExercise[]) => [...warmup, ...main, ...cooldown];

  const exercises: WorkoutExercise[] = [];
  type RecommendationTemplate = (typeof EXERCISE_TEMPLATES)[number] | CardioExerciseTemplate;
  const combined: RecommendationTemplate[] = [];
  // Alternate strength and explicitly selected cardio identities for variety;
  // use only real choices that fit, never substitute a filtered preference.
  for (let index = 0; index < Math.max(ordered.length, cardioTemplates.length); index += 1) {
    if (ordered[index]) combined.push(ordered[index]);
    if (cardioTemplates[index]) combined.push(cardioTemplates[index]);
  }
  for (const template of combined) {
    if (exercises.length >= MAX_RECOMMENDED_MOVEMENTS) break;
    const cardio = 'stage' in template && template.stage === 'cardio';
    const timed = cardio || TIMED_TEMPLATES.has(template.id);
    const description = 'description' in template ? `${template.description} ` : '';
    const exercise: WorkoutExercise = {
      id: newId(), libraryId: template.id, name: template.name,
      muscle: template.primaryMuscles.find(muscle => selectedGroups.some(group => (MUSCLE_FOCUS_OPTIONS.find(option => option.id === group)!.muscles as readonly string[]).includes(muscle))) ?? template.muscle,
      equipment: template.equipment, stage: cardio ? 'cardio' : 'strength', video: null,
      description: cardio ? `${description}Adjust the duration and rest before starting.`
        : `${description}Suggested starting targets. Adjust your sets and repetitions or duration, and choose your own load before starting.`,
      restSeconds: cardio ? 30 : targets.restSeconds,
      sets: Array.from({ length: 1 }, (): PlannedSet => ({
        id: newId(), reps: timed ? null : targets.reps, seconds: cardio ? 30 : timed ? targets.holdSeconds : null,
        weight: null, unit: 'lb', basis: exerciseTracksWeight({ stage: cardio ? 'cardio' : 'strength',
          libraryId: template.id, name: template.name, equipment: template.equipment }) ? 'unspecified' : 'bodyweight',
      })),
    };
    if (estimateWorkoutMinutes({ exercises: withRoutines([...exercises, exercise]) }) <= setup.targetMinutes) exercises.push(exercise);
  }

  // Add a set to each movement in turn, up to three each and only when the
  // explicit planning estimate fits. Do not stretch rest or invent movements
  // just to fill a long target; the returned estimate can remain below it.
  for (let round = 1; round < MAX_RECOMMENDED_SETS; round += 1) {
    let added = false;
    for (let index = 0; index < exercises.length; index += 1) {
      const exercise = exercises[index];
      if (exercise.sets.length >= MAX_RECOMMENDED_SETS) continue;
      const expanded = { ...exercise, sets: [...exercise.sets, { ...exercise.sets[exercise.sets.length - 1], id: newId() }] };
      const proposed = exercises.map((item, itemIndex) => itemIndex === index ? expanded : item);
      if (estimateWorkoutMinutes({ exercises: withRoutines(proposed) }) <= setup.targetMinutes) {
        exercises[index] = expanded;
        added = true;
      }
    }
    if (!added) break;
  }

  // A pair of prep/recovery sections never substitutes for a missing main workout.
  const fullExercises = exercises.some(exercise => exercise.stage === 'strength') ? withRoutines(exercises) : exercises;
  const plan: WorkoutPlan = { ...base, exercises: STAGES.flatMap(stage => fullExercises.filter(exercise => exercise.stage === stage.id)) };
  // These groups have no primary-muscle template in the returned draft, either
  // because of available equipment/catalog coverage or the time budget.
  const uncoveredMuscles = MUSCLE_FOCUS_OPTIONS.filter(option => focus.targetMuscles.includes(option.id)
    && !exercises.some(exercise => exercise.stage === 'strength' && (EXERCISE_TEMPLATES.find(template => template.id === exercise.libraryId)?.primaryMuscles ?? [exercise.muscle])
      .some(muscle => (option.muscles as readonly string[]).includes(muscle)))).map(option => option.label);
  const budgetOmitted = cardioTemplates.filter(template => !exercises.some(exercise => exercise.libraryId === template.id));
  if (budgetOmitted.length) notes.push(`Cardio not included within this time or movement budget: ${budgetOmitted.map(template => template.name).join(', ')}.`);
  const routineEquipment = new Set(fullExercises.filter(exercise => exercise.guidedRoutine)
    .flatMap(exercise => getMovementProfile(exercise.libraryId)?.requiredEquipment ?? [exercise.equipment]));
  const unusedEquipment = setup.availableEquipment.filter(item => !['Bench', 'Exercise mat'].includes(item)
    && !routineEquipment.has(item) && !ordered.some(template => template.requiredEquipment.includes(item))
    && !cardioTemplates.some(template => template.requiredEquipment.includes(item)));
  if (unusedEquipment.length) notes.push(`No reviewed movements match this equipment with your focus and filters: ${unusedEquipment.join(', ')}.`);
  if (setup.availableEquipment.includes('Exercise mat') && !setup.availableEquipment.includes('Bodyweight')) notes.push('An exercise mat is an accessory. Select Bodyweight too to include bodyweight strength and cardio movements.');
  if (setup.healthRestrictions.length) notes.push('Your movement filters were kept during generation. Review exercises you add or change; these filters do not assess medical suitability.');
  if (setup.healthRestrictions.length) notes.push('MoveKit entries without reviewed movement features were excluded from these recommendations.');
  notes.push('Generated movements use beginner catalog variants; intensity changes set targets, not technical difficulty. Other variants remain available for deliberate selection.');
  if (!ordered.length) notes.push('No strength movements matched your focus, equipment and movement filters. Your choices were kept.');
  if (!exercises.length) notes.push('No catalog movements matched these selections. Adjust your choices or add your own exercises.');
  return { plan: withStartingLoads(plan), uncoveredMuscles, estimatedMinutes: estimateWorkoutMinutes(plan), notes };
}
