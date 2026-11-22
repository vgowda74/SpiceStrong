import { recipeMicronutrients } from '../src/utils/micronutrients';
import type { SavedRecipe } from '../src/store/recipes';
/**
 * mealPlanService.ts — SpiceStrong
 * Stores each signed-in user's meal and its reviewed nutrition in one database row.
 *
 * Meal categories allow unlimited entries, including repeat recipes.
 */

import { accountId, assertAccount, listRecords, readRecord, saveRecords, deleteRecord, type AccountRecord } from './accountData';
import { mealPhotos } from './accountFoodImages';
import { supabase } from './supabase';
import { useTrackerDay } from './subscriptionService';

function notifyNutritionWidget() {
  import('./nutritionWidgetService').then(m => m.scheduleNutritionWidgetRefresh()).catch(() => {});
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'lunch_dinner' | 'snack_dessert' | 'others';

export const TRACKER_SLOT_ORDER: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'others'];

export const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  lunch_dinner: 'Lunch / Dinner',
  snack_dessert: 'Snack / Dessert',
  others: 'Other',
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

type MealReadOptions = { includePhotos?: boolean };

export async function readTrackerEntry(owner: string, row: AccountRecord<MealPlanEntry>, options: MealReadOptions = {}): Promise<MealPlanEntry> {
  return {
    ...row.value,
    consumptionStatus: row.consumption ?? row.value.consumptionStatus,
    // Nutrition summaries do not display photos. Avoid signing image URLs just
    // to read macros; normal tracker/card consumers still resolve them by default.
    nutritionSnapshot: row.nutrition ? JSON.stringify(options.includePhotos === false
      ? row.nutrition : await mealPhotos(owner, row.nutrition, false)) : undefined,
  };
}

export async function getMealsForRange(start: string, end: string, options: MealReadOptions = {}): Promise<MealPlanEntry[]> {
  const owner = await accountId();
  const rows = await listRecords<MealPlanEntry>(owner, 'meal', { from: start, through: end });
  const entries = await Promise.all(rows.map(row => readTrackerEntry(owner, row, options)));
  await assertAccount(owner);
  return entries;
}

export function trackerDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export async function getRecentTrackerRows(owner: string) {
  const today = new Date();
  const first = new Date(today);
  first.setDate(first.getDate() - 29);
  const rows = await listRecords<MealPlanEntry>(owner, 'meal', { from: trackerDateKey(first), through: trackerDateKey(today) });
  return rows.sort((a, b) => b.value.date.localeCompare(a.value.date) || b.id.localeCompare(a.id));
}

const HIDDEN_RECENT_FOODS_KEY = 'tracker_hidden_recent_food_names';
const PINNED_RECENT_FOODS_KEY = 'tracker_pinned_recent_food_names';
const LOGGING_PREFERENCES_KEY = 'tracker_logging_preferences';

export type TrackerLoggingPreferences = {
  lastSlot?: MealSlot;
  lastScanPortion?: number;
};

export async function getTrackerLoggingPreferences(owner: string): Promise<TrackerLoggingPreferences> {
  return await readRecord<TrackerLoggingPreferences>(owner, 'preference', LOGGING_PREFERENCES_KEY) ?? {};
}

export async function updateTrackerLoggingPreferences(owner: string, patch: Partial<TrackerLoggingPreferences>) {
  const current = await getTrackerLoggingPreferences(owner);
  await saveRecords(owner, [{ kind: 'preference', id: LOGGING_PREFERENCES_KEY, value: { ...current, ...patch } }]);
}

export function normalizeRecentFoodName(name: string) {
  return String(name ?? '').normalize('NFKC').toLocaleLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/[.,!?;:'"()\[\]{}<>_-]+/g, ' ')
    .replace(/\//g, ' ').replace(/\\/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function getHiddenRecentFoodNames(owner: string) {
  const stored = await readRecord<string>(owner, 'preference', HIDDEN_RECENT_FOODS_KEY);
  if (!stored) return new Set<string>();
  try {
    const names = JSON.parse(stored);
    return new Set<string>(Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

export async function hideRecentFoodName(owner: string, name: string) {
  const normalizedName = normalizeRecentFoodName(name);
  if (!normalizedName) throw new Error('This food does not have a name to hide.');
  const hiddenNames = await getHiddenRecentFoodNames(owner);
  hiddenNames.add(normalizedName);
  await saveRecords(owner, [{ kind: 'preference', id: HIDDEN_RECENT_FOODS_KEY, value: JSON.stringify([...hiddenNames]) }]);
}

export async function getPinnedRecentFoodNames(owner: string) {
  const stored = await readRecord<string>(owner, 'preference', PINNED_RECENT_FOODS_KEY);
  try {
    const names = stored ? JSON.parse(stored) : [];
    return new Set<string>(Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

export async function togglePinnedRecentFoodName(owner: string, name: string) {
  const normalizedName = normalizeRecentFoodName(name);
  if (!normalizedName) throw new Error('This food does not have a name to pin.');
  const pinnedNames = await getPinnedRecentFoodNames(owner);
  if (pinnedNames.has(normalizedName)) pinnedNames.delete(normalizedName);
  else pinnedNames.add(normalizedName);
  await saveRecords(owner, [{ kind: 'preference', id: PINNED_RECENT_FOODS_KEY, value: JSON.stringify([...pinnedNames]) }]);
  return pinnedNames;
}

export function getMealPlanForDate(date: string, options: MealReadOptions = {}): Promise<MealPlanEntry[]> {
  return getMealsForRange(date, date, options);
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

interface ReusableMeal {
  recipe: MealToAdd;
  nutritionSnapshot?: string;
}

async function readReusableMeal(owner: string, entry: MealPlanEntry, fallbackSnapshot?: string): Promise<ReusableMeal> {
  const { data, error } = await supabase.from('account_records').select('nutrition')
    .eq('user_id', owner).eq('kind', 'meal').eq('id', entry.id).single();
  if (error) throw new Error(error.message);
  const snapshot = data.nutrition ?? (fallbackSnapshot ? await mealPhotos(owner, JSON.parse(fallbackSnapshot), true) : null);
  return {
    recipe: { id: entry.recipeId, name: entry.recipeName, proteinName: entry.proteinName,
      proteinEmoji: entry.proteinEmoji, servingCount: entry.servingCount, loggedServings: snapshot?.loggedServings ?? entry.loggedServings },
    nutritionSnapshot: snapshot ? JSON.stringify(snapshot) : undefined,
  };
}

export async function addRecentTrackerMeal(owner: string, date: string, slot: MealSlot, entry: MealPlanEntry, fallbackSnapshot?: string) {
  const meal = await readReusableMeal(owner, entry, fallbackSnapshot);
  return addToMealPlan(date, slot, { ...meal.recipe, mealType: slot }, { nutritionSnapshot: meal.nutritionSnapshot, owner });
}

/** Each intentional add is a separate entry, including repeat meals on the same day. */
export async function addToMealPlan(
  date: string,
  slot: MealSlot,
  recipe: MealToAdd,
  options: { sourceRecipe?: SavedRecipe; nutritionSnapshot?: string; premiumCheck?: Promise<boolean>; owner?: string } = {},
): Promise<{ success: boolean; entryId?: string; error?: string }> {
  const owner = options.owner ?? await accountId();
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
