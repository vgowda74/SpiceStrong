/** Admin tools follow the authenticated super-admin account, never a client device ID. */
import { supabase } from './supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

export const DEVICE_ID_KEY = 'spicestrong_device_id';

const ENV_ADMIN_DEVICE_IDS: string = process.env.EXPO_PUBLIC_ADMIN_DEVICE_IDS ?? '';
const ENV_ENABLE_ADMIN_TOOLS = process.env.EXPO_PUBLIC_ENABLE_ADMIN_TOOLS ?? '';

// Legacy IDs retained for migration compatibility; they do not grant admin access.
export const ADMIN_DEVICE_IDS: string[] = Array.from(new Set([
  'ios_1773504689845_bf8ebqh4',
  ...ENV_ADMIN_DEVICE_IDS
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
]));

let cachedDeviceId: string | null = null;

export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    let id = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = `${Platform.OS}_${Crypto.randomUUID()}`;
      await AsyncStorage.setItem(DEVICE_ID_KEY, id);
    }
    cachedDeviceId = id;
    return id;
  } catch {
    // Stable for the session even if AsyncStorage is unavailable
    cachedDeviceId = `session_${Crypto.randomUUID()}`;
    return cachedDeviceId;
  }
}

export async function isAdmin(): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return false;
  const { data, error } = await supabase.rpc('spicestrong_is_super_admin');
  // Fail closed if database setup is missing. Never fall back to a device ID or email string.
  return !error && data === true;
}

export function isAdminDeviceId(deviceId: string | null | undefined): boolean {
  return !!deviceId && ADMIN_DEVICE_IDS.includes(deviceId);
}

export function isAdminToolsBuild(): boolean {
  return __DEV__
    || Constants.appOwnership === 'expo'
    || ENV_ENABLE_ADMIN_TOOLS.toLowerCase() === 'true';
}
