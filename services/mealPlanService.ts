import { recipeMicronutrients } from '../src/utils/micronutrients';
/**
 * mealPlanService.ts — SpiceStrong
 * Manages the user's meal plan in Supabase with AsyncStorage fallback.
 *
 * Meal categories allow unlimited entries, including repeat recipes.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { useTrackerDay } from './subscriptionService';

function notifyNutritionWidget() {
  import('./nutritionWidgetService').then(m => m.scheduleNutritionWidgetRefresh()).catch(() => {});
}

const LOCAL_KEY_PREFIX = 'spicestrong_mealplan_';
const DEVICE_ID_KEY = 'spicestrong_device_id';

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

const consumptionKey = (id: string) => `spicestrong_meal_consumption_${id}`;

async function withConsumption(entries: MealPlanEntry[]): Promise<MealPlanEntry[]> {
  return Promise.all(entries.map(async (entry): Promise<MealPlanEntry> => {
    const status = await AsyncStorage.getItem(consumptionKey(entry.id));
    return status === 'planned' || status === 'consumed'
      ? { ...entry, consumptionStatus: status } : entry;
  }));
}

/** Status is device-local, like serving metadata, until account sync is implemented. */
export async function setMealConsumption(entryId: string, status: MealConsumptionStatus): Promise<void> {
  await AsyncStorage.setItem(consumptionKey(entryId), status);
  notifyNutritionWidget();
}

export interface MealPlanEntry {
  id: string;          // uuid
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

async function getDeviceId(): Promise<string> {
  let id = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = `device_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    await AsyncStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

function localKey(date: string): string {
  return `${LOCAL_KEY_PREFIX}${date}`;
}

/** Load all meal plan entries for a specific date. */
export async function getMealPlanForDate(date: string): Promise<MealPlanEntry[]> {
  try {
    const deviceId = await getDeviceId();
    const { data, error } = await supabase
      .from('meal_plan')
      .select('*')
      .eq('device_id', deviceId)
      .eq('date', date)
      .order('created_at', { ascending: true });

    if (!error && data) {
      const cached: MealPlanEntry[] = JSON.parse(await AsyncStorage.getItem(localKey(date)) || '[]');
      const entries: MealPlanEntry[] = data.map((row) => ({
        id: row.id,
        date: row.date,
        slot: row.slot as MealSlot,
        recipeId: row.recipe_id,
        recipeName: row.recipe_name,
        proteinName: row.protein_name,
        proteinEmoji: row.protein_emoji,
        mealType: row.meal_type,
        servingCount: cached.find(entry => entry.id === row.id)?.servingCount,
        loggedServings: cached.find(entry => entry.id === row.id)?.loggedServings,
      }));
      await AsyncStorage.setItem(localKey(date), JSON.stringify(entries));
      return withConsumption(entries);
    }
  } catch {}

  // Fallback: local cache
  try {
    const stored = await AsyncStorage.getItem(localKey(date));
    if (stored) {
      let data;
      try { data = JSON.parse(stored); } catch { console.warn('[SpiceStrong] Corrupted meal plan data for', date, '— using fallback'); data = []; }
      return withConsumption(data);
    }
  } catch {}
  return [];
}

/** Load meal plan entries for a range of dates (for calendar preview). */
export async function getMealPlanForMonth(year: number, month: number): Promise<Record<string, MealPlanEntry[]>> {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  try {
    const deviceId = await getDeviceId();
    const { data, error } = await supabase
      .from('meal_plan')
      .select('*')
      .eq('device_id', deviceId)
      .gte('date', startDate)
      .lte('date', endDate);

    if (!error && data) {
      const byDate: Record<string, MealPlanEntry[]> = {};
      data.forEach((row) => {
        const entry: MealPlanEntry = {
          id: row.id,
          date: row.date,
          slot: row.slot as MealSlot,
          recipeId: row.recipe_id,
          recipeName: row.recipe_name,
          proteinName: row.protein_name,
          proteinEmoji: row.protein_emoji,
          mealType: row.meal_type,
        };
        if (!byDate[row.date]) byDate[row.date] = [];
        byDate[row.date].push(entry);
      });
      return byDate;
    }
  } catch {}
  return {};
}

/** Each intentional add is a separate entry, including repeat meals on the same day. */
export async function addToMealPlan(
  date: string,
  slot: MealSlot,
  recipe: { id: string; name: string; proteinName: string; proteinEmoji: string; mealType?: string; servingCount?: number; loggedServings?: number; consumptionStatus?: MealConsumptionStatus }
): Promise<{ success: boolean; entryId?: string; error?: string }> {
  const existing = await getMealPlanForDate(date);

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
  if (recipe.loggedServings !== undefined) {
    const { getRecipeById, getCompletionStats } = await import('../src/store/recipes');
    const { servingCount, macrosForServings } = await import('../src/utils/recipeServings');
    const sourceRecipe = await getRecipeById(recipe.id);
    if (!sourceRecipe) return { success: false, error: 'Could not load nutrition for this recipe. Please try again.' };
    const count = servingCount(recipe.loggedServings);
    const perServing = getCompletionStats(sourceRecipe);
    if (perServing.calories <= 0 || (!sourceRecipe.manualNutritionPerServing && perServing.proteinG + perServing.carbsG + perServing.fatG <= 0)) {
      return { success: false, error: 'Open this recipe and calculate its nutrition before adding it to Cal Tracker.' };
    }
    newEntry.loggedServings = count;
    await AsyncStorage.setItem(`spicestrong_macro_override_${newEntry.id}`, JSON.stringify({
      ...macrosForServings(perServing, count), perServing, loggedServings: count,
      micronutrients: recipeMicronutrients(sourceRecipe, count),
      description: `${count} serving${count === 1 ? '' : 's'} · ${perServing.calories} kcal per serving`,
      photoUri: '', photoUris: [], source: 'recipe_servings',
    }));
  }
  // Save locally first
  try { await useTrackerDay(date); }
  catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Could not check Cal Tracker access.' }; }
  await AsyncStorage.setItem(consumptionKey(newEntry.id), newEntry.consumptionStatus!);
  const updated = [...existing, newEntry];
  await AsyncStorage.setItem(localKey(date), JSON.stringify(updated));

  // Sync to Supabase
  try {
    const deviceId = await getDeviceId();
    await supabase.from('meal_plan').insert({
      id: newEntry.id,
      device_id: deviceId,
      date,
      slot,
      recipe_id: recipe.id,
      recipe_name: recipe.name,
      protein_name: recipe.proteinName,
      protein_emoji: recipe.proteinEmoji,
      meal_type: recipe.mealType ?? null,
    });
  } catch {}

  notifyNutritionWidget();
  return { success: true, entryId: newEntry.id };
}

/** Remove a meal plan entry by ID. */
export async function removeFromMealPlan(entryId: string, date: string): Promise<void> {
  try {
    const stored = await AsyncStorage.getItem(localKey(date));
    if (stored) {
      let entries: MealPlanEntry[];
      try { entries = JSON.parse(stored); } catch { console.warn('[SpiceStrong] Corrupted meal plan data for', date, '— skipping local update'); return; }
      await AsyncStorage.setItem(
        localKey(date),
        JSON.stringify(entries.filter((e) => e.id !== entryId))
      );
    }
  } catch {}

  try {
    await supabase.from('meal_plan').delete().eq('id', entryId);
  } catch {}
  notifyNutritionWidget();
}
