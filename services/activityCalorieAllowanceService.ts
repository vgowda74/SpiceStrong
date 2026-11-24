import { DeviceEventEmitter } from 'react-native';
import { accountId, assertAccount, readRecord, saveRecords } from './accountData';
import { healthCaloriesEnabled, readHealthCalories, type HealthCalories } from './healthCaloriesService';

export type ActivityAllowanceSettings = {
  enabled: boolean;
  baselineCalories: number;
  creditPercent: number;
};

export const DEFAULT_ACTIVITY_ALLOWANCE_SETTINGS: ActivityAllowanceSettings = {
  enabled: false,
  baselineCalories: 400,
  creditPercent: 60,
};
export const ACTIVITY_ALLOWANCE_CHANGED = 'spicestrong:activityAllowanceChanged';
const SETTINGS_KEY = 'activity_calorie_allowance';

export type DailyActivityAllowance = ActivityAllowanceSettings & {
  day: string;
  activeCalories: number | null;
  extraCalories: number;
  source: 'live' | 'saved' | 'none';
  status: 'ready' | 'disabled' | 'unavailable';
};

function validSettings(value: unknown): value is ActivityAllowanceSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const settings = value as ActivityAllowanceSettings;
  return typeof settings.enabled === 'boolean'
    && typeof settings.baselineCalories === 'number' && Number.isFinite(settings.baselineCalories)
    && settings.baselineCalories >= 0 && settings.baselineCalories <= 100_000
    && typeof settings.creditPercent === 'number' && Number.isFinite(settings.creditPercent)
    && settings.creditPercent >= 0 && settings.creditPercent <= 100;
}

/** The saved food goal and macro targets are never rewritten by this credit. */
export function calculateActivityCalorieAllowance(activeCalories: number | null, settings: ActivityAllowanceSettings): number {
  if (!validSettings(settings) || !settings.enabled || typeof activeCalories !== 'number'
    || !Number.isFinite(activeCalories) || activeCalories < 0 || activeCalories > 100_000) return 0;
  return Math.round(Math.max(0, activeCalories - settings.baselineCalories) * settings.creditPercent / 100);
}

export async function getActivityAllowanceSettings(suppliedOwner?: string): Promise<ActivityAllowanceSettings> {
  const owner = suppliedOwner ?? await accountId();
  await assertAccount(owner);
  const stored = await readRecord<unknown>(owner, 'preference', SETTINGS_KEY);
  await assertAccount(owner);
  let parsed = stored;
  if (typeof stored === 'string') { try { parsed = JSON.parse(stored); } catch { parsed = null; } }
  return validSettings(parsed) ? { ...parsed } : { ...DEFAULT_ACTIVITY_ALLOWANCE_SETTINGS };
}

export async function saveActivityAllowanceSettings(settings: ActivityAllowanceSettings, suppliedOwner?: string): Promise<void> {
  if (!validSettings(settings)) throw new Error('Enter a non-negative activity baseline and a credit percentage from 0 to 100.');
  const owner = suppliedOwner ?? await accountId();
  await assertAccount(owner);
  const normalized = { enabled: settings.enabled, baselineCalories: Math.round(settings.baselineCalories),
    creditPercent: Math.round(settings.creditPercent * 10) / 10 };
  await saveRecords(owner, [{ kind: 'preference', id: SETTINGS_KEY, value: JSON.stringify(normalized) }]);
  await assertAccount(owner);
  DeviceEventEmitter.emit(ACTIVITY_ALLOWANCE_CHANGED, owner);
  // Match profile/meal edits: refresh the existing widget without a native change.
  void import('./nutritionWidgetService').then(module => module.scheduleNutritionWidgetRefresh()).catch(() => {});
}

function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function validDay(day: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]);
}

/** Recalculate any selected date with current settings and that day's Active Energy. */
export async function getDailyActivityAllowance(day: string, suppliedOwner?: string, providedHealth?: HealthCalories): Promise<DailyActivityAllowance> {
  const owner = suppliedOwner ?? await accountId();
  const settings = await getActivityAllowanceSettings(owner);
  const empty: DailyActivityAllowance = { ...settings, day, activeCalories: null, extraCalories: 0,
    source: 'none', status: settings.enabled ? 'unavailable' : 'disabled' };
  const today = localDay();
  if (!settings.enabled || !validDay(day) || day > today) return empty;
  const isPastDay = day < today;
  // Past dates can use account-saved totals even on a new/disconnected phone.
  // readHealthCalories still respects device permission and falls back only to
  // this account's saved total for the exact date; workout totals overlap it.
  if (!isPastDay && !await healthCaloriesEnabled()) { await assertAccount(owner); return empty; }
  const health = providedHealth ?? await readHealthCalories(day);
  await assertAccount(owner);
  if (health.status !== 'ready' || !Number.isFinite(health.calories) || health.calories < 0 || health.calories > 100_000) return empty;
  // Today's disconnected/error fallback has no freshness timestamp. Do not turn
  // it into an automatic food credit. A dated saved past-day total remains useful.
  if (health.saved && !isPastDay) return empty;
  return { ...settings, day, activeCalories: health.calories,
    extraCalories: calculateActivityCalorieAllowance(health.calories, settings),
    source: health.saved ? 'saved' : 'live', status: 'ready' };
}
