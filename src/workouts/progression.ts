import { exerciseTracksWeight } from './setRules';
import type { WorkoutExercise, WorkoutSession } from './types';

export function progressionExerciseKey(exercise: WorkoutExercise): string {
  const identity = exercise.libraryId ? `id:${exercise.libraryId}` : `name:${exercise.name.trim().toLocaleLowerCase()}`;
  return `${identity}|${exercise.muscle.trim().toLocaleLowerCase()}|${exercise.equipment.trim().toLocaleLowerCase()}`;
}

/** Four comparable, fully logged exposures are evidence of consistency, not medical readiness. */
export function progressionReviewSessions(exercise: WorkoutExercise, history: readonly WorkoutSession[]): string[] | null {
  if (exercise.stage !== 'strength' || !exercise.sets.length) return null;
  const weighted = exerciseTracksWeight(exercise);
  const recent = history.filter(session => session.status === 'completed'
    && session.plan.exercises.some(prior => progressionExerciseKey(prior) === progressionExerciseKey(exercise)))
    .sort((a, b) => Date.parse(b.finishedAt ?? b.startedAt) - Date.parse(a.finishedAt ?? a.startedAt))
    .filter((session, index, rows) => rows.findIndex(row => row.id === session.id) === index).slice(0, 4);
  if (recent.length !== 4) return null;
  // A return after a long gap is not a reason to suggest increasing load.
  const latest = Date.parse(recent[0].finishedAt ?? recent[0].startedAt);
  if (!Number.isFinite(latest) || Date.now() - latest > 21 * 86400_000) return null;
  const observations = recent.map(session => {
    const prior = session.plan.exercises.find(item => progressionExerciseKey(item) === progressionExerciseKey(exercise))!;
    if (prior.sets.length !== exercise.sets.length) return null;
    return prior.sets.map((set, index) => {
      const row = session.results.find(result => result.exerciseId === prior.id && result.setId === set.id);
      const current = exercise.sets[index];
      if (!row || (set.reps === null) !== (current.reps === null)) return null;
      const work = set.reps !== null ? row.reps : row.seconds;
      const target = set.reps ?? set.seconds;
      if (work === null || target === null || !Number.isFinite(work) || work <= 0 || work < target) return null;
      if (weighted && (row.weight === null || !Number.isFinite(row.weight) || row.weight <= 0
        || !['lb', 'kg'].includes(row.unit) || !['per_hand', 'total'].includes(row.basis))) return null;
      return { work, weight: weighted ? row.weight! * (row.unit === 'lb' ? 0.45359237 : 1) : 1,
        basis: weighted ? row.basis : 'bodyweight', timed: set.reps === null };
    });
  });
  if (observations.some(rows => !rows || rows.some(row => !row))) return null;
  for (let index = 0; index < exercise.sets.length; index++) {
    const rows = observations.map(sets => sets![index]!);
    const baseline = rows[rows.length - 1];
    const planned = exercise.sets[index];
    const plannedWork = planned.reps ?? planned.seconds;
    if (plannedWork !== null && plannedWork > rows[0].work) return null;
    if (weighted && planned.weight !== null && planned.basis === rows[0].basis
      && planned.weight * (planned.unit === 'lb' ? 0.45359237 : 1) > rows[0].weight * 1.025) return null;
    if (rows.some(row => row.basis !== baseline.basis)) return null;
    // Compare reps and load separately: a load drop cannot be hidden by extra reps.
    const work = rows.map(row => row.work), loads = rows.map(row => row.weight);
    if (Math.max(...loads) / Math.min(...loads) > 1.025) return null;
    if (Math.max(...work) - Math.min(...work) >= (baseline.timed ? 5 : 1)) return null;
  }
  return recent.map(session => session.id);
}

export function hasProgressionOpportunity(exercise: WorkoutExercise, history: readonly WorkoutSession[]): boolean {
  return progressionReviewSessions(exercise, history) !== null;
}

export const PROGRESSION_VOICE_CUE = "Your logged results have been consistent for this exercise. If your form feels controlled and this feels comfortable, consider a small increase in reps or weight. Keep your current target if it feels challenging.";
