import { canonicalMoveKitEquipment, getMoveKitExercise } from './moveKitCatalog';
import { resolveMoveKitExercise } from './moveKitCompatibility';
import { exerciseTracksWeight, exerciseUsesTimedSets } from './setRules';
import type { LoggedSet, PlannedSet, WorkoutExercise, WorkoutPlan, WorkoutSession } from './types';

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
  return !!suggestion && suggestion.libraryId === (exercise.libraryId ?? '') && suggestion.weight === set.weight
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
function exerciseHistoryKey(exercise: WorkoutExercise): string | undefined {
  if (exercise.stage !== 'strength') return;
  const resolved = resolveMoveKitExercise(exercise);
  if (resolved) return resolved.id;
  // Never merge an invalid catalog variant into a similarly named movement.
  if (exercise.libraryId?.startsWith('movekit:')) return;
  const equipment = canonicalMoveKitEquipment(exercise.equipment).trim().toLowerCase();
  const name = exercise.name.trim().replace(/\s+/g, ' ').toLowerCase();
  return name && equipment ? JSON.stringify([exercise.libraryId ?? '', name, equipment]) : undefined;
}
function validEffort(value: number | null, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= maximum;
}
/** Keep reps and load from one actual set, never combine independent maxima.
 * Heaviest load wins; equal loads use the most reps (or seconds for holds).
 * Search the latest exposure only, not an older all-time personal record.
 */
function recentBestSets(history: readonly WorkoutSession[]): Map<string, LoggedSet> {
  const best = new Map<string, LoggedSet>();
  const sessions = history.filter(session => ['completed', 'incomplete'].includes(session.status)
    && Number.isFinite(Date.parse(session.startedAt)))
    .slice().sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  for (const session of sessions) {
    const groups = new Map<string, { exercise: WorkoutExercise; rows: LoggedSet[] }>();
    for (const exercise of session.plan.exercises) {
      const key = exerciseHistoryKey(exercise);
      if (!key || best.has(key)) continue;
      const group = groups.get(key) ?? { exercise, rows: [] };
      // The last log for a set is authoritative if older records contain duplicates.
      const rows = new Map<string, LoggedSet>();
      for (const result of session.results ?? []) if (result.exerciseId === exercise.id) rows.set(result.setId, result);
      group.rows.push(...rows.values()); groups.set(key, group);
    }
    for (const [key, { exercise, rows }] of groups) {
      const weighted = exerciseTracksWeight(exercise);
      const timed = exerciseUsesTimedSets(exercise);
      const eligible = rows.filter(row => Number.isFinite(Date.parse(row.completedAt))
        && validEffort(timed ? row.seconds : row.reps, timed ? 7200 : 1000)
        && (!weighted || typeof row.weight === 'number' && Number.isFinite(row.weight)
          && row.weight > 0 && row.weight <= 2000 && ['lb', 'kg'].includes(row.unit)
          && (row.basis === 'per_hand' || row.basis === 'total')));
      if (!eligible.length) continue;
      // Per-hand and total loads are different conventions. Use the latest one.
      const latest = eligible.slice().sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))[0];
      const comparable = eligible.filter(row => !weighted || row.basis === latest.basis);
      const loadKg = (row: LoggedSet) => weighted ? row.weight! * (row.unit === 'lb' ? 0.45359237 : 1) : 0;
      comparable.sort((a, b) => {
        const difference = loadKg(b) - loadKg(a);
        const tolerance = a.unit === b.unit ? 0.001 : 0.1;
        return Math.abs(difference) > tolerance ? difference
          : (timed ? b.seconds! - a.seconds! : b.reps! - a.reps!)
            || Date.parse(b.completedAt) - Date.parse(a.completedAt);
      });
      best.set(key, comparable[0]);
    }
  }
  return best;
}
/** Seed editable targets from actual history, keeping the plan's number of sets. */
export function withStartingLoads(plan: WorkoutPlan, history: readonly WorkoutSession[] = [],
  options: { refreshExisting?: boolean } = {}): WorkoutPlan {
  const logged = recentBestSets(history);
  return { ...plan, exercises: plan.exercises.map(exercise => {
    const key = exerciseHistoryKey(exercise);
    const previous = key ? logged.get(key) : undefined;
    if (previous) {
      const weighted = exerciseTracksWeight(exercise);
      const timed = exerciseUsesTimedSets(exercise);
      let changed = false;
      const sets: PlannedSet[] = exercise.sets.map(set => {
        if (!options.refreshExisting && weighted && set.weight !== null
          && !(exercise.startingLoad?.source === 'light_default' && matchesSuggestion(exercise, set))) return set;
        changed = true;
        return { ...set, reps: timed ? null : previous.reps, seconds: timed ? previous.seconds : null,
          weight: weighted ? previous.weight : null, unit: weighted ? previous.unit : set.unit,
          basis: weighted ? previous.basis : 'bodyweight' };
      });
      const startingLoad: StartingLoad | undefined = weighted && previous.weight !== null
        && (previous.basis === 'per_hand' || previous.basis === 'total')
        ? { source: 'logged', libraryId: exercise.libraryId ?? '', weight: previous.weight,
          unit: previous.unit, basis: previous.basis, recordedAt: previous.completedAt } : undefined;
      return changed ? { ...exercise, sets, startingLoad } : exercise;
    }
    if (!exerciseTracksWeight(exercise)) return exercise;
    const suggestion = lightDefault(exercise);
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
  return exercise.startingLoad?.source === 'logged' ? 'Best set from your last session · review and adjust before starting.'
    : `Light starter example · ${STARTING_LOAD_GUIDANCE}`;
}
export function plannedLoadLabel(set: PlannedSet): string {
  if (set.weight === null) return set.basis === 'bodyweight' ? 'Bodyweight' : 'Choose load';
  return `${set.weight} ${set.unit}${set.basis === 'per_hand' ? ' per hand' : set.basis === 'total' ? ' total' : ''}`;
}
