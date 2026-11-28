import { assertAccount, readRecord, withRecordListInvalidation } from './accountData';
import type { RunningEvent, RunningFeedback, WorkoutSession } from '@/src/workouts/types';
import { mergeRunningEvents, nextRunningTargets } from '@/src/workouts/running';
import { getWorkoutHistory, getWorkoutPlan, saveWorkoutPlan } from './workoutPlannerService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const cacheKey = (owner: string, id: string) => `running-session:${owner}:${id}`;
export async function cacheRunningSession(owner: string, session: WorkoutSession) {
  await assertAccount(owner);
  await AsyncStorage.setItem(cacheKey(owner, session.id), JSON.stringify(session));
}
export async function readRunningSession(owner: string, id: string) {
  await assertAccount(owner);
  let cached: WorkoutSession | null = null;
  try { cached = JSON.parse(await AsyncStorage.getItem(cacheKey(owner, id)) ?? 'null'); } catch { /* Use the database. */ }
  if (cached?.id !== id || cached.plan?.workoutType !== 'running') cached = null;
  try {
    const saved = await readRecord<WorkoutSession>(owner, 'workout_session', id);
    if (!saved || saved.plan.workoutType !== 'running') return null;
    if (cached && JSON.stringify(mergeRunningEvents(saved.startedAt, saved.runningEvents ?? [], cached.runningEvents ?? [])) !== JSON.stringify(saved.runningEvents ?? [])) {
      return await saveRunningEvents(owner, id, cached.runningEvents ?? []);
    }
    return saved;
  } catch (error) { if (cached) { await assertAccount(owner); return cached; } throw error; }
}

const writes = new Map<string, Promise<WorkoutSession | null>>();
/** Serialize phone controls and delayed Watch deliveries; always merge with saved state. */
export function saveRunningEvents(owner: string, id: string, events: RunningEvent[],
  metrics?: WorkoutSession['healthMetrics'], feedback?: RunningFeedback): Promise<WorkoutSession | null> {
  const key = `${owner}:${id}`;
  const write = async () => {
    await assertAccount(owner);
    for (let attempt = 0; attempt < 4; attempt++) {
      const saved = await readRecord<WorkoutSession>(owner, 'workout_session', id);
      if (!saved || saved.plan.workoutType !== 'running' || saved.status === 'incomplete') return null;
      const merged = mergeRunningEvents(saved.startedAt, saved.runningEvents ?? [], events);
      const finish = merged.find(event => event.phase === 'finish');
      const updated: WorkoutSession = { ...saved, runningEvents: merged,
        ...(finish ? { status: 'completed', finishedAt: new Date(finish.at).toISOString() } : {}),
        ...(metrics ? { healthMetrics: { ...saved.healthMetrics, ...metrics } } : {}) };
      if (feedback) {
        if (updated.status !== 'completed' || !['easy', 'manageable', 'hard'].includes(feedback.effort)
          || typeof feedback.pain !== 'boolean' || typeof feedback.extraRecovery !== 'boolean') throw new Error('Finish your run and answer each feedback question.');
        updated.runningFeedback = feedback;
      }
      // Compare-and-swap merges simultaneous phone/Watch writers and cannot
      // recreate a session deleted while its queued commands were in transit.
      const { data, error } = await withRecordListInvalidation(owner, 'workout_session', () => supabase.from('account_records').update({ value: updated })
        .eq('user_id', owner).eq('kind', 'workout_session').eq('id', id)
        .eq('value', JSON.stringify(saved)).select('value').maybeSingle());
      if (error) throw new Error(error.message);
      if (!data) continue;
      const { error: pointerError } = await supabase.from('account_records').update({ value: updated })
        .eq('user_id', owner).eq('kind', 'workout_active').eq('id', 'current').eq('value->>id', id);
      if (pointerError) throw new Error(pointerError.message);
      await assertAccount(owner);
      return updated;
    }
    throw new Error('This run changed on another device. Please retry syncing.');
  };
  const request = (writes.get(key) ?? Promise.resolve(null)).then(write, write);
  writes.set(key, request);
  const release = () => { if (writes.get(key) === request) writes.delete(key); };
  void request.then(release, release);
  return request;
}

export async function prepareRunningPlan(owner: string, planId: string) {
  const plan = await getWorkoutPlan(owner, planId);
  if (!plan || plan.workoutType !== 'running') throw new Error('This running plan is unavailable.');
  const next = nextRunningTargets(plan, await getWorkoutHistory(owner));
  if (!next) return plan;
  return saveWorkoutPlan(owner, { ...plan, running: next });
}
