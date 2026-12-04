import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Linking, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { NutritionWidgetControl } from '@/components/NutritionWidgetControl';
import { MealReminderPreferences } from '@/components/MealReminderPreferences';
import { themePreferencePalette as preferencePalette } from '@/src/theme/preferencePalette';
import { cardDepth } from '@/src/theme/cardDepth';

export default function PreferencesScreen() {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const router = useRouter();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const tones = preferencePalette(light);
  const accent = tones[0].ink;
  const card = (index: 0 | 1 | 2 | 3, padding = 18) => ({ padding,
    backgroundColor: tones[index].surface, marginBottom: 24, ...cardDepth(theme, selectedCardStyle) });
  const [permission, setPermission] = useState<Notifications.NotificationPermissionsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [permissionError, setPermissionError] = useState(false);
  const refreshPermission = useCallback(async () => {
    try { setPermission(await Notifications.getPermissionsAsync()); setPermissionError(false); }
    catch { setPermissionError(true); }
  }, []);
  useEffect(() => {
    void refreshPermission();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refreshPermission(); });
    return () => listener.remove();
  }, [refreshPermission]);
  const enabled = permission?.granted || permission?.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  const manageNotifications = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const current = await Notifications.getPermissionsAsync();
      if (current.granted || current.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL || !current.canAskAgain) {
        await Linking.openSettings();
      } else {
        setPermission(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } }));
        void import('@/services/releasePushService').then(m => m.syncReleasePushRegistration());
      }
      setPermissionError(false);
    } catch { Alert.alert('Could not open notifications', 'Please try again or open your phone Settings to manage SpiceStrong notifications.'); }
    finally { setBusy(false); }
  };
  return <SafeAreaView style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0F0F0F' }}>
    <HeaderFrame style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 }}>
      <BackButton accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={{ padding: 10 }} />
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 26, fontWeight: '700' }}>App Preferences</Text>
    </HeaderFrame>
    <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
      <View style={card(0, 6)}>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/screens/ThemeScreen')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 54 }}>
          <Ionicons name="color-palette-outline" size={24} color={accent} /><Text style={{ fontFamily: Typography.fontFamily, flex: 1, color: ink, fontSize: 17, fontWeight: '700' }}>Appearance</Text><Ionicons name="chevron-forward" size={20} color={ink} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/screens/HealthConnectionScreen')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 54, borderTopWidth: 1, borderTopColor: tones[0].border }}>
          <Ionicons name="heart-outline" size={24} color={accent} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 17, fontWeight: '700' }}>{Platform.OS === 'ios' ? 'Apple Health · HealthKit' : 'Health Connect'}</Text>
            <Text style={{ fontFamily: Typography.fontFamily, color: ink, opacity: 0.75, fontSize: 13, lineHeight: 19 }}>{Platform.OS === 'ios' ? 'Optional activity, steps, and sleep summaries' : 'Connect Health Connect for activity, steps, and sleep'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={ink} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: '/auth/welcome', params: { preview: 'true' } })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 54, borderTopWidth: 1, borderTopColor: tones[0].border }}>
          <Ionicons name="compass-outline" size={24} color={accent} />
          <Text style={{ fontFamily: Typography.fontFamily, flex: 1, color: ink, fontSize: 17, fontWeight: '700' }}>View app tour</Text>
          <Ionicons name="chevron-forward" size={20} color={ink} />
        </TouchableOpacity>
      </View>
      <View style={card(1)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="notifications-outline" size={24} color={tones[1].ink} />
          <Text style={{ fontFamily: Typography.fontFamily, color: tones[1].ink, fontSize: Typography.sectionTitle, fontWeight: '700' }}>Notifications</Text>
        </View>
        <Text accessibilityLiveRegion="polite" style={{ color: ink, opacity: 0.75, marginTop: 10, marginBottom: 16, lineHeight: 21 }}>
          {permissionError ? 'Unable to check notification permissions.' : !permission ? 'Checking notification permissions…' : enabled ? 'Notifications are allowed. Manage alerts and sounds in your phone Settings.' : 'Allow SpiceStrong to send notifications. You can change this in your phone Settings anytime.'}
        </Text>
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { void manageNotifications(); }} style={{ backgroundColor: tones[1].active, borderRadius: 6, padding: 14, alignItems: 'center', opacity: busy ? 0.6 : 1 }}>
          <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700' }}>{busy ? 'Opening…' : enabled ? 'Manage Notifications' : 'Allow Notifications'}</Text>
        </TouchableOpacity>
      </View>
      <MealReminderPreferences />
      <Text style={{ fontFamily: Typography.fontFamily, color: tones[3].ink, fontSize: Typography.sectionTitle, fontWeight: '700' }}>Live Activity</Text>
      <NutritionWidgetControl />
    </ScrollView>
  </SafeAreaView>;
}
