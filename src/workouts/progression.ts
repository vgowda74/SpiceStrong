import { exerciseTracksWeight } from './setRules';
import type { WorkoutExercise, WorkoutSession } from './types';

function exerciseKey(exercise: WorkoutExercise): string {
  const identity = exercise.libraryId ? `id:${exercise.libraryId}` : `name:${exercise.name.trim().toLocaleLowerCase()}`;
  return `${identity}|${exercise.muscle.trim().toLocaleLowerCase()}|${exercise.equipment.trim().toLocaleLowerCase()}`;
}

/** Suggest progression only after four completed exposures that exceeded the planned target. */
export function hasProgressionOpportunity(exercise: WorkoutExercise, history: readonly WorkoutSession[]): boolean {
  if (exercise.stage !== 'strength') return false;
  const observations = history
    .filter(session => session.status === 'completed')
    .sort((a, b) => new Date(b.finishedAt ?? b.startedAt).getTime() - new Date(a.finishedAt ?? a.startedAt).getTime())
    .flatMap(session => {
      const prior = session.plan.exercises.find(candidate => exerciseKey(candidate) === exerciseKey(exercise));
      if (!prior || prior.stage !== 'strength') return [];
      const rows = prior.sets.map(set => session.results.find(result => result.exerciseId === prior.id && result.setId === set.id));
      if (rows.some(row => !row)) return [{ qualifies: false, score: 0 }];
      const qualifies = prior.sets.every((set, index) => {
        const result = rows[index]!;
        if (set.reps !== null) {
          if (result.reps === null || result.reps < set.reps + 1) return false;
          return !exerciseTracksWeight(prior) || (result.weight !== null && result.weight > 0);
        }
        return set.seconds !== null && result.seconds !== null && result.seconds >= set.seconds + 5;
      });
      const weighted = exerciseTracksWeight(prior);
      const score = rows.reduce((total, row) => {
        const result = row!;
        const work = result.reps ?? result.seconds ?? 0;
        const load = weighted && result.weight !== null ? result.weight * (result.unit === 'lb' ? 0.45359237 : 1) : 1;
        return total + work * load;
      }, 0) / Math.max(rows.length, 1);
      return [{ qualifies, score }];
    });
  const recent = observations.slice(0, 4);
  if (recent.length < 4 || !recent.every(item => item.qualifies)) return false;
  const previousAverage = recent.slice(1).reduce((sum, item) => sum + item.score, 0) / 3;
  return recent[0].score >= previousAverage * 0.95;
}
