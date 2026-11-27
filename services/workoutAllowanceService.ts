import { assertAccount } from './accountData';
import { isPremium, type LimitCheck } from './subscriptionService';
import { supabase } from './supabase';

export const FREE_GUIDED_WORKOUT_LIMIT = 4;

/** Completed app-guided sessions consume the trial; imported videos never do. */
export async function getGuidedWorkoutAllowance(owner: string): Promise<LimitCheck> {
  await assertAccount(owner);
  const premium = await isPremium();
  await assertAccount(owner);
  const labels = { featureLabel: 'Guided Workouts', freeLabel: '4 completed guided workouts total' };
  if (premium) return { allowed: true, used: 0, limit: Infinity, remaining: Infinity, premium, ...labels };

  // The database records completion atomically with the saved session. This
  // ledger survives history deletion and is shared across the account's devices.
  const { count, error } = await supabase.from('guided_workout_trial_completions')
    .select('session_id', { count: 'exact', head: true }).eq('user_id', owner);
  await assertAccount(owner);
  if (error || count === null || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('Could not check your workout allowance. Please try again.');
  }
  return { allowed: count < FREE_GUIDED_WORKOUT_LIMIT, used: count, limit: FREE_GUIDED_WORKOUT_LIMIT,
    remaining: Math.max(0, FREE_GUIDED_WORKOUT_LIMIT - count), premium, ...labels };
}

export class GuidedWorkoutLimitReached extends Error {
  constructor(readonly limitCheck: LimitCheck) {
    super('You have completed your 4 free guided workouts. Upgrade to Pro for unlimited guided workouts. Imported video workouts remain unlimited.');
    this.name = 'GuidedWorkoutLimitReached';
  }
}

/** Check new sessions only; continuing an existing session never uses a new slot. */
export async function requireGuidedWorkoutAccess(owner: string): Promise<void> {
  const check = await getGuidedWorkoutAllowance(owner);
  if (!check.allowed) throw new GuidedWorkoutLimitReached(check);
}
