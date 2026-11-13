import { recipeMicronutrients } from '../src/utils/micronutrients';
import type { SavedRecipe } from '../src/store/recipes';
/**
 * mealPlanService.ts — SpiceStrong
 * Stores each signed-in user's meal and its reviewed nutrition in one database row.
 *
 * Meal categories allow unlimited entries, including repeat recipes.
 */

import { accountId, assertAccount, accountPreferences, listRecords, saveRecords, deleteRecord } from './accountData';
import { mealPhotos } from './accountFoodImages';
import { supabase } from './supabase';
import { useTrackerDay } from './subscriptionService';

function notifyNutritionWidget() {
  import('./nutritionWidgetService').then(m => m.scheduleNutritionWidgetRefresh()).catch(() => {});
}

export type MealSlot = 'breakfast' | 'lunch_dinner' | 'snack_dessert' | 'others';

export const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  lunch_dinner: 'Lunch / Dinner',
  snack_dessert: 'Snack / Dessert',
  others: 'Others',
};

export type MealConsumptionStatus = 'planned' | 'consumed';

// Meals count toward intake only after an explicit consumed status is saved.
export function isMealConsumed(entry: MealPlanEntry): boolean {
  return entry.consumptionStatus === 'consumed';
}

async function updateMeal(owner: string, id: string, patch: { nutrition?: object; consumption?: MealConsumptionStatus }) {
  const { error } = await supabase.from('account_records').update(patch)
    .eq('user_id', owner).eq('kind', 'meal').eq('id', id).select('id').single();
  if (error) throw new Error(error.message);
  notifyNutritionWidget();
}

export async function setMealConsumption(id: string, consumption: MealConsumptionStatus) {
  return updateMeal(await accountId(), id, { consumption });
}

export async function saveMealNutrition(id: string, snapshot: string) {
  const owner = await accountId();
  const { data, error } = await supabase.from('account_records').select('nutrition')
    .eq('user_id', owner).eq('kind', 'meal').eq('id', id).single();
  if (error) throw new Error(error.message);
  const nutrition = await mealPhotos(owner, { ...data.nutrition, ...JSON.parse(snapshot), source: 'edited' }, true);
  return updateMeal(owner, id, { nutrition });
}

export interface MealPlanEntry {
  nutritionSnapshot?: string;
  id: string;
  date: string;        // ISO date string YYYY-MM-DD
  slot: MealSlot;
  recipeId: string;
  recipeName: string;
  proteinName: string;
  proteinEmoji: string;
  mealType?: string;
  servingCount?: number; // exact serving count for autoplan (e.g., 2)
  consumptionStatus?: MealConsumptionStatus;
  loggedServings?: number; // Portions eaten, separate from the quantity prepared.
}

export async function getMealsForRange(start: string, end: string): Promise<MealPlanEntry[]> {
  const owner = await accountId();
  const rows = await listRecords<MealPlanEntry>(owner, 'meal', start, end);
  const entries = await Promise.all(rows.map(async row => ({
    ...row.value,
    consumptionStatus: row.consumption ?? row.value.consumptionStatus,
    nutritionSnapshot: row.nutrition ? JSON.stringify(await mealPhotos(owner, row.nutrition, false)) : undefined,
  })));
  await assertAccount(owner);
  return entries;
}

export function getMealPlanForDate(date: string): Promise<MealPlanEntry[]> {
  return getMealsForRange(date, date);
}

export async function getMealPlanForMonth(year: number, month: number): Promise<Record<string, MealPlanEntry[]>> {
  const prefix = year + '-' + String(month).padStart(2, '0') + '-';
  const entries = await getMealsForRange(prefix + '01', prefix + new Date(year, month, 0).getDate());
  const byDay: Record<string, MealPlanEntry[]> = {};
  for (const entry of entries) (byDay[entry.date] ??= []).push(entry);
  return byDay;
}

export interface MealToAdd {
  id: string; name: string; proteinName: string; proteinEmoji: string; mealType?: string;
  servingCount?: number; loggedServings?: number; consumptionStatus?: MealConsumptionStatus;
}

const COPIED_MEAL_KEY = 'spicestrong_copied_meal';
export interface CopiedMeal {
  sourceId: string;
  recipe: MealToAdd;
  nutritionSnapshot?: string;
}

export async function readCopiedMeal(): Promise<CopiedMeal | null> {
  const raw = await accountPreferences.getItem(COPIED_MEAL_KEY);
  if (!raw) return null;
  const meal: CopiedMeal = JSON.parse(raw);
  return meal?.sourceId && meal.recipe?.id && meal.recipe.name ? meal : null;
}

export async function copyTrackerMeal(entry: MealPlanEntry, fallbackSnapshot?: string): Promise<CopiedMeal> {
  const owner = await accountId();
  const { data, error } = await supabase.from('account_records').select('nutrition')
    .eq('user_id', owner).eq('kind', 'meal').eq('id', entry.id).single();
  if (error) throw new Error(error.message);
  const snapshot = data.nutrition ?? (fallbackSnapshot ? await mealPhotos(owner, JSON.parse(fallbackSnapshot), true) : null);
  const meal: CopiedMeal = {
    sourceId: entry.id,
    recipe: { id: entry.recipeId, name: entry.recipeName, proteinName: entry.proteinName,
      proteinEmoji: entry.proteinEmoji, servingCount: entry.servingCount, loggedServings: snapshot?.loggedServings ?? entry.loggedServings },
    nutritionSnapshot: snapshot ? JSON.stringify(snapshot) : undefined,
  };
  await saveRecords(owner, [{ kind: 'preference', id: COPIED_MEAL_KEY, value: JSON.stringify(meal) }]);
  return meal;
}

/** Each intentional add is a separate entry, including repeat meals on the same day. */
export async function addToMealPlan(
  date: string,
  slot: MealSlot,
  recipe: MealToAdd,
  options: { sourceRecipe?: SavedRecipe; nutritionSnapshot?: string; premiumCheck?: Promise<boolean> } = {},
): Promise<{ success: boolean; entryId?: string; error?: string }> {
  const owner = await accountId();
  const newEntry: MealPlanEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
    date,
    slot,
    recipeId: recipe.id,
    recipeName: recipe.name,
    proteinName: recipe.proteinName,
    proteinEmoji: recipe.proteinEmoji,
    mealType: recipe.mealType,
    servingCount: recipe.servingCount,
    loggedServings: recipe.loggedServings,
    consumptionStatus: recipe.consumptionStatus ?? 'planned',
  };

  // Snapshot logged portions in the override path shared by tracker, reports and widgets.
  let snapshot = options.nutritionSnapshot;
  if (recipe.loggedServings !== undefined && snapshot === undefined) {
    const { getRecipeById, getCompletionStats } = await import('../src/store/recipes');
    const { servingCount, macrosForServings } = await import('../src/utils/recipeServings');
    const sourceRecipe = options.sourceRecipe ?? await getRecipeById(recipe.id);
    if (!sourceRecipe) return { success: false, error: 'Could not load nutrition for this recipe. Please try again.' };
    const count = servingCount(recipe.loggedServings);
    const perServing = getCompletionStats(sourceRecipe);
    if (perServing.calories <= 0 || (!sourceRecipe.manualNutritionPerServing && perServing.proteinG + perServing.carbsG + perServing.fatG <= 0)) {
      return { success: false, error: 'Open this recipe and calculate its nutrition before adding it to Cal Tracker.' };
    }
    newEntry.loggedServings = count;
    snapshot = JSON.stringify({
      ...macrosForServings(perServing, count), perServing, loggedServings: count,
      micronutrients: recipeMicronutrients(sourceRecipe, count),
      description: `${count} serving${count === 1 ? '' : 's'} · ${perServing.calories} kcal per serving`,
      photoUri: '', photoUris: [], source: 'recipe_servings',
    });
  }
  try {
    if (snapshot === undefined && !recipe.id.startsWith('quick_')) {
      const { getRecipeById, getCompletionStats } = await import('../src/store/recipes');
      const source = options.sourceRecipe ?? await getRecipeById(recipe.id);
      if (source) snapshot = JSON.stringify({ ...getCompletionStats(source), micronutrients: recipeMicronutrients(source), source: 'recipe' });
    }
    const nutrition = snapshot ? await mealPhotos(owner, JSON.parse(snapshot), true) : null;
    await assertAccount(owner);
    await useTrackerDay(date, options.premiumCheck);
    await saveRecords(owner, [{ kind: 'meal', id: newEntry.id, day: date, value: newEntry, nutrition, consumption: newEntry.consumptionStatus }]);
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Could not save meal. Please try again.' };
  }
  notifyNutritionWidget();
  return { success: true, entryId: newEntry.id };
}

export async function removeFromMealPlan(entryId: string, _date: string): Promise<void> {
  await deleteRecord(await accountId(), 'meal', entryId);
  notifyNutritionWidget();
}
