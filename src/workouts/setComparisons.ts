import { canonicalMoveKitEquipment } from './moveKitCatalog';
import { resolveMoveKitExercise } from './moveKitCompatibility';
import type { LoggedSet, WorkoutExercise, WorkoutSession } from './types';

export type SetMetricTrend = 'up' | 'down' | 'same' | 'none';
export type SetTrend = SetMetricTrend | 'mixed';

export interface SetComparison {
  trend: SetTrend;
  isNew: boolean;
  repsTrend: SetMetricTrend;
  secondsTrend: SetMetricTrend;
  weightTrend: SetMetricTrend;
}

const normalized = (value: string): string => value.trim().replace(/\s+/g, ' ').toLowerCase();
const noComparison = (): SetComparison => ({
  trend: 'none', isNew: false, repsTrend: 'none', secondsTrend: 'none', weightTrend: 'none',
});

function sameExercise(current: WorkoutExercise, previous: WorkoutExercise): boolean {
  const currentIdentity = resolveMoveKitExercise(current);
  const previousIdentity = resolveMoveKitExercise(previous);
  if (currentIdentity || previousIdentity) {
    return !!currentIdentity && !!previousIdentity && currentIdentity.id === previousIdentity.id;
  }
  // An invalid/unknown catalog ID must not acquire a baseline from a different
  // variant merely because its visible label happens to match.
  if (current.libraryId?.startsWith('movekit:') || previous.libraryId?.startsWith('movekit:')) return false;
  if (current.libraryId && previous.libraryId && current.libraryId !== previous.libraryId) return false;
  const name = normalized(current.name);
  const equipment = normalized(canonicalMoveKitEquipment(current.equipment));
  return !!name && !!equipment && name === normalized(previous.name)
    && equipment === normalized(canonicalMoveKitEquipment(previous.equipment));
}

function hasRecordedActivity(session: WorkoutSession, exercise: WorkoutExercise): boolean {
  return session.results.some(row => row.exerciseId === exercise.id)
    || !!session.completedSets?.some(row => row.exerciseId === exercise.id)
    || !!session.completedExercises?.some(row => row.exerciseId === exercise.id);
}

/** Planned slots retain their ordinal even when an earlier slot was not logged.
 * Extra actual set IDs follow the planned slots in first recorded array order.
 * Callers rendering extra rows should use this same order, not filter out holes.
 */
function orderedSetIds(session: WorkoutSession, exercise: WorkoutExercise): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const set of exercise.sets) {
    if (set.id && !seen.has(set.id)) { seen.add(set.id); ids.push(set.id); }
  }
  for (const row of session.results) {
    if (row.exerciseId === exercise.id && row.setId && !seen.has(row.setId)) {
      seen.add(row.setId); ids.push(row.setId);
    }
  }
  return ids;
}

/** Duplicate IDs should not normally occur; the last stored actual is authoritative. */
function actualSets(session: WorkoutSession, exercise: WorkoutExercise): Map<string, LoggedSet> {
  const rows = new Map<string, LoggedSet>();
  for (const row of session.results) {
    if (row.exerciseId === exercise.id && row.setId) rows.set(row.setId, row);
  }
  return rows;
}

function validCount(value: number | null, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= maximum;
}

function hasActualEffort(row: LoggedSet | undefined): row is LoggedSet {
  return !!row && Number.isFinite(Date.parse(row.completedAt))
    && (validCount(row.reps, 1000) || validCount(row.seconds, 7200));
}

function compareCount(current: number | null, previous: number | null, maximum: number): SetMetricTrend {
  if (!validCount(current, maximum) || !validCount(previous, maximum)) return 'none';
  return current > previous ? 'up' : current < previous ? 'down' : 'same';
}

function hasComparableLoad(row: LoggedSet): boolean {
  return typeof row.weight === 'number' && Number.isFinite(row.weight) && row.weight >= 0 && row.weight <= 2000
    && (row.unit === 'kg' || row.unit === 'lb')
    && (row.basis === 'per_hand' || row.basis === 'total' || row.basis === 'unspecified');
}

function compareWeight(current: LoggedSet, previous: LoggedSet): SetMetricTrend {
  if (!hasComparableLoad(current) || !hasComparableLoad(previous) || current.basis !== previous.basis) return 'none';
  const currentKg = current.weight! * (current.unit === 'lb' ? 0.45359237 : 1);
  const previousKg = previous.weight! * (previous.unit === 'lb' ? 0.45359237 : 1);
  // The app stores converted loads to three decimals. Cross-unit values may also
  // be rounded by the logger (for example, 10 kg and 22 lb are effectively equal).
  // Keep the wider tolerance below normal 0.5 kg / 1 lb load increments.
  const toleranceKg = current.unit === previous.unit ? 0.001 : 0.1;
  const difference = currentKg - previousKg;
  return Math.abs(difference) <= toleranceKg ? 'same' : difference > 0 ? 'up' : 'down';
}

function combinedTrend(trends: readonly SetMetricTrend[]): SetTrend {
  const up = trends.includes('up');
  const down = trends.includes('down');
  return up && down ? 'mixed' : up ? 'up' : down ? 'down' : trends.includes('same') ? 'same' : 'none';
}

/** Compare actual sets with the most recent completed, earlier exposure to this
 * exact movement. Completion markers without actual values deliberately retain
 * a neutral baseline instead of silently reaching back to an older workout.
 * No planned target is substituted for a missing logged value.
 */
export function getExerciseSetComparisons(
  current: WorkoutSession,
  exercise: WorkoutExercise,
  history: readonly WorkoutSession[],
): { previousSession: WorkoutSession | null; bySetId: Readonly<Record<string, SetComparison>> } {
  const currentIds = orderedSetIds(current, exercise);
  const bySetId: Record<string, SetComparison> = Object.create(null);
  for (const id of currentIds) bySetId[id] = noComparison();
  const currentStart = Date.parse(current.startedAt);
  if (!Number.isFinite(currentStart)) return { previousSession: null, bySetId };

  let previousSession: WorkoutSession | null = null;
  let previousMatches: WorkoutExercise[] = [];
  let latestStart = -Infinity;
  let latestFinish = -Infinity;
  for (const session of history) {
    const started = Date.parse(session.startedAt);
    const finished = session.finishedAt ? Date.parse(session.finishedAt) : NaN;
    if (session.id === current.id || session.status !== 'completed' || !Number.isFinite(started)
      || started >= currentStart || (Number.isFinite(finished) && finished > currentStart)) continue;
    const matches = session.plan.exercises.filter(candidate => sameExercise(exercise, candidate)
      && hasRecordedActivity(session, candidate));
    if (!matches.length) continue;
    const finishOrder = Number.isFinite(finished) ? finished : started;
    if (started > latestStart || (started === latestStart && finishOrder > latestFinish)) {
      previousSession = session;
      previousMatches = matches;
      latestStart = started;
      latestFinish = finishOrder;
    }
  }
  if (!previousSession) return { previousSession: null, bySetId };

  // When a workout repeats a movement, a stable slot ID can distinguish it.
  // Otherwise do not merge multiple blocks or arbitrarily pick one baseline.
  const sameSlot = previousMatches.filter(candidate => candidate.id === exercise.id);
  const previousExercise = sameSlot.length === 1 ? sameSlot[0]
    : previousMatches.length === 1 ? previousMatches[0] : undefined;
  if (!previousExercise) return { previousSession, bySetId };

  const currentActuals = actualSets(current, exercise);
  const previousActuals = actualSets(previousSession, previousExercise);
  const previousIds = orderedSetIds(previousSession, previousExercise);
  const hasBaseline = [...previousActuals.values()].some(hasActualEffort);
  if (!hasBaseline) return { previousSession, bySetId };

  for (let ordinal = 0; ordinal < currentIds.length; ordinal += 1) {
    const id = currentIds[ordinal];
    const actual = currentActuals.get(id);
    if (!hasActualEffort(actual)) continue;
    const previous = previousActuals.get(previousIds[ordinal]);
    if (ordinal >= previousIds.length) {
      // New means beyond all previous planned slots (and any extra actuals),
      // never an unlogged hole or a set carrying an old addedDuringSession flag.
      bySetId[id] = {
        trend: 'up', isNew: true,
        repsTrend: validCount(actual.reps, 1000) ? 'up' : 'none',
        secondsTrend: validCount(actual.seconds, 7200) ? 'up' : 'none',
        weightTrend: hasComparableLoad(actual) ? 'up' : 'none',
      };
    } else if (hasActualEffort(previous)) {
      const repsTrend = compareCount(actual.reps, previous.reps, 1000);
      const secondsTrend = compareCount(actual.seconds, previous.seconds, 7200);
      const weightTrend = compareWeight(actual, previous);
      bySetId[id] = {
        trend: combinedTrend([repsTrend, secondsTrend, weightTrend]),
        isNew: false, repsTrend, secondsTrend, weightTrend,
      };
    }
  }
  return { previousSession, bySetId };
}
