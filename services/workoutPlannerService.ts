import { accountId, assertAccount, deleteRecord, listRecords, readRecord, saveRecords } from './accountData';
import { createSession, isWorkoutExerciseComplete, localDay, validatePlan } from '@/src/workouts/domain';
import type { WorkoutPlan, WorkoutSession } from '@/src/workouts/types';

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
    if (active.plan.exercises.every(exercise => isWorkoutExerciseComplete(active, exercise))) await finishWorkout(owner, active);
    else await discardActiveWorkout(owner, active.id);
  }
  await deleteRecord(owner, 'workout_plan', id);
  await assertAccount(owner);
}
export async function discardActiveWorkout(owner: string, sessionId: string) {
  await assertAccount(owner);
  const active = await getActiveWorkout(owner);
  if (!active || active.id !== sessionId) throw new Error('This workout is no longer in progress. Refresh your workouts and try again.');
  await deleteRecord(owner, 'workout_active', 'current');
  await deleteRecord(owner, 'workout_session', sessionId);
  await assertAccount(owner);
}
export async function getActiveWorkout(owner: string) {
  const active = await readRecord<WorkoutSession>(owner, 'workout_active', 'current');
  return active?.status === 'active' ? active : null;
}
export async function getWorkoutHistory(owner: string): Promise<WorkoutSession[]> {
  const rows = await listRecords<WorkoutSession>(owner, 'workout_session');
  return rows.map(row => row.value).filter(row => row.status === 'completed').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
export async function getWorkoutSession(owner: string, id: string) { return readRecord<WorkoutSession>(owner, 'workout_session', id); }
export async function removeCompletedWorkoutSession(owner: string, id: string) {
  await assertAccount(owner);
  const session = await getWorkoutSession(owner, id);
  if (!session || session.status !== 'completed') throw new Error('Only completed history sessions can be deleted here.');
  await deleteRecord(owner, 'workout_session', id);
  const activePointer = await readRecord<WorkoutSession>(owner, 'workout_active', 'current');
  if (activePointer?.id === id) await deleteRecord(owner, 'workout_active', 'current');
  await assertAccount(owner);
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
  return persistWorkout(owner, createSession(plan));
}
export async function finishWorkout(owner: string, session: WorkoutSession) {
  if (!session.plan.exercises.every(exercise => isWorkoutExerciseComplete(session, exercise))) {
    throw new Error('Complete every exercise before finishing this workout. Your session is still saved and can be resumed.');
  }
  return persistWorkout(owner, { ...session, status: 'completed', finishedAt: new Date().toISOString(),
    restUntil: null, restPausedSeconds: null, movementUntil: null, movementPausedSeconds: null });
}

export { accountId };
