import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import { supabase } from './supabase';

let busy = false;
export function listenForReleasePushTaps(): () => void {
  const open = (response: Notifications.NotificationResponse | null) => {
    if (response?.notification.request.content.data?.source !== 'release_update') return;
    void Notifications.clearLastNotificationResponseAsync();
    Linking.openURL('https://apps.apple.com/app/id6760333811').catch(() => {});
  };
  const listener = Notifications.addNotificationResponseReceivedListener(open);
  Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
  return () => listener.remove();
}
/** Uses existing permission; never prompts on launch. Retried on foreground. */
export async function syncReleasePushRegistration(): Promise<void> {
  if (busy || Platform.OS !== 'ios') return;
  busy = true;
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) return;
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    const { error } = await supabase.rpc('register_release_push_token', { push_token: token });
    if (error) throw error;
  } catch { console.warn('[SpiceStrong] Release push registration unavailable; will retry on next app open.'); }
  finally { busy = false; }
}
