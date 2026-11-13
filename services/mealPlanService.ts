import { recipeMicronutrients } from '../src/utils/micronutrients';
import type { SavedRecipe } from '../src/store/recipes';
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

let deviceIdRequest: Promise<string> | undefined;
function getDeviceId(): Promise<string> {
  deviceIdRequest ??= readDeviceId().catch(error => { deviceIdRequest = undefined; throw error; });
  return deviceIdRequest;
}

async function readDeviceId(): Promise<string> {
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

export async function getCachedMealPlanForDate(date: string): Promise<MealPlanEntry[]> {
  const entries: CachedMeal[] = JSON.parse(await AsyncStorage.getItem(localKey(date)) || '[]');
  return withConsumption(entries.filter(entry => entry.pendingWrite !== 'remove'));
}

// Keep local mutations short. A slow network request must never hold this queue.
type CachedMeal = MealPlanEntry & { pendingWrite?: 'add' | 'remove' };
let cacheQueue = Promise.resolve();
function updateDay(date: string, update: (entries: CachedMeal[]) => CachedMeal[], extra: [string, string][] = []) {
  const operation = cacheQueue.then(async () => {
    const stored: CachedMeal[] = JSON.parse(await AsyncStorage.getItem(localKey(date)) || '[]');
    const updated = update(stored);
    await AsyncStorage.multiSet([...extra, [localKey(date), JSON.stringify(updated)]]);
    return updated;
  });
  cacheQueue = operation.then(() => {}, () => {});
  return operation;
}

const remoteQueues = new Map<string, Promise<unknown>>();
function onRemoteQueue<T>(date: string, task: () => Promise<T>): Promise<T> {
  const operation = (remoteQueues.get(date) ?? Promise.resolve()).catch(() => {}).then(task);
  remoteQueues.set(date, operation);
  const cleanup = () => { if (remoteQueues.get(date) === operation) remoteQueues.delete(date); };
  void operation.then(cleanup, cleanup);
  return operation;
}

async function syncPending(date: string, deviceId: string) {
  const entries: CachedMeal[] = JSON.parse(await AsyncStorage.getItem(localKey(date)) || '[]');
  const adds = entries.filter(entry => entry.pendingWrite === 'add');
  const removals = entries.filter(entry => entry.pendingWrite === 'remove').map(entry => entry.id);
  if (!adds.length && !removals.length) return;
  if (adds.length) {
    const { error } = await supabase.from('meal_plan').upsert(adds.map(entry => ({
      id: entry.id, device_id: deviceId, date, slot: entry.slot, recipe_id: entry.recipeId,
      recipe_name: entry.recipeName, protein_name: entry.proteinName, protein_emoji: entry.proteinEmoji,
      meal_type: entry.mealType ?? null,
    })), { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  }
  if (removals.length) {
    const { error } = await supabase.from('meal_plan').delete().eq('device_id', deviceId).in('id', removals);
    if (error) throw error;
  }
  const added = new Set(adds.map(entry => entry.id));
  await updateDay(date, current => current
    .filter(entry => !(entry.pendingWrite === 'remove' && removals.includes(entry.id)))
    .map(entry => entry.pendingWrite === 'add' && added.has(entry.id) ? { ...entry, pendingWrite: undefined } : entry));
}

function scheduleSync(date: string) {
  // A failed write stays on disk and is retried the next time this day is read.
  void onRemoteQueue(date, async () => syncPending(date, await getDeviceId())).catch(() => {});
}

/** Load all meal plan entries for a specific date. */
export async function getMealPlanForDate(date: string): Promise<MealPlanEntry[]> {
  try {
    return await onRemoteQueue(date, async () => {
      const deviceId = await getDeviceId();
      await syncPending(date, deviceId);
      const { data, error } = await supabase
        .from('meal_plan')
        .select('*')
        .eq('device_id', deviceId)
        .eq('date', date)
        .order('created_at', { ascending: true });

      if (error || !data) throw error ?? new Error('Meal plan unavailable');
      const entries = await updateDay(date, cached => {
        const byId = new Map(cached.map(entry => [entry.id, entry]));
        const remote: CachedMeal[] = data.filter(row => !byId.get(row.id)?.pendingWrite).map(row => ({
          id: row.id,
          date: row.date,
          slot: row.slot as MealSlot,
          recipeId: row.recipe_id,
          recipeName: row.recipe_name,
          proteinName: row.protein_name,
          proteinEmoji: row.protein_emoji,
          mealType: row.meal_type,
          servingCount: byId.get(row.id)?.servingCount,
          loggedServings: byId.get(row.id)?.loggedServings,
        }));
        return [...remote, ...cached.filter(entry => entry.pendingWrite)];
      });
      return withConsumption(entries.filter(entry => entry.pendingWrite !== 'remove'));
    });
  } catch {}

  // Fallback: local cache
  try {
    return await getCachedMealPlanForDate(date);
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
  const raw = await AsyncStorage.getItem(COPIED_MEAL_KEY);
  if (!raw) return null;
  const meal: CopiedMeal = JSON.parse(raw);
  return meal?.sourceId && meal.recipe?.id && meal.recipe.name ? meal : null;
}

export async function copyTrackerMeal(entry: MealPlanEntry, fallbackSnapshot?: string): Promise<CopiedMeal> {
  const snapshot = await AsyncStorage.getItem(`spicestrong_macro_override_${entry.id}`);
  const meal: CopiedMeal = {
    sourceId: entry.id,
    recipe: { id: entry.recipeId, name: entry.recipeName, proteinName: entry.proteinName,
      proteinEmoji: entry.proteinEmoji, servingCount: entry.servingCount, loggedServings: entry.loggedServings },
    nutritionSnapshot: snapshot ?? fallbackSnapshot,
  };
  await AsyncStorage.setItem(COPIED_MEAL_KEY, JSON.stringify(meal));
  return meal;
}

/** Each intentional add is a separate entry, including repeat meals on the same day. */
export async function addToMealPlan(
  date: string,
  slot: MealSlot,
  recipe: MealToAdd,
  options: { sourceRecipe?: SavedRecipe; nutritionSnapshot?: string; premiumCheck?: Promise<boolean> } = {},
): Promise<{ success: boolean; entryId?: string; error?: string }> {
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
  // Save locally first
  try { await useTrackerDay(date, options.premiumCheck); }
  catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Could not check Cal Tracker access.' }; }
  const metadata: [string, string][] = [[consumptionKey(newEntry.id), newEntry.consumptionStatus!]];
  if (snapshot !== undefined) metadata.push([`spicestrong_macro_override_${newEntry.id}`, snapshot]);
  await updateDay(date, entries => [...entries, { ...newEntry, pendingWrite: 'add' }], metadata);
  scheduleSync(date);
  notifyNutritionWidget();
  return { success: true, entryId: newEntry.id };
}

/** Remove a meal plan entry by ID. */
export async function removeFromMealPlan(entryId: string, date: string): Promise<void> {
  // Mark the removal even if its upload is already in flight.
  const entries = await updateDay(date, current => current.map(entry =>
    entry.id === entryId ? { ...entry, pendingWrite: 'remove' } : entry));
  if (entries.some(entry => entry.id === entryId)) scheduleSync(date);
  else await onRemoteQueue(date, async () => {
    const { error } = await supabase.from('meal_plan').delete().eq('id', entryId);
    if (error) throw error;
  });
  notifyNutritionWidget();
}
