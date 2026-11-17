import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { accountId, accountPreferences, assertAccount } from './accountData';

type StepsModule = { requestStepReadAccess?: () => Promise<boolean>; readSteps?: (start: number, end: number) => Promise<number | null> };
const apple = Platform.OS === 'ios' ? requireOptionalNativeModule<StepsModule>('HealthCalories') : null;
const KEY = 'health_steps_enabled';
export type DailySteps = { status: 'ready'; count: number } | { status: 'disconnected' | 'unavailable' | 'no_data' | 'error' };

export async function connectDailySteps() {
  const owner = await accountId();
  if (Platform.OS === 'ios') {
    if (!apple?.requestStepReadAccess) throw new Error('Steps require an updated app build.');
    if (!await apple.requestStepReadAccess()) throw new Error('The steps permission request was not completed.');
  } else if (Platform.OS === 'android') {
    const hc = await import('react-native-health-connect');
    if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) throw new Error('Health Connect is unavailable.');
    const granted = await hc.requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
    if (!granted.some(item => item.accessType === 'read' && item.recordType === 'Steps')) throw new Error('Allow steps access in Health Connect.');
  } else throw new Error('Steps are available on iPhone and Android.');
  await assertAccount(owner);
  await accountPreferences.setItem(KEY, 'true');
}

export async function readDailySteps(): Promise<DailySteps> {
  try {
    if (await accountPreferences.getItem(KEY) !== 'true') return { status: 'disconnected' };
    const now = new Date(); const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let count: number | null;
    if (Platform.OS === 'ios') {
      if (!apple?.readSteps) return { status: 'unavailable' };
      count = await apple.readSteps(start.getTime(), now.getTime());
    } else if (Platform.OS === 'android') {
      const hc = await import('react-native-health-connect');
      if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) return { status: 'unavailable' };
      const granted = await hc.getGrantedPermissions();
      if (!granted.some(item => item.accessType === 'read' && item.recordType === 'Steps')) return { status: 'disconnected' };
      const result = await hc.aggregateRecord({ recordType: 'Steps', timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: now.toISOString() } });
      count = result.dataOrigins?.length ? result.COUNT_TOTAL : null;
    } else return { status: 'unavailable' };
    return count !== null && Number.isFinite(count) && count >= 0 ? { status: 'ready', count: Math.round(count) } : { status: 'no_data' };
  } catch { return { status: 'error' }; }
}
