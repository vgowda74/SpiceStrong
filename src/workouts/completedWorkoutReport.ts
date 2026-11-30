import type { SetComparison } from './setComparisons';
import type { WorkoutExercise, WorkoutSession } from './types';
import { workoutMuscleImageKey } from './muscleImages';

export type WorkoutReportMetric = { label: string; value: string };
export type WorkoutReportSet = {
  number: number; effort: string; load: string; progress: string;
  effortTrend?: string; weightTrend?: string; trend?: string;
};
export type WorkoutReportExercise = {
  title: string; stage: string; muscle: string; equipment: string;
  imageKey?: string; muscleKey?: string;
  status: 'Completed' | 'In progress' | 'Not completed' | 'Skipped';
  sets: WorkoutReportSet[]; notes: string[]; comparedWith?: string;
};
export type CompletedWorkoutReport = {
  title: string; started: string; finished: string; endedEarly: boolean; kind: 'strength' | 'running';
  metrics: WorkoutReportMetric[]; muscles: string[]; exercises: WorkoutReportExercise[];
  warmup?: { status: 'Completed' | 'Partially completed' | 'Skipped' | 'Not completed' };
  cooldown?: { status: 'Completed' | 'Partially completed' | 'Skipped' | 'Not completed' };
  comparisonUnavailable: boolean;
  heartRate?: NonNullable<WorkoutSession['healthMetrics']>;
  running?: { run: string; recovery: string; intervals: { label: string; duration: string }[];
    feedback?: { effort: string; pain: string; recovery: string } };
};
type Comparison = { previousSession: WorkoutSession | null; bySetId: Readonly<Record<string, SetComparison>> };
export type WorkoutReportOptions = {
  activeCalories?: number;
  comparisons?: ReadonlyMap<string, Comparison>;
  comparisonUnavailable?: boolean;
  running?: { runSeconds: number; walkSeconds: number; intervals: { phase: 'run' | 'walk'; seconds: number }[] };
  locale?: string;
};
const stageLabels: Record<string, string> = { warmup: 'Warm-up', strength: 'Strength', cardio: 'Cardio', cooldown: 'Cooldown' };
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const numberText = (value: number, locale?: string) => value.toLocaleString(locale, { maximumFractionDigits: 20 });
const dateText = (value: string | null, locale?: string) => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString(locale, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '-';
export function workoutReportDuration(seconds: number): string {
  if (!finite(seconds) || seconds < 0) return '-';
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), remainder = total % 60;
  return [hours ? `${hours}h` : '', `${minutes}m`, remainder ? `${remainder}s` : ''].filter(Boolean).join(' ');
}
function exerciseStatus(session: WorkoutSession, exercise: WorkoutExercise): WorkoutReportExercise['status'] {
  if (session.completedExercises?.some(marker => marker.exerciseId === exercise.id && marker.skipped)) return 'Skipped';
  const actual = session.results.filter(row => row.exerciseId === exercise.id);
  return session.completedExercises?.some(marker => marker.exerciseId === exercise.id && !marker.skipped)
    || exercise.sets.length > 0 && exercise.sets.every(set => actual.some(row => row.setId === set.id))
    ? 'Completed' : actual.length ? 'In progress' : 'Not completed';
}

/** Snapshot only: no fetches, AI calls, inferred weights or substituted planned sets. */
export function createCompletedWorkoutReport(session: WorkoutSession, options: WorkoutReportOptions = {}): CompletedWorkoutReport {
  if (session.status !== 'completed' || !session.finishedAt) throw new Error('Finish the workout before sharing its report.');
  const locale = options.locale;
  const seconds = Math.max(0, Math.round((Date.parse(session.finishedAt) - Date.parse(session.startedAt)) / 1000));
  const volume = session.results.reduce((sum, row) => sum + (finite(row.weight) && row.weight > 0 && finite(row.reps) && row.reps > 0
    ? row.weight * row.reps * (row.unit === 'kg' ? 2.2046226218 : 1) : 0), 0);
  const activeCalories = finite(session.healthMetrics?.activeCalories) && session.healthMetrics!.activeCalories! >= 0
    ? session.healthMetrics!.activeCalories : finite(options.activeCalories) && options.activeCalories >= 0 ? options.activeCalories : undefined;
  const allExercises = session.plan.exercises.map(exercise => {
    const actualById = new Map(session.results.filter(row => row.exerciseId === exercise.id && row.setId).map(row => [row.setId, row]));
    const ids = [...new Set([...exercise.sets.map(set => set.id).filter(Boolean), ...actualById.keys()])];
    const comparison = options.comparisons?.get(exercise.id);
    const sets = ids.flatMap((id, index) => {
      const row = actualById.get(id);
      if (!row) return [];
      const change = comparison?.bySetId[id];
      const effort = [finite(row.reps) ? `${numberText(row.reps, locale)} reps` : '', finite(row.seconds) ? `${numberText(row.seconds, locale)}s` : ''].filter(Boolean).join(' / ') || '-';
      const load = finite(row.weight) ? `${numberText(row.weight, locale)} ${row.unit}${row.basis === 'per_hand' ? ' / hand' : row.basis === 'total' ? ' total' : ''}`
        : row.basis === 'bodyweight' ? 'Bodyweight' : '-';
      const progress = change?.isNew ? 'New set' : change?.trend === 'up' ? 'Up' : change?.trend === 'down' ? 'Down'
        : change?.trend === 'mixed' ? 'Mixed' : change?.trend === 'same' ? 'Same' : '-';
      return [{ number: index + 1, effort, load, progress, effortTrend: row.reps !== null ? change?.repsTrend : change?.secondsTrend,
        weightTrend: change?.weightTrend, trend: change?.trend }];
    });
    return { title: exercise.name || stageLabels[exercise.stage], stage: stageLabels[exercise.stage],
      ...(exercise.stage === 'strength' ? { imageKey: exercise.id, muscleKey: workoutMuscleImageKey(exercise.muscle || 'Full body') } : {}),
      muscle: exercise.muscle || (exercise.stage === 'strength' ? 'Muscle group not specified' : 'Full body'),
      equipment: exercise.equipment || '-', status: exerciseStatus(session, exercise), sets,
      notes: session.notes.filter(note => note.exerciseId === exercise.id).map(note => note.transcript),
      ...(comparison?.previousSession && sets.some(set => set.progress !== '-')
        ? { comparedWith: dateText(comparison.previousSession.startedAt, locale) } : {}) };
  });
  const muscles = [...new Set(session.plan.exercises.filter(exercise => exercise.stage === 'strength'
    && (session.completedExercises?.some(marker => marker.exerciseId === exercise.id && !marker.skipped)
      || session.results.some(row => row.exerciseId === exercise.id))).map(exercise => exercise.muscle).filter(Boolean))];
  const routineSummary = (stage: 'warmup' | 'cooldown'): CompletedWorkoutReport['warmup'] => {
    const entries = allExercises.filter(exercise => exercise.stage === stageLabels[stage]);
    if (!entries.length) return undefined;
    const ids = new Set(session.plan.exercises.filter(exercise => exercise.stage === stage).map(exercise => exercise.id));
    const hasActivity = entries.some(exercise => exercise.status === 'Completed' || exercise.status === 'In progress')
      || session.results.some(row => ids.has(row.exerciseId)) || !!session.completedSets?.some(row => ids.has(row.exerciseId));
    return { status: entries.every(exercise => exercise.status === 'Completed') ? 'Completed'
      : hasActivity ? 'Partially completed' : entries.every(exercise => exercise.status === 'Skipped') ? 'Skipped' : 'Not completed' };
  };
  const warmup = routineSummary('warmup'), cooldown = routineSummary('cooldown');
  const exercises = allExercises.filter(exercise => exercise.stage !== stageLabels.warmup && exercise.stage !== stageLabels.cooldown);
  const completed = allExercises.filter(exercise => exercise.status === 'Completed').length;
  const running = session.plan.workoutType === 'running';
  const metrics: WorkoutReportMetric[] = [
    { label: 'Duration', value: workoutReportDuration(seconds) },
    { label: 'Active calories', value: activeCalories === undefined ? '-' : `${Math.round(activeCalories).toLocaleString(locale)} kcal` },
    ...(!running ? [
      { label: 'Load volume', value: volume > 0 ? `${Math.round(volume).toLocaleString(locale)} lb-reps` : '-' },
      { label: 'Load per minute', value: volume > 0 && seconds > 0 ? `${Math.round(volume / (seconds / 60)).toLocaleString(locale)} lb-reps/min` : '-' },
      { label: 'Sets logged', value: String(session.results.length) },
      { label: 'Reps logged', value: String(session.results.reduce((sum, row) => sum + (finite(row.reps) ? row.reps : 0), 0)) },
      { label: 'Exercises completed', value: `${completed} / ${session.plan.exercises.length}` },
    ] : []),
  ];
  const heart = session.healthMetrics;
  const heartRate = heart && (finite(heart.averageHeartRate) || finite(heart.maxHeartRate) || heart.heartRateZoneMinutes !== undefined) ? { ...heart } : undefined;
  return { title: session.plan.name, started: dateText(session.startedAt, locale), finished: dateText(session.finishedAt, locale),
    endedEarly: !!session.endedEarly, kind: running ? 'running' : 'strength', metrics, muscles, exercises, ...(warmup ? { warmup } : {}), ...(cooldown ? { cooldown } : {}),
    comparisonUnavailable: !!options.comparisonUnavailable, ...(heartRate ? { heartRate } : {}),
    ...(running && options.running ? { running: {
      run: workoutReportDuration(options.running.runSeconds), recovery: workoutReportDuration(options.running.walkSeconds),
      intervals: options.running.intervals.map(interval => ({ label: interval.phase === 'run' ? 'Run' : 'Walk / recover', duration: workoutReportDuration(interval.seconds) })),
      ...(session.runningFeedback ? { feedback: { effort: session.runningFeedback.effort,
        pain: session.runningFeedback.pain ? 'Reported' : 'Not reported', recovery: session.runningFeedback.extraRecovery ? 'Requested' : 'Not requested' } } : {}),
    } } : {}),
  };
}
