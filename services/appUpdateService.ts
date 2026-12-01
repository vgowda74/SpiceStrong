import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Alert, AppState, Linking, Platform } from 'react-native';

const STORE_URL = Platform.OS === 'android'
  ? 'https://play.google.com/store/apps/details?id=com.spicestrong.app'
  : 'https://apps.apple.com/app/id6760333811';
const KEY = 'spicestrong_update_notice';
let checking = false;
let lastCheck = 0;
let shownThisSession = false;
function newerVersion(available: string, installed: string): boolean {
  if (!/^\d+(\.\d+)*$/.test(available) || !/^\d+(\.\d+)*$/.test(installed)) return false;
  const a = available.split('.').map(Number), b = installed.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

/** Only announces store-available updates; never blocks app use. */
export async function checkForAppUpdate(): Promise<void> {
  if (__DEV__ || !['ios', 'android'].includes(Platform.OS) || checking || shownThisSession || AppState.currentState !== 'active' || Date.now() - lastCheck < 6 * 60 * 60 * 1000) return;
  checking = true;
  lastCheck = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    let version: string;
    if (Platform.OS === 'android') {
      const updater = requireOptionalNativeModule<{ getAvailableVersionCode(): Promise<string | null> }>('SpiceStrongAppUpdate');
      if (!updater) return;
      let nativeTimeout: ReturnType<typeof setTimeout> | undefined;
      const available = await Promise.race([
        updater.getAvailableVersionCode(),
        new Promise<null>(resolve => { nativeTimeout = setTimeout(() => resolve(null), 8000); }),
      ]).finally(() => { if (nativeTimeout) clearTimeout(nativeTimeout); });
      if (!available || !/^\d+$/.test(available)) return;
      version = `android:${available}`;
    } else {
      const application = requireOptionalNativeModule<{ nativeApplicationVersion?: string }>('ExpoApplication');
      const installed = application?.nativeApplicationVersion ?? Constants.expoConfig?.version;
      if (!installed) return;
      const response = await fetch('https://itunes.apple.com/lookup?id=6760333811&country=us', { signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json();
      const release = data.results?.find((item: { trackId?: number; bundleId?: string }) => item.trackId === 6760333811 && item.bundleId === 'com.spicestrong.app');
      if (typeof release?.version !== 'string' || !newerVersion(release.version, installed)) return;
      version = release.version;
    }
    const raw = await AsyncStorage.getItem(KEY);
    const previous = raw ? JSON.parse(raw) : null;
    if (previous?.version === version && Date.now() - previous.shownAt < 3 * 24 * 60 * 60 * 1000) return;
    if (AppState.currentState !== 'active') return;
    await AsyncStorage.setItem(KEY, JSON.stringify({ version, shownAt: Date.now() }));
    shownThisSession = true;
    const storeName = Platform.OS === 'android' ? 'Google Play' : 'the App Store';
    Alert.alert('Update available', `A newer version of SpiceStrong is available in ${storeName}.`, [
      { text: 'Not Now', style: 'cancel' },
      { text: 'Update', onPress: () => { Linking.openURL(STORE_URL).catch(() => Alert.alert('Could not open store', `Search for SpiceStrong in ${storeName} to update.`)); } },
    ]);
  } catch { /* Offline or unavailable store metadata must not interrupt app use. */ }
  finally { clearTimeout(timeout); checking = false; }
}
