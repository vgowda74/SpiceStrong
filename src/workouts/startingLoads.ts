import { getMoveKitExercise } from './moveKitCatalog';
import { exerciseTracksWeight } from './setRules';
import type { PlannedSet, WorkoutExercise, WorkoutPlan, WorkoutSession } from './types';

type StartingLoad = NonNullable<WorkoutExercise['startingLoad']>;
export const STARTING_LOAD_GUIDANCE = 'Start with a light weight you can lift comfortably with controlled form. Adjust it if it feels too easy or too difficult.';
// Small editable examples, not estimates of an individual's strength. Do not
// infer a bar's mass, a machine's minimum, assistance, or a cable's pulley ratio.
const LIGHT_LOADS: Readonly<Record<string, { lb: number; kg: number }>> = {
  Dumbbells: { lb: 2, kg: 1 }, Kettlebell: { lb: 5, kg: 2 },
  'Weight Plate': { lb: 2.5, kg: 1 }, 'Medicine Ball': { lb: 2.5, kg: 1 },
  Backpack: { lb: 2.5, kg: 1 }, 'Wrist Roller': { lb: 1, kg: 0.5 },
};
function matchesSuggestion(exercise: WorkoutExercise, set: PlannedSet): boolean {
  const suggestion = exercise.startingLoad;
  return !!suggestion && suggestion.libraryId === exercise.libraryId && suggestion.weight === set.weight
    && suggestion.unit === set.unit && suggestion.basis === set.basis;
}
function lightDefault(exercise: WorkoutExercise): StartingLoad | undefined {
  const movement = exercise.libraryId ? getMoveKitExercise(exercise.libraryId) : undefined;
  if (!movement || !exerciseTracksWeight(exercise)) return;
  const freeWeight = movement.requiredEquipment.filter(item => LIGHT_LOADS[item]);
  if (freeWeight.length !== 1 || movement.requiredEquipment.some(item => ['Machine', 'Cable', 'Barbell', 'Landmine', 'Sled'].includes(item))) return;
  const implement = freeWeight[0];
  // Unknown quantities cannot silently become per-hand or total prescriptions.
  if ((implement === 'Dumbbells' || implement === 'Kettlebell') && ![1, 2].includes(movement.implementsNeeded ?? 0)) return;
  const unit = exercise.sets[0]?.unit ?? 'lb';
  return { source: 'light_default', libraryId: movement.id, weight: LIGHT_LOADS[implement][unit], unit,
    basis: (implement === 'Dumbbells' || implement === 'Kettlebell') && movement.implementsNeeded === 2 ? 'per_hand' : 'total' };
}
/** Only actual logged loads for the exact library variant are eligible. */
export function withStartingLoads(plan: WorkoutPlan, history: readonly WorkoutSession[] = []): WorkoutPlan {
  const logged = new Map<string, StartingLoad>();
  for (const session of history) for (const result of session.results ?? []) {
    const exercise = session.plan.exercises.find(item => item.id === result.exerciseId);
    if (!exercise?.libraryId || !exerciseTracksWeight(exercise) || result.weight === null || !Number.isFinite(result.weight)
      || result.weight <= 0 || result.weight > 2000 || !['lb', 'kg'].includes(result.unit)
      || result.basis !== 'per_hand' && result.basis !== 'total' || !Number.isFinite(Date.parse(result.completedAt))) continue;
    const previous = logged.get(exercise.libraryId);
    if (previous && Date.parse(previous.recordedAt!) >= Date.parse(result.completedAt)) continue;
    logged.set(exercise.libraryId, { source: 'logged', libraryId: exercise.libraryId, weight: result.weight,
      unit: result.unit, basis: result.basis, recordedAt: result.completedAt });
  }
  return { ...plan, exercises: plan.exercises.map(exercise => {
    if (!exerciseTracksWeight(exercise)) return exercise;
    const suggestion = (exercise.libraryId ? logged.get(exercise.libraryId) : undefined) ?? lightDefault(exercise);
    if (!suggestion) return exercise;
    let changed = false;
    const sets = exercise.sets.map(set => {
      if (set.weight !== null && !(exercise.startingLoad?.source === 'light_default' && matchesSuggestion(exercise, set))) return set;
      changed = true;
      return { ...set, weight: suggestion.weight, unit: suggestion.unit, basis: suggestion.basis };
    });
    return changed ? { ...exercise, sets, startingLoad: suggestion } : exercise;
  }) };
}
export function startingLoadNote(exercise: WorkoutExercise): string | undefined {
  if (exerciseTracksWeight(exercise) && exercise.sets.some(set => set.weight === null)) return STARTING_LOAD_GUIDANCE;
  if (!exercise.sets.some(set => matchesSuggestion(exercise, set))) return;
  return exercise.startingLoad?.source === 'logged' ? 'Previous logged load · review and adjust before starting.'
    : `Light starter example · ${STARTING_LOAD_GUIDANCE}`;
}
export function plannedLoadLabel(set: PlannedSet): string {
  if (set.weight === null) return set.basis === 'bodyweight' ? 'Bodyweight' : 'Choose load';
  return `${set.weight} ${set.unit}${set.basis === 'per_hand' ? ' per hand' : set.basis === 'total' ? ' total' : ''}`;
}
