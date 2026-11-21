import { accountId, assertAccount, readRecord, saveRecords } from './accountData';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

// An older connection granted read-only device access. Connecting again opts this account into syncing daily totals.
const healthKey = async () => 'health_calories_sync:' + await accountId();
type AppleHealth = { isAvailable(): Promise<boolean>; requestReadAccess(): Promise<boolean>; readActiveCalories(start: number, end: number): Promise<number | null> };
const apple = Platform.OS === 'ios' ? requireOptionalNativeModule<AppleHealth>('HealthCalories') : null;
export const healthProvider = Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect';
export type HealthCalories = { status: 'ready'; calories: number; saved?: boolean } | { status: 'disconnected' | 'unavailable' | 'no_data' | 'permission' | 'error' };
export const healthCaloriesEnabled = async () => (await AsyncStorage.getItem(await healthKey())) === 'true';
export async function disconnectHealthCalories(): Promise<void> { await AsyncStorage.setItem(await healthKey(), 'false'); }
export async function connectHealthCalories(): Promise<void> {
  const owner = await accountId();
  if (Platform.OS === 'ios') {
    if (!apple) throw new Error('Install the new development build to use Apple Health.');
    if (!await apple.isAvailable()) throw new Error('Apple Health is not available on this device.');
    if (!await apple.requestReadAccess()) throw new Error('The Apple Health permission request was not completed.');
  } else if (Platform.OS === 'android') {
    const hc = await import('react-native-health-connect');
    if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) throw new Error('Install or update Health Connect on this phone, then try again.');
    const granted = await hc.requestPermission([{ accessType: 'read', recordType: 'ActiveCaloriesBurned' }]);
    if (!granted.some(p => 'recordType' in p && p.recordType === 'ActiveCaloriesBurned' && p.accessType === 'read')) throw new Error('Allow read access to active calories burned in Health Connect.');
  } else throw new Error('Health connections are available on iPhone and Android.');
  // On iOS this tracks the user's request to connect, not proof of read permission.
  await assertAccount(owner);
  await AsyncStorage.setItem('health_calories_sync:' + owner, 'true');
}
async function deviceCalories(day: string): Promise<HealthCalories> {
  try {
    if (!await healthCaloriesEnabled()) return { status: 'disconnected' };
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!match) return { status: 'error' };
    const start = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    if (start.getFullYear() !== Number(match[1]) || start.getMonth() !== Number(match[2]) - 1 || start.getDate() !== Number(match[3])) return { status: 'error' };
    if (start.getTime() > Date.now()) return { status: 'no_data' };
    const until = Math.min(end.getTime(), Date.now());
    let calories: number | null | undefined;
    if (Platform.OS === 'ios') {
      if (!apple || !await apple.isAvailable()) return { status: 'unavailable' };
      calories = await apple.readActiveCalories(start.getTime(), until);
    } else if (Platform.OS === 'android') {
      const hc = await import('react-native-health-connect');
      if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) return { status: 'unavailable' };
      const permissions = await hc.getGrantedPermissions();
      if (!permissions.some(p => 'recordType' in p && p.recordType === 'ActiveCaloriesBurned' && p.accessType === 'read')) return { status: 'permission' };
      const result = await hc.aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: new Date(until).toISOString() } });
      calories = result.dataOrigins?.length ? result.ACTIVE_CALORIES_TOTAL?.inKilocalories : null;
    } else return { status: 'unavailable' };
    return typeof calories === 'number' && Number.isFinite(calories) && calories >= 0 ? { status: 'ready', calories } : { status: 'no_data' };
  } catch { return { status: 'error' }; }
}

export async function readHealthCalories(day: string): Promise<HealthCalories> {
  try {
    const owner = await accountId();
    const device = await deviceCalories(day);
    if (device.status === 'ready') {
      const saved = await readRecord<number>(owner, 'active_energy', day);
      if (saved !== device.calories) await saveRecords(owner, [{ kind: 'active_energy', id: day, day, value: device.calories }]);
      return device;
    }
    const saved = await readRecord<number>(owner, 'active_energy', day);
    return typeof saved === 'number' ? { status: 'ready', calories: saved, saved: true } : device;
  } catch { return { status: 'error' }; }
}

/** Reads active energy only during a completed workout's start/end window. */
export async function readWorkoutActiveCalories(startMs: number, endMs: number): Promise<HealthCalories> {
  try {
    if (!await healthCaloriesEnabled()) return { status: 'disconnected' };
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return { status: 'error' };
    let calories: number | null | undefined;
    if (Platform.OS === 'ios') {
      if (!apple || !await apple.isAvailable()) return { status: 'unavailable' };
      calories = await apple.readActiveCalories(startMs, endMs);
    } else if (Platform.OS === 'android') {
      const hc = await import('react-native-health-connect');
      if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) return { status: 'unavailable' };
      const permissions = await hc.getGrantedPermissions();
      if (!permissions.some(p => 'recordType' in p && p.recordType === 'ActiveCaloriesBurned' && p.accessType === 'read')) return { status: 'permission' };
      const result = await hc.aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: {
        operator: 'between', startTime: new Date(startMs).toISOString(), endTime: new Date(endMs).toISOString(),
      } });
      calories = result.dataOrigins?.length ? result.ACTIVE_CALORIES_TOTAL?.inKilocalories : null;
    } else return { status: 'unavailable' };
    return typeof calories === 'number' && Number.isFinite(calories) && calories >= 0
      ? { status: 'ready', calories }
      : { status: 'no_data' };
  } catch { return { status: 'error' }; }
}
