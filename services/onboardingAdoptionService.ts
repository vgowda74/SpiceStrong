import { assertAccount, readRecord, saveRecords, type AccountRecord } from './accountData';
import { claimOnboardingDraft, getOnboardingDraft } from './onboardingDraftService';
import { getCompletionStats, type SavedRecipe } from '@/src/store/recipes';
import { recipeMicronutrients } from '@/src/utils/micronutrients';
import { validatePlan } from '@/src/workouts/domain';
import type { MealPlanEntry } from './mealPlanService';
import { calculateMacroTargets, type FitnessProfile } from './fitnessProfileService';
import { prepareWorkoutStartingLoads } from './workoutStartingLoadService';
import { getMealPlanDates } from '@/src/utils/mealPlanDates';

export interface AdoptedOnboarding {
  draftId: string;
  mealCount: number;
  workoutCount: number;
  preservedExistingProfile: boolean;
}

const saving = new Map<string, Promise<AdoptedOnboarding>>();

/** Called only after the user signs in and explicitly chooses to save the previews. */
export function adoptOnboardingDraft(owner: string): Promise<AdoptedOnboarding> {
  const existing = saving.get(owner);
  if (existing) return existing;
  const operation = saveDraft(owner);
  saving.set(owner, operation);
  void operation.finally(() => { if (saving.get(owner) === operation) saving.delete(owner); }).catch(() => {});
  return operation;
}

async function saveDraft(owner: string): Promise<AdoptedOnboarding> {
  await assertAccount(owner);
  const preview = await getOnboardingDraft();
  if (!preview?.profile || !preview.workoutPlans?.length) throw new Error('Your preview is unavailable. Please finish your workout preview before saving.');
  // A guest preview becomes account-bound before the first remote write. If a
  // retry follows an account switch, it cannot be imported into another account.
  const draft = await claimOnboardingDraft(preview.id, owner);
  if (!draft.profile || !draft.workoutPlans?.length) throw new Error('Your preview is incomplete. Please finish your daily goals and workout preview.');
  const targets = calculateMacroTargets(draft.profile);
  if (![targets.calories, targets.proteinG, targets.carbsG, targets.fatG].every(value => Number.isFinite(value) && value >= 0) || targets.calories <= 0) {
    throw new Error('Your daily goals are incomplete. Please review them before saving.');
  }
  await assertAccount(owner);
  const existingProfile = await readRecord<FitnessProfile>(owner, 'profile', 'fitness');
  const rows = new Map<string, AccountRecord>();
  const add = (row: AccountRecord) => rows.set(`${row.kind}:${row.id}`, row);
  if (!existingProfile) add({ kind: 'profile', id: 'fitness', value: draft.profile });
  // Explicitly skipping the new optional step must not overwrite account settings.
  // Older completed drafts still retain the preferences that they collected.
  if (draft.onboardingDietaryPreferencesEnabled !== false) {
    if (draft.dietPreference) add({ kind: 'preference', id: 'spicestrong_diet_preference', value: draft.dietPreference });
    if (draft.dietaryRestrictions) add({ kind: 'preference', id: 'spicestrong_dietary_restrictions', value: JSON.stringify(draft.dietaryRestrictions) });
  }

  let mealCount = 0;
  const activationDates = getMealPlanDates(draft.activationStartDate!);
  for (const [dayIndex, day] of (draft.mealPlan?.days ?? []).entries()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) throw new Error('Review your meal preview before saving.');
    const scheduledDate = activationDates[dayIndex];
    if (!scheduledDate) throw new Error('Review your seven-day meal preview before saving.');
    for (const [mealIndex, meal] of day.meals.entries()) {
      const recipe: SavedRecipe = meal.recipe;
      if (!recipe?.id || !recipe.name || !recipe.ingredients || !Array.isArray(recipe.steps)) {
        throw new Error('A meal preview is incomplete. Please build the meal plan again.');
      }
      const stats = getCompletionStats(recipe);
      if (![stats.calories, stats.proteinG, stats.carbsG, stats.fatG].every(value => Number.isFinite(value) && value >= 0) || stats.calories <= 0) {
        throw new Error('A meal is missing nutrition. Please rebuild the meal preview.');
      }
      const id = `${draft.id}:meal:${dayIndex}:${mealIndex}`;
      const entry: MealPlanEntry = {
        id, date: scheduledDate, slot: meal.slot, recipeId: recipe.id, recipeName: recipe.name,
        proteinName: recipe.proteinName, proteinEmoji: recipe.proteinEmoji,
        mealType: recipe.mealType, servingCount: meal.servingCount, consumptionStatus: 'planned',
      };
      // Preserve the complete recipe and the displayed per-serving nutrition.
      // No external recipe generation, tracker consumption, or deletion occurs.
      add({ kind: 'recipe', id: recipe.id, value: recipe });
      const photoUri = recipe.sourceImageUrl && /^https:\/\//i.test(recipe.sourceImageUrl) ? recipe.sourceImageUrl : '';
      add({ kind: 'meal', id, day: scheduledDate, value: entry, consumption: 'planned',
        nutrition: { ...stats, micronutrients: recipeMicronutrients(recipe), source: 'recipe', photoUri, photoUris: photoUri ? [photoUri] : [] } });
      mealCount++;
    }
  }
  const workoutPlans = await prepareWorkoutStartingLoads(owner, draft.workoutPlans ?? []);
  for (const [index, plan] of workoutPlans.entries()) {
    const valid = validatePlan({ ...plan, id: `${draft.id}:workout:${index}` },
      { requireName: false, requireTargets: false, requireWeights: false });
    add({ kind: 'workout_plan', id: valid.id, value: valid });
  }
  // One upsert with stable keys makes retries idempotent. Existing recipes,
  // profile, preferences, meals and workout plans are never overwritten.
  await saveRecords(owner, [...rows.values()], true);
  await assertAccount(owner);
  void import('./nutritionWidgetService').then(module => module.scheduleNutritionWidgetRefresh()).catch(() => {});
  return { draftId: draft.id, mealCount, workoutCount: draft.workoutPlans?.length ?? 0, preservedExistingProfile: !!existingProfile };
}
