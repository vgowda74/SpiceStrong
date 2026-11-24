import { accountId, assertAccount, accountPreferences } from './accountData';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { getMealPlanForDate, isMealConsumed } from './mealPlanService';
import { getSavedMacroTargets } from './fitnessProfileService';
import { getDailyActivityAllowance } from './activityCalorieAllowanceService';
import { getRecipeById, getCompletionStats } from '@/src/store/recipes';

type Macros = { calories: number; proteinG: number; carbsG: number; fatG: number };
type Snapshot = Macros & { day: string; updatedAt: number; expiresAt: number; calorieGoal: number; proteinGoal: number; carbsGoal: number; fatGoal: number; baseCalorieGoal?: number; activityAllowanceCalories?: number };
type NativeWidget = {
  publish(json: string): Promise<void>;
  start(json: string): Promise<string>;
  stop(): Promise<void>;
  status(): Promise<string>;
};
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeWidget>('NutritionWidget') : null;
const LIVE_ACTIVITY_ENABLED_KEY = 'spicestrong_live_activity_enabled';
export async function isNutritionActivityEnabled(): Promise<boolean> {
  return (await accountPreferences.getItem(LIVE_ACTIVITY_ENABLED_KEY)) !== 'false';
}
export async function setNutritionActivityEnabled(enabled: boolean): Promise<void> {
  await accountPreferences.setItem(LIVE_ACTIVITY_ENABLED_KEY, String(enabled));
  if (enabled) await refreshNutritionWidget();
  else await stopNutritionActivity();
}
const clean = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
export function widgetDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function readSnapshot(owner: string): Promise<Snapshot> {
  await assertAccount(owner);
  const day = widgetDay();
  const [entries, targets, allowance] = await Promise.all([
    getMealPlanForDate(day), getSavedMacroTargets(),
    // A bonus-read failure must not hide the user's meals or base targets.
    getDailyActivityAllowance(day, owner).catch(() => null),
  ]);
  const values = await Promise.all(entries.filter(isMealConsumed).map(async entry => {
    const saved = entry.nutritionSnapshot;
    if (saved) {
      try { return JSON.parse(saved) as Macros; } catch { /* Use the recipe if an override is damaged. */ }
    }
    const zero: Macros = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    if (entry.recipeId.startsWith('quick_')) return zero;
    const recipe = await getRecipeById(entry.recipeId);
    if (!recipe) return zero;
    if (entry.recipeId.startsWith('autoplan_')) {
      if (recipe.status === 'ready' && (recipe.aiNutrition || (recipe as any).nutrition)) return getCompletionStats(recipe, '2-3 servings');
      if (recipe.aiNutrition) return getCompletionStats(recipe);
      const description = entry.recipeName + ' ' + (recipe.description ?? '');
      return { ...zero, calories: Number(description.match(/~?(\d+)\s*cal/i)?.[1] ?? 0), proteinG: Number(description.match(/~?(\d+)g?\s*protein/i)?.[1] ?? 0) };
    }
    return getCompletionStats(recipe);
  }));
  const totals = values.reduce<Macros>((sum, value) => ({
    calories: sum.calories + clean(value?.calories), proteinG: sum.proteinG + clean(value?.proteinG),
    carbsG: sum.carbsG + clean(value?.carbsG), fatG: sum.fatG + clean(value?.fatG),
  }), { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  await assertAccount(owner);
  const now = new Date();
  // If midnight passed while reading, discard this result rather than label yesterday's meals as today.
  if (day !== widgetDay(now)) return readSnapshot(owner);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const baseCalorieGoal = targets?.calories ?? 2000;
  const activityAllowanceCalories = targets && allowance?.day === day && allowance.enabled && allowance.status === 'ready'
    ? clean(allowance.extraCalories) : 0;
  return { ...totals, day, updatedAt: now.getTime() / 1000, expiresAt: midnight.getTime() / 1000,
    calorieGoal: baseCalorieGoal + activityAllowanceCalories, baseCalorieGoal, activityAllowanceCalories,
    proteinGoal: targets?.proteinG ?? 120,
    carbsGoal: targets?.carbsG ?? 150, fatGoal: targets?.fatG ?? 80 };
}

let queue: Promise<unknown> = Promise.resolve();
async function snapshotWithTimeout(owner: string): Promise<Snapshot> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readSnapshot(owner),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Nutrition data refresh timed out')), 20000); }),
    ]);
  } finally { clearTimeout(timer); }
}
function serialized<T>(action: () => Promise<T>): Promise<T> {
  const next = queue.then(action, action);
  queue = next.catch(() => {});
  return next;
}
export async function refreshNutritionWidget(): Promise<void> {
  if (!native) return;
  await serialized(async () => {
    const owner = await accountId();
    const json = JSON.stringify(await snapshotWithTimeout(owner));
    await assertAccount(owner);
    await native.publish(json);
    if (AppState.currentState === 'active' && await isNutritionActivityEnabled() && await native.status() === 'inactive') {
      await native.start(json);
    }
  });
}
export async function clearNutritionWidget() {
  if (!native) return;
  clearTimeout(refreshTimer);
  await serialized(async () => {
    await native.stop();
    const blank: Snapshot = { day: '', updatedAt: Date.now() / 1000, expiresAt: 0, calories: 0, proteinG: 0,
      carbsG: 0, fatG: 0, calorieGoal: 0, proteinGoal: 0, carbsGoal: 0, fatGoal: 0 };
    await native.publish(JSON.stringify(blank));
  });
}
export async function nutritionActivityStatus(): Promise<string> {
  return native ? native.status() : 'unavailable';
}
export async function startNutritionActivity(): Promise<string> {
  if (!native) return 'unavailable';
  return serialized(async () => {
    const owner = await accountId();
    const json = JSON.stringify(await snapshotWithTimeout(owner));
    await assertAccount(owner);
    await native.publish(json);
    return native.start(json);
  });
}
export async function stopNutritionActivity(): Promise<void> {
  if (native) await serialized(() => native.stop());
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined;
export function scheduleNutritionWidgetRefresh(): void {
  if (!native) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshNutritionWidget().catch(error => console.warn('[NutritionWidget] Refresh failed', error));
  }, 750);
}

