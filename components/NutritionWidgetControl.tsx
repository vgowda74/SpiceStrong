import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Platform, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAppTheme } from '@/src/theme/AppTheme';
import { nutritionActivityStatus, startNutritionActivity, stopNutritionActivity } from '@/services/nutritionWidgetService';

export function NutritionWidgetControl() {
  const { theme } = useAppTheme();
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const light = theme === 'performance';
  const readStatus = useCallback(() => { nutritionActivityStatus().then(setStatus).catch(() => setStatus('unavailable')); }, []);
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
      if (status === 'active') await stopNutritionActivity();
      else {
        const result = await startNutritionActivity();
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
  return <View style={{ marginTop: 12, marginBottom: 18, padding: 14, borderRadius: 16, backgroundColor: light ? '#F3F6FA' : '#1D1814', gap: 8 }}>
    <Text style={{ color: light ? '#172334' : '#F8F1E8', fontSize: 16, fontWeight: '800' }}>Nutrition on your Lock Screen</Text>
    <Text style={{ color: light ? '#46566B' : '#D8C8B8', fontSize: 12, lineHeight: 18 }}>Show today’s remaining calories and macros. Updates when you log meals in SpiceStrong. iOS ends Live Activities after up to 8 hours.</Text>
    <TouchableOpacity accessibilityRole="button" disabled={busy || status === 'loading'} onPress={toggle}
      style={{ backgroundColor: light ? '#1664D9' : '#8F3A1F', borderRadius: 12, padding: 12, alignItems: 'center' }}>
      {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{status === 'active' ? 'Stop Live Activity' : 'Show on Lock Screen'}</Text>}
    </TouchableOpacity>
    <Text style={{ color: light ? '#46566B' : '#D8C8B8', fontSize: 12, lineHeight: 18 }}>Home Screen widget: touch and hold your Home Screen → Edit → Add Widget → SpiceStrong.</Text>
  </View>;
}
