import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SavedRecipe } from '@/src/store/recipes';
import type { WorkoutPlan } from '@/src/workouts/types';
import type { FitnessProfile } from './fitnessProfileService';
import type { MealSlot } from './mealPlanService';
import { assertAccount } from './accountData';
import type { OnboardingWorkoutChoices } from '@/src/workouts/onboardingJourney';
import { mealPlanDateKey } from '@/src/utils/mealPlanDates';

export interface OnboardingMealPlan {
  startDate: string;
  days: { date: string; meals: { slot: MealSlot; recipe: SavedRecipe; servingCount: number }[] }[];
}

export interface OnboardingDraft {
  version: 1;
  id: string;
  ownerId: string | null;
  updatedAt: number;
  /** Pin the first activation date so retries cannot shift already-saved meals. */
  activationStartDate?: string;
  profile?: FitnessProfile;
  dietPreference?: 'veg' | 'nonveg';
  dietaryRestrictions?: { dietaryTags: string[]; allergenTags: string[] };
  /** Demo meal-planning choices, independent of an account's dietary settings. */
  mealPlanProteinIds?: string[];
  /** Explicit opt-in; skipping must not apply legacy draft dietary settings. */
  onboardingDietaryPreferencesEnabled?: boolean;
  /** Targets and meal-planning choice reviewed before workout setup. */
  nutritionOnboardingComplete?: boolean;
  pantryNames?: string[];
  mealPlan?: OnboardingMealPlan;
  workoutPlans?: WorkoutPlan[];
  workoutOnboardingChoices?: OnboardingWorkoutChoices;
  workoutOnboardingStep?: number;
  workoutOnboardingFlowVersion?: 2 | 3;
  workoutOnboardingInputs?: Partial<FitnessProfile>;
  workoutOnboardingDisplay?: { heightImperial: boolean; weightImperial: boolean; targetSkipped: boolean; bodyFatMode: 'pictures' | 'number' | 'skip' };
}

const DRAFT_KEY = 'spicestrong_onboarding_preview_v1';
let pending: Promise<unknown> = Promise.resolve();

async function readDraft(): Promise<OnboardingDraft | null> {
  const value = await AsyncStorage.getItem(DRAFT_KEY);
  if (!value) return null;
  const draft = JSON.parse(value) as OnboardingDraft;
  if (draft.version !== 1 || typeof draft.id !== 'string'
    || !(draft.ownerId === null || typeof draft.ownerId === 'string')) return null;
  if (draft.mealPlan && (!Array.isArray(draft.mealPlan.days)
    || draft.mealPlan.days.some(day => !day || typeof day.date !== 'string' || !Array.isArray(day.meals)))) return null;
  if (draft.workoutPlans && !Array.isArray(draft.workoutPlans)) return null;
  return draft;
}

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation, operation);
  pending = result.catch(() => {});
  return result;
}

export async function getOnboardingDraft(): Promise<OnboardingDraft | null> {
  await pending;
  const draft = await readDraft();
  if (draft?.ownerId) await assertAccount(draft.ownerId);
  return draft;
}

/** Drafts are local previews, isolated from all account records and trackers. */
export function beginOnboardingDraft(ownerId: string | null, reset = false): Promise<OnboardingDraft> {
  return serialize(async () => {
    let previous: OnboardingDraft | null = null;
    try { previous = await readDraft(); } catch { /* Replace an unreadable preview. */ }
    if (!reset && previous?.ownerId === ownerId) return previous;
    const draft: OnboardingDraft = { version: 1, id: `onboarding_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`, ownerId, updatedAt: Date.now() };
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return draft;
  });
}

/** Bind a guest preview before the first account write, including on retries. */
export function claimOnboardingDraft(expectedId: string, owner: string): Promise<OnboardingDraft> {
  return serialize(async () => {
    await assertAccount(owner);
    const draft = await readDraft();
    if (!draft || draft.id !== expectedId) throw new Error('This preview changed. Please reopen your plans.');
    if (draft.ownerId !== null && draft.ownerId !== owner) throw new Error('This preview belongs to another account. Please restart onboarding.');
    const claimed = { ...draft, ownerId: owner, activationStartDate: draft.activationStartDate ?? mealPlanDateKey(new Date()) };
    await assertAccount(owner);
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(claimed));
    return claimed;
  });
}

/** Inputs are compared inside the same queue as draft writes, including the final preview save. */
export function onboardingMealInputKey(draft: OnboardingDraft): string {
  return JSON.stringify([draft.profile, draft.mealPlanProteinIds, draft.onboardingDietaryPreferencesEnabled,
    draft.dietPreference, draft.dietaryRestrictions, draft.pantryNames]);
}

export function updateOnboardingDraft(patch: Partial<Pick<OnboardingDraft, 'profile' | 'mealPlan' | 'workoutPlans' | 'dietPreference' | 'dietaryRestrictions' | 'pantryNames' | 'mealPlanProteinIds' | 'onboardingDietaryPreferencesEnabled' | 'nutritionOnboardingComplete' | 'workoutOnboardingChoices' | 'workoutOnboardingStep' | 'workoutOnboardingFlowVersion' | 'workoutOnboardingInputs' | 'workoutOnboardingDisplay'>>, expectedId?: string, expectedMealInputKey?: string): Promise<void> {
  return serialize(async () => {
    const previous = await readDraft();
    if (!previous) throw new Error('Please restart onboarding to create your preview.');
    if (expectedId && previous.id !== expectedId) throw new Error('This preview changed. Please reopen your plans.');
    if (expectedMealInputKey !== undefined && onboardingMealInputKey(previous) !== expectedMealInputKey) {
      throw new Error('Your meal preferences changed. Please build the preview again.');
    }
    if (previous.ownerId) await assertAccount(previous.ownerId);
    // Saving another workout step updates the timestamp, not nutrition inputs.
    const profileChanged = patch.profile && JSON.stringify({ ...patch.profile, updatedAt: undefined }) !== JSON.stringify({ ...previous.profile, updatedAt: undefined });
    const mealsChanged = ('dietPreference' in patch && patch.dietPreference !== previous.dietPreference)
      || ('dietaryRestrictions' in patch && JSON.stringify(patch.dietaryRestrictions) !== JSON.stringify(previous.dietaryRestrictions))
      || ('mealPlanProteinIds' in patch && JSON.stringify(patch.mealPlanProteinIds) !== JSON.stringify(previous.mealPlanProteinIds))
      || ('onboardingDietaryPreferencesEnabled' in patch && patch.onboardingDietaryPreferencesEnabled !== previous.onboardingDietaryPreferencesEnabled)
      || ('pantryNames' in patch && JSON.stringify(patch.pantryNames) !== JSON.stringify(previous.pantryNames));
    const draft = { ...previous, ...(profileChanged ? { mealPlan: undefined, workoutPlans: undefined, nutritionOnboardingComplete: false } : {}),
      ...(mealsChanged ? { mealPlan: undefined, nutritionOnboardingComplete: false } : {}), ...patch, updatedAt: Date.now() };
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  });
}

/** Remove only the preview that was actually adopted, never a newer draft. */
export function clearOnboardingDraft(expectedId: string): Promise<void> {
  return serialize(async () => {
    const draft = await readDraft();
    if (draft?.id === expectedId) await AsyncStorage.removeItem(DRAFT_KEY);
  });
}
