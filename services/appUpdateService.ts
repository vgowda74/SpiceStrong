import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Alert, AppState, Linking, Platform } from 'react-native';

const STORE_URL = 'https://apps.apple.com/app/id6760333811';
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

/** Only announces public App Store versions; never blocks app use. */
export async function checkForAppUpdate(): Promise<void> {
  if (__DEV__ || Platform.OS !== 'ios' || checking || shownThisSession || AppState.currentState !== 'active' || Date.now() - lastCheck < 6 * 60 * 60 * 1000) return;
  checking = true;
  lastCheck = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const application = requireOptionalNativeModule<{ nativeApplicationVersion?: string }>('ExpoApplication');
    const installed = application?.nativeApplicationVersion ?? Constants.expoConfig?.version;
    if (!installed) return;
    const response = await fetch('https://itunes.apple.com/lookup?id=6760333811&country=us', { signal: controller.signal });
    if (!response.ok) return;
    const data = await response.json();
    const release = data.results?.find((item: { trackId?: number; bundleId?: string }) => item.trackId === 6760333811 && item.bundleId === 'com.spicestrong.app');
    if (typeof release?.version !== 'string' || !newerVersion(release.version, installed)) return;
    const raw = await AsyncStorage.getItem(KEY);
    const previous = raw ? JSON.parse(raw) : null;
    if (previous?.version === release.version && Date.now() - previous.shownAt < 3 * 24 * 60 * 60 * 1000) return;
    if (AppState.currentState !== 'active') return;
    await AsyncStorage.setItem(KEY, JSON.stringify({ version: release.version, shownAt: Date.now() }));
    shownThisSession = true;
    Alert.alert('Update available', `SpiceStrong ${release.version} is available in the App Store.`, [
      { text: 'Not Now', style: 'cancel' },
      { text: 'Update', onPress: () => { Linking.openURL(STORE_URL).catch(() => Alert.alert('Could not open App Store', 'Search for SpiceStrong in the App Store to update.')); } },
    ]);
  } catch { /* Offline or unavailable store metadata must not interrupt app use. */ }
  finally { clearTimeout(timeout); checking = false; }
}
