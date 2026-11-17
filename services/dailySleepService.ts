import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { accountId, accountPreferences, assertAccount } from './accountData';

type SleepModule = {
  requestSleepReadAccess?: () => Promise<boolean>;
  readSleepDuration?: (start: number, end: number) => Promise<number | null>;
};
const apple = Platform.OS === 'ios' ? requireOptionalNativeModule<SleepModule>('HealthCalories') : null;
const KEY = 'health_sleep_enabled';

export type DailySleep = { status: 'ready'; minutes: number } | { status: 'disconnected' | 'unavailable' | 'no_data' | 'error' };

export async function dailySleepEnabled(): Promise<boolean> {
  return (await accountPreferences.getItem(KEY)) === 'true';
}

export async function connectDailySleep(): Promise<void> {
  const owner = await accountId();
  if (Platform.OS !== 'ios') throw new Error('Apple Health sleep is available on iPhone.');
  if (!apple?.requestSleepReadAccess) throw new Error('Sleep access requires a new iPhone development build.');
  if (!await apple.requestSleepReadAccess()) throw new Error('The Apple Health sleep permission request was not completed.');
  await assertAccount(owner);
  await accountPreferences.setItem(KEY, 'true');
}

export async function disconnectDailySleep(): Promise<void> {
  await accountPreferences.setItem(KEY, 'false');
}

export async function readDailySleep(day: string): Promise<DailySleep> {
  try {
    if (await accountPreferences.getItem(KEY) !== 'true') return { status: 'disconnected' };
    if (Platform.OS !== 'ios') return { status: 'unavailable' };
    if (!apple?.readSleepDuration) return { status: 'unavailable' };
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!match) return { status: 'error' };
    const selected = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (selected.getFullYear() !== Number(match[1]) || selected.getMonth() !== Number(match[2]) - 1 || selected.getDate() !== Number(match[3])) return { status: 'error' };
    if (selected.getTime() > Date.now()) return { status: 'no_data' };

    // Attribute overnight sleep to the day the user wakes, while also including naps that day.
    const start = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate() - 1, 18, 0, 0, 0);
    const end = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate(), 18, 0, 0, 0);
    const until = Math.min(end.getTime(), Date.now());
    const minutes = await apple.readSleepDuration(start.getTime(), until);
    return typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0
      ? { status: 'ready', minutes: Math.round(minutes) }
      : { status: 'no_data' };
  } catch {
    return { status: 'error' };
  }
}
