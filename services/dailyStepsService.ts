import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { accountId, accountPreferences, assertAccount } from './accountData';

type StepsModule = { requestStepReadAccess?: () => Promise<boolean>; readSteps?: (start: number, end: number) => Promise<number | null> };
const apple = Platform.OS === 'ios' ? requireOptionalNativeModule<StepsModule>('HealthCalories') : null;
const KEY = 'health_steps_enabled';
export type DailySteps = { status: 'ready'; count: number } | { status: 'disconnected' | 'unavailable' | 'no_data' | 'error' };

export async function dailyStepsEnabled(): Promise<boolean> {
  return (await accountPreferences.getItem(KEY)) === 'true';
}

export async function disconnectDailySteps(): Promise<void> {
  await accountPreferences.setItem(KEY, 'false');
}

export async function connectDailySteps() {
  const owner = await accountId();
  if (Platform.OS === 'ios') {
    if (!apple?.requestStepReadAccess) throw new Error('Steps require an updated app build.');
    if (!await apple.requestStepReadAccess()) throw new Error('The steps permission request was not completed.');
  } else if (Platform.OS === 'android') {
    const hc = await import('react-native-health-connect');
    if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) throw new Error('Health Connect is unavailable.');
    const granted = await hc.requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
    if (!granted.some(item => 'recordType' in item && item.accessType === 'read' && item.recordType === 'Steps')) throw new Error('Allow steps access in Health Connect.');
  } else throw new Error('Steps are available on iPhone and Android.');
  await assertAccount(owner);
  await accountPreferences.setItem(KEY, 'true');
}

export async function readDailySteps(day?: string): Promise<DailySteps> {
  try {
    if (await accountPreferences.getItem(KEY) !== 'true') return { status: 'disconnected' };
    const now = new Date();
    if (day !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { status: 'error' };
    const start = day ? new Date(`${day}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!Number.isFinite(start.getTime()) || start > now) return { status: 'no_data' };
    const end = new Date(Math.min(now.getTime(), new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1).getTime()));
    let count: number | null;
    if (Platform.OS === 'ios') {
      if (!apple?.readSteps) {
        if (__DEV__) console.warn('[Health steps] Native readSteps method is missing from this installed build.');
        return { status: 'unavailable' };
      }
      count = await apple.readSteps(start.getTime(), end.getTime());
    } else if (Platform.OS === 'android') {
      const hc = await import('react-native-health-connect');
      if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) return { status: 'unavailable' };
      const granted = await hc.getGrantedPermissions();
      if (!granted.some(item => 'recordType' in item && item.accessType === 'read' && item.recordType === 'Steps')) return { status: 'disconnected' };
      const result = await hc.aggregateRecord({ recordType: 'Steps', timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() } });
      count = result.dataOrigins?.length ? result.COUNT_TOTAL : null;
    } else return { status: 'unavailable' };
    return count !== null && Number.isFinite(count) && count >= 0 ? { status: 'ready', count: Math.round(count) } : { status: 'no_data' };
  } catch (error) {
    if (__DEV__) console.warn('[Health steps] Read failed:', error instanceof Error ? error.message : 'Unknown error');
    return { status: 'error' };
  }
}
