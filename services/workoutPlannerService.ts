import { accountId, assertAccount, deleteRecord, listRecords, readRecord, saveRecords } from './accountData';
import { createSession, isWorkoutExerciseComplete, localDay, validatePlan } from '@/src/workouts/domain';
import { exerciseTracksWeight } from '@/src/workouts/setRules';
import type { WorkoutPlan, WorkoutSession } from '@/src/workouts/types';
import { supabase } from './supabase';
import { publishWatchWorkoutSnapshot } from './watchWorkoutService';

export async function getWorkoutPlans(owner: string): Promise<WorkoutPlan[]> {
  await assertAccount(owner);
  return (await listRecords<WorkoutPlan>(owner, 'workout_plan')).map(row => row.value).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function getWorkoutPlan(owner: string, id: string) { return readRecord<WorkoutPlan>(owner, 'workout_plan', id); }
export async function saveWorkoutPlan(owner: string, plan: WorkoutPlan, options: { requireWeights?: boolean; requireTargets?: boolean; requireName?: boolean } = {}) {
  const valid = validatePlan(plan, { requireWeights: false, requireTargets: false, requireName: false, ...options });
  await saveRecords(owner, [{ kind: 'workout_plan', id: valid.id, value: valid }]);
  return valid;
}
export async function removeWorkoutPlan(owner: string, id: string) {
  await assertAccount(owner);
  const active = await getActiveWorkout(owner);
  // Keep complete sessions in history, but allow an unfinished session and its
  // plan to be explicitly discarded from the planner.
  if (active?.plan.id === id) {
    if (active.plan.exercises.length > 0 && active.plan.exercises.every(exercise => isWorkoutExerciseComplete(active, exercise))) await finishWorkout(owner, active);
    else await discardActiveWorkout(owner, active.id);
  }
  await deleteRecord(owner, 'workout_plan', id);
  await assertAccount(owner);
}
export async function discardActiveWorkout(owner: string, sessionId: string) {
  await assertAccount(owner);
  const active = await getActiveWorkout(owner);
  if (!active || active.id !== sessionId) throw new Error('This workout is no longer in progress. Refresh your workouts and try again.');
  if (active.plan.workoutType === 'running') {
    await publishWatchWorkoutSnapshot({ mode: 'running', sessionId, status: 'cancelled', startedAt: Date.parse(active.startedAt),
      runSeconds: active.plan.running?.runSeconds ?? 60, walkSeconds: active.plan.running?.walkSeconds ?? 90,
      targetMinutes: active.plan.targetMinutes ?? 30,
      runningEvents: [...(active.runningEvents ?? []), { id: `${sessionId}:discard`, at: Date.now(), phase: 'finish' }] });
  }
  await deleteRecord(owner, 'workout_active', 'current');
  await deleteRecord(owner, 'workout_session', sessionId);
  await assertAccount(owner);
}
export async function getActiveWorkout(owner: string) {
  let active = await readRecord<WorkoutSession>(owner, 'workout_active', 'current');
  if (active?.plan.workoutType === 'running') {
    // The session is authoritative if the app stopped between saving it and
    // refreshing its active pointer, or another device updated the pointer late.
    active = await readRecord<WorkoutSession>(owner, 'workout_session', active.id);
  }
  if (active?.status !== 'active') return null;
  if (active.plan.workoutType !== 'running' && localDay(active.startedAt) !== localDay(new Date().toISOString())) {
    await markWorkoutIncomplete(owner, active);
    return null;
  }
  return active;
}
async function markWorkoutIncomplete(owner: string, session: WorkoutSession) {
  const incomplete: WorkoutSession = { ...session, status: 'incomplete', finishedAt: new Date().toISOString(),
    restUntil: null, restPausedSeconds: null, movementUntil: null, movementPausedSeconds: null };
  await saveRecords(owner, [{ kind: 'workout_session', id: incomplete.id, day: localDay(incomplete.startedAt), value: incomplete }]);
  const activePointer = await readRecord<WorkoutSession>(owner, 'workout_active', 'current');
  if (activePointer?.id === incomplete.id) await deleteRecord(owner, 'workout_active', 'current');
  await assertAccount(owner);
  return incomplete;
}
export async function getWorkoutHistory(owner: string, range?: { from?: string; through?: string }): Promise<WorkoutSession[]> {
  const rows = await listRecords<WorkoutSession>(owner, 'workout_session', range);
  return rows.map(row => row.value).filter(row => row.status === 'completed').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
export async function getIncompleteWorkoutHistory(owner: string, range?: { from?: string; through?: string }): Promise<WorkoutSession[]> {
  // Opening history also expires a previous-day active pointer before listing records.
  await getActiveWorkout(owner);
  const rows = await listRecords<WorkoutSession>(owner, 'workout_session', range);
  return rows.map(row => row.value).filter(row => row.status === 'incomplete').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
/** Resolve expiry before taking one complete history snapshot for the planner. */
export async function getWorkoutPlannerHistory(owner: string): Promise<{
  active: WorkoutSession | null; completed: WorkoutSession[]; incomplete: WorkoutSession[];
}> {
  const active = await getActiveWorkout(owner);
  const sessions = (await listRecords<WorkoutSession>(owner, 'workout_session')).map(row => row.value)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return { active, completed: sessions.filter(session => session.status === 'completed'),
    incomplete: sessions.filter(session => session.status === 'incomplete') };
}
export async function getWorkoutSession(owner: string, id: string) {
  const session = await readRecord<WorkoutSession>(owner, 'workout_session', id);
  if (!session || session.status !== 'active' || session.plan.workoutType === 'running' || localDay(session.startedAt) === localDay(new Date().toISOString())) return session;
  return markWorkoutIncomplete(owner, session);
}
export async function removeCompletedWorkoutSession(owner: string, id: string) {
  await assertAccount(owner);
  const session = await getWorkoutSession(owner, id);
  if (!session || (session.status !== 'completed' && session.status !== 'incomplete')) throw new Error('Only saved history sessions can be deleted here.');
  await deleteRecord(owner, 'workout_session', id);
  const activePointer = await readRecord<WorkoutSession>(owner, 'workout_active', 'current');
  if (activePointer?.id === id) await deleteRecord(owner, 'workout_active', 'current');
  await assertAccount(owner);
}
export async function saveCompletedWorkoutHealthMetrics(owner: string, id: string, healthMetrics: NonNullable<WorkoutSession['healthMetrics']>) {
  await assertAccount(owner);
  const session = await readRecord<WorkoutSession>(owner, 'workout_session', id);
  if (!session || session.status !== 'completed') return null;
  const updated = { ...session, healthMetrics: { ...session.healthMetrics, ...healthMetrics } };
  // A late Watch summary must update an existing completed record, never recreate
  // one deleted after the read above. Keep its saved date and completion status.
  const { data, error } = await supabase.from('account_records').update({ value: updated })
    .eq('user_id', owner).eq('kind', 'workout_session').eq('id', id).eq('value->>status', 'completed')
    .select('value').maybeSingle();
  if (error) throw new Error(error.message);
  await assertAccount(owner);
  return (data?.value as WorkoutSession | undefined) ?? null;
}
export async function persistWorkout(owner: string, session: WorkoutSession) {
  await saveRecords(owner, [
    { kind: 'workout_session', id: session.id, day: localDay(session.startedAt), value: session },
    { kind: 'workout_active', id: 'current', value: session },
  ]);
  await assertAccount(owner);
  return session;
}
export async function startWorkout(owner: string, plan: WorkoutPlan) {
  if (await getActiveWorkout(owner)) throw new Error('Resume or finish your current workout before starting another.');
  const videoPointer = await readRecord<{ sessionId?: unknown }>(owner, 'workout_video_active', 'current');
  if (typeof videoPointer?.sessionId === 'string' && videoPointer.sessionId.startsWith('video:')) {
    const videoRun = await readRecord<{ id?: string; status?: string }>(owner, 'workout_video_session', videoPointer.sessionId);
    if (videoRun?.id === videoPointer.sessionId && videoRun.status === 'active') {
      throw new Error('End your current video tracking before starting another workout.');
    }
  }
  // Re-read the saved plan so a just-added video link is present in the
  // session snapshot even if the planner card held an older copy.
  const latestPlan = await getWorkoutPlan(owner, plan.id);
  return persistWorkout(owner, createSession(latestPlan ?? plan));
}
export async function finishWorkout(owner: string, session: WorkoutSession) {
  if (!session.plan.exercises.length) throw new Error('Add at least one activity before finishing this workout.');
  if (!session.plan.exercises.every(exercise => isWorkoutExerciseComplete(session, exercise))) {
    throw new Error('Complete every exercise before finishing this workout. Your session is still saved and can be resumed.');
  }
  const finished = { ...session, status: 'completed' as const, finishedAt: new Date().toISOString(),
    restUntil: null, restPausedSeconds: null, movementUntil: null, movementPausedSeconds: null };
  const savedPlan = await getWorkoutPlan(owner, session.plan.id);
  const sessionExercises = new Map(session.plan.exercises.map(exercise => [exercise.id, exercise]));
  const loggedSets = new Map(session.results.map(result => [`${result.exerciseId}:${result.setId}`, result]));
  const applyResultsToPlan = (exercise: WorkoutPlan['exercises'][number]) => {
    const tracksWeight = exerciseTracksWeight(exercise);
    return { ...exercise, addedDuringSession: undefined, sets: exercise.sets.map(set => {
      const result = loggedSets.get(`${exercise.id}:${set.id}`);
      if (!result) return set;
      return { ...set, reps: result.reps, seconds: result.seconds,
        weight: tracksWeight ? result.weight : null,
        unit: tracksWeight ? result.unit : set.unit,
        basis: tracksWeight ? result.basis : set.basis };
    }) };
  };
  const nextPlan = savedPlan ? {
    ...savedPlan,
    updatedAt: finished.finishedAt!,
    exercises: savedPlan.exercises.map(exercise => {
      const sessionExercise = sessionExercises.get(exercise.id);
      if (!sessionExercise) return exercise;
      const sets = [...exercise.sets];
      for (const sessionSet of sessionExercise.sets) {
        if (!sets.some(set => set.id === sessionSet.id) && sessionSet.addedDuringSession) sets.push(sessionSet);
      }
      return applyResultsToPlan({ ...exercise, sets });
    }).concat(session.plan.exercises.filter(exercise => exercise.addedDuringSession).map(applyResultsToPlan)),
  } : null;
  await saveRecords(owner, [
    ...(nextPlan ? [{ kind: 'workout_plan', id: nextPlan.id, value: nextPlan }] : []),
    { kind: 'workout_session', id: finished.id, day: localDay(finished.startedAt), value: finished },
    { kind: 'workout_active', id: 'current', value: finished },
  ]);
  await assertAccount(owner);
  return finished;
}

export { accountId };
