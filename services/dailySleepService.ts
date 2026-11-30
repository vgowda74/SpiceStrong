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
  if (Platform.OS === 'ios') {
    if (!apple?.requestSleepReadAccess) throw new Error('Sleep access requires a new iPhone development build.');
    if (!await apple.requestSleepReadAccess()) throw new Error('The Apple Health sleep permission request was not completed.');
  } else if (Platform.OS === 'android') {
    const hc = await import('react-native-health-connect');
    if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) throw new Error('Health Connect is unavailable.');
    const granted = await hc.requestPermission([{ accessType: 'read', recordType: 'SleepSession' }]);
    if (!granted.some(item => item.accessType === 'read' && item.recordType === 'SleepSession')) throw new Error('Allow sleep access in Health Connect.');
  } else throw new Error('Sleep tracking is available on iPhone and Android.');
  await assertAccount(owner);
  await accountPreferences.setItem(KEY, 'true');
}

export async function disconnectDailySleep(): Promise<void> {
  await accountPreferences.setItem(KEY, 'false');
}

export async function readDailySleep(day: string): Promise<DailySleep> {
  try {
    if (await accountPreferences.getItem(KEY) !== 'true') return { status: 'disconnected' };
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!match) return { status: 'error' };
    const selected = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (selected.getFullYear() !== Number(match[1]) || selected.getMonth() !== Number(match[2]) - 1 || selected.getDate() !== Number(match[3])) return { status: 'error' };
    if (selected.getTime() > Date.now()) return { status: 'no_data' };

    // Attribute overnight sleep to the day the user wakes, while also including naps that day.
    const start = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate() - 1, 18, 0, 0, 0);
    const end = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate(), 18, 0, 0, 0);
    const until = Math.min(end.getTime(), Date.now());
    let minutes: number | null;
    if (Platform.OS === 'ios') {
      if (!apple?.readSleepDuration) {
        if (__DEV__) console.warn('[Health sleep] Native readSleepDuration method is missing from this installed build.');
        return { status: 'unavailable' };
      }
      minutes = await apple.readSleepDuration(start.getTime(), until);
    } else if (Platform.OS === 'android') {
      const hc = await import('react-native-health-connect');
      if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !await hc.initialize()) return { status: 'unavailable' };
      const permissions = await hc.getGrantedPermissions();
      if (!permissions.some(item => item.accessType === 'read' && item.recordType === 'SleepSession')) return { status: 'disconnected' };
      const { records } = await hc.readRecords('SleepSession', {
        timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: new Date(until).toISOString() },
      });
      const sleepStages = new Set<number>([hc.SleepStageType.SLEEPING, hc.SleepStageType.LIGHT, hc.SleepStageType.DEEP, hc.SleepStageType.REM]);
      const intervals = records.flatMap(record => record.stages?.length
        ? record.stages.filter(stage => sleepStages.has(stage.stage))
          .map(stage => [stage.startTime, stage.endTime] as const)
        : [[record.startTime, record.endTime] as const])
        .map(([startTime, endTime]) => [Math.max(start.getTime(), new Date(startTime).getTime()), Math.min(until, new Date(endTime).getTime())] as const)
        .filter(([startMs, endMs]) => Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs)
        .sort((a, b) => a[0] - b[0]);
      let seconds = 0;
      let merged: readonly [number, number] | null = null;
      for (const interval of intervals) {
        if (merged && interval[0] <= merged[1]) merged = [merged[0], Math.max(merged[1], interval[1])];
        else {
          if (merged) seconds += (merged[1] - merged[0]) / 1000;
          merged = interval;
        }
      }
      if (merged) seconds += (merged[1] - merged[0]) / 1000;
      minutes = seconds > 0 ? seconds / 60 : null;
    } else return { status: 'unavailable' };
    return typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0
      ? { status: 'ready', minutes: Math.round(minutes) }
      : { status: 'no_data' };
  } catch (error) {
    if (__DEV__) console.warn('[Health sleep] Read failed:', error instanceof Error ? error.message : 'Unknown error');
    return { status: 'error' };
  }
}
