import { emptyPlan, newId } from './domain';
import { EXERCISE_TEMPLATES } from './exercises';
import { MUSCLE_FOCUS_OPTIONS, parseWorkoutFocus, type MuscleFocusId } from './muscleFocus';
import { parseWorkoutSetup, type WorkoutIntensity, type WorkoutLocation } from './setup';
import type { PlannedSet, WorkoutArea, WorkoutExercise, WorkoutPlan } from './types';

export interface WorkoutRecommendationOptions {
  location: WorkoutLocation;
  targetMinutes: number;
  intensity: WorkoutIntensity;
  availableEquipment: readonly string[];
  area: WorkoutArea;
  targetMuscles: readonly MuscleFocusId[];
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
const GROUP_ORDER: readonly MuscleFocusId[] = ['quads', 'back', 'chest', 'hamstrings', 'shoulders', 'glutes', 'abs', 'biceps', 'triceps', 'calves', 'forearms', 'lower_back'];
const TIMED_TEMPLATES = new Set(['plank', 'side-plank']);

/**
 * Rough planning estimate: three seconds per repetition when no set duration is
 * supplied, each planned rest except after the workout's very last set, 30
 * seconds between movements and 60 seconds of setup. Rest uses the per-set
 * override or the exercise default, matching session advancement. Actual pace,
 * pauses and optional warm-up/cooldown can differ.
 */
export function estimateWorkoutMinutes(plan: Pick<WorkoutPlan, 'exercises'>): number {
  if (!plan.exercises.length) return 0;
  const workAndRest = plan.exercises.reduce((total, exercise, exerciseIndex) => total
    + exercise.sets.reduce((sum, set) => sum + (set.seconds ?? (set.reps ?? 0) * 3), 0)
    + exercise.sets.reduce((sum, set, setIndex) => sum
      + (exerciseIndex === plan.exercises.length - 1 && setIndex === exercise.sets.length - 1
        ? 0 : set.restSeconds ?? exercise.restSeconds), 0), 0);
  const seconds = 60 + workAndRest + Math.max(0, plan.exercises.length - 1) * 30;
  return Math.round(seconds / 60 * 10) / 10;
}

/** Select only existing library identities; missing coverage remains explicit. */
export function createRecommendedWorkout(options: WorkoutRecommendationOptions): {
  plan: WorkoutPlan;
  uncoveredMuscles: string[];
  estimatedMinutes: number;
} {
  const setup = parseWorkoutSetup(options.location, options.targetMinutes, options.intensity, options.availableEquipment);
  const focus = parseWorkoutFocus(options.area, options.targetMuscles.join(','));
  const targets = INTENSITY_TARGETS[setup.intensity];
  const selectedGroups = GROUP_ORDER.filter(id => focus.targetMuscles.includes(id));
  const groups = selectedGroups.map(id => {
    const names = MUSCLE_FOCUS_OPTIONS.find(option => option.id === id)!.muscles as readonly string[];
    return EXERCISE_TEMPLATES.filter(template => names.includes(template.muscle)
      && setup.availableEquipment.includes(template.equipment)
      // Dumbbells alone do not imply that the user owns a weight bench.
      && template.id !== 'bench-press');
  });
  const ordered: (typeof EXERCISE_TEMPLATES)[number][] = [];
  const seen = new Set<string>();
  for (let round = 0; round < Math.max(0, ...groups.map(group => group.length)); round += 1) {
    groups.forEach(group => {
      const template = group[round];
      if (template && !seen.has(template.id)) { seen.add(template.id); ordered.push(template); }
    });
  }

  const exercises: WorkoutExercise[] = [];
  // Start with one set per movement so the draft reaches distinct selected
  // groups before spending its budget on more sets of an earlier movement.
  for (const template of ordered) {
    if (exercises.length >= MAX_RECOMMENDED_MOVEMENTS) break;
    const timed = TIMED_TEMPLATES.has(template.id);
    const exercise: WorkoutExercise = {
      id: newId(), libraryId: template.id, name: template.name, muscle: template.muscle,
      equipment: template.equipment, stage: 'strength', video: null,
      description: 'Suggested starting targets. Adjust your sets and repetitions or duration, and choose your own load before starting.',
      restSeconds: targets.restSeconds,
      sets: Array.from({ length: 1 }, (): PlannedSet => ({
        id: newId(), reps: timed ? null : targets.reps, seconds: timed ? targets.holdSeconds : null,
        weight: null, unit: 'lb', basis: template.equipment === 'Bodyweight' ? 'bodyweight' : 'unspecified',
      })),
    };
    if (estimateWorkoutMinutes({ exercises: [...exercises, exercise] }) <= setup.targetMinutes) exercises.push(exercise);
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
      if (estimateWorkoutMinutes({ exercises: proposed }) <= setup.targetMinutes) {
        exercises[index] = expanded;
        added = true;
      }
    }
    if (!added) break;
  }

  const plan: WorkoutPlan = {
    ...emptyPlan(), ...setup, ...focus, workoutType: 'strength', exercises,
    name: `${setup.targetMinutes} min ${setup.location === 'home' ? 'Home' : 'Gym'} Strength`,
  };
  // These groups have no primary-muscle template in the returned draft, either
  // because of available equipment/catalog coverage or the time budget.
  const uncoveredMuscles = MUSCLE_FOCUS_OPTIONS.filter(option => focus.targetMuscles.includes(option.id)
    && !exercises.some(exercise => (option.muscles as readonly string[]).includes(exercise.muscle))).map(option => option.label);
  return { plan, uncoveredMuscles, estimatedMinutes: estimateWorkoutMinutes(plan) };
}
