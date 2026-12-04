import { Typography } from '@/src/theme/typography';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Platform, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAppTheme } from '@/src/theme/AppTheme';
import { themePreferencePalette as preferencePalette } from '@/src/theme/preferencePalette';
import { cardDepth } from '@/src/theme/cardDepth';
import { isNutritionActivityEnabled, setNutritionActivityEnabled, nutritionActivityStatus, startNutritionActivity } from '@/services/nutritionWidgetService';

export function NutritionWidgetControl() {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const { theme } = useAppTheme();
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const light = theme === 'performance';
  const tone = preferencePalette(light)[3];
  const readStatus = useCallback(() => {
    Promise.all([nutritionActivityStatus(), isNutritionActivityEnabled()]).then(([nextStatus, preference]) => {
      setStatus(nextStatus); setEnabled(preference);
    }).catch(() => setStatus('unavailable'));
  }, []);
  useFocusEffect(useCallback(() => { readStatus(); }, [readStatus]));
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => { if (state === 'active') readStatus(); });
    return () => listener.remove();
  }, [readStatus]);
  if (Platform.OS !== 'ios') return null;
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (enabled) await setNutritionActivityEnabled(false);
      else {
        await setNutritionActivityEnabled(true);
        // Refresh may already have started the activity. Avoid restarting it.
        const currentStatus = await nutritionActivityStatus();
        const result = currentStatus === 'active' ? 'active' : await startNutritionActivity();
        if (['unsupported', 'unavailable', 'disabled', 'expired'].includes(result)) {
          Alert.alert('Live Activity unavailable', result === 'disabled'
            ? 'Enable Live Activities for SpiceStrong in iPhone Settings, then try again.'
            : result === 'unsupported' ? 'Live Activities require iOS 16.2 or later.'
            : result === 'expired' ? 'Today’s nutrition data changed. Please try again.'
            : 'This app version does not include the widget extension. Install the next native build.');
        }
      }
      readStatus();
    } catch {
      Alert.alert('Could not update Live Activity', 'Open SpiceStrong in the foreground and try again.');
    } finally { setBusy(false); }
  };
  return <View style={{ marginTop: 12, marginBottom: 18, padding: 18, borderRadius: 6, borderWidth: 1, borderLeftWidth: 4,
    borderColor: tone.border, backgroundColor: tone.surface, gap: 8, ...cardDepth(theme, selectedCardStyle) }}>
    <Text style={{ fontFamily: Typography.fontFamily, color: tone.ink, fontSize: Typography.body, fontWeight: '700' }}>Nutrition on your Lock Screen</Text>
    <Text style={{ fontFamily: Typography.fontFamily, color: light ? '#46566B' : '#D8C8B8', fontSize: Typography.caption, lineHeight: 18 }}>Enabled by default. Show today’s remaining calories and macros when you open SpiceStrong. Turn this off anytime below. iOS controls availability and may end the activity.</Text>
    <TouchableOpacity accessibilityRole="button" disabled={busy || status === 'loading'} onPress={toggle}
      style={{ backgroundColor: tone.active, borderRadius: 6, padding: 12, alignItems: 'center' }}>
      {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' }}>{enabled ? 'Disable Live Activity' : 'Enable Live Activity'}</Text>}
    </TouchableOpacity>
    <Text style={{ fontFamily: Typography.fontFamily, color: light ? '#46566B' : '#D8C8B8', fontSize: Typography.caption, lineHeight: 18 }}>Home Screen widget: touch and hold your Home Screen → Edit → Add Widget → SpiceStrong.</Text>
  </View>;
}
