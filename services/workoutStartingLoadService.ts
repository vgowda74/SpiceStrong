import { assertAccount, listRecords } from './accountData';
import { withStartingLoads } from '@/src/workouts/startingLoads';
import type { WorkoutPlan, WorkoutSession } from '@/src/workouts/types';

/** Read only this signed-in account's actual logs; never modify existing records. */
export async function prepareWorkoutStartingLoads(owner: string, plans: readonly WorkoutPlan[],
  options: { refreshExisting?: boolean } = {}): Promise<WorkoutPlan[]> {
  await assertAccount(owner);
  let history: WorkoutSession[] = [];
  try {
    history = (await listRecords<WorkoutSession>(owner, 'workout_session')).map(row => row.value)
      .filter(session => session.status === 'completed' || session.status === 'incomplete');
  } catch { /* A failed history read must not prevent an editable new workout. */ }
  await assertAccount(owner);
  return plans.map(plan => withStartingLoads(plan, history, options));
}
