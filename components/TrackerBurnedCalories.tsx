import { Typography } from '@/src/theme/typography';
import React, { useCallback, useState } from 'react';
import { AppState, Platform, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { readHealthCalories, healthProvider, type HealthCalories } from '@/services/healthCaloriesService';

export function TrackerBurnedCalories({ date, ink, secondary }: { date: string; ink: string; secondary: string }) {
  const router = useRouter();
  const [result, setResult] = useState<HealthCalories | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (pending || AppState.currentState !== 'active') return;
      pending = true;
      const value = await readHealthCalories(date);
      if (active) setResult(value);
      pending = false;
    };
    setResult(null); void refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const timer = setInterval(() => { void refresh(); }, 60000);
    return () => { active = false; listener.remove(); clearInterval(timer); };
  }, [date]));
  const message = !result ? 'Loading…' : result.status === 'ready' ? (result.saved ? 'Active energy · saved to your account' : `Active energy · ${healthProvider}`) : result.status === 'disconnected' ? `Connect ${healthProvider}` : result.status === 'no_data' ? 'No accessible data · check sync and permissions' : result.status === 'permission' ? 'Allow active calorie access' : result.status === 'unavailable' ? 'Requires a compatible device and new app build' : 'Unable to read data · try again';
  const source = Platform.OS === 'ios' ? 'Apple Health · HealthKit' : healthProvider;
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Calories burned. ${source}. ${message}. Manage health connection`} onPress={() => router.push('/screens/HealthConnectionScreen')} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 }}>
    <View style={{ flex: 1, gap: 5 }}>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.sectionTitle, fontWeight: '700' }}>Calories burned</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: Typography.caption }}>{source}</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: Typography.caption }}>{message}</Text>
    </View>
    <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 26, fontWeight: '700' }}>{result?.status === 'ready' ? `${Math.round(result.calories)} kcal` : '—'}</Text>
  </TouchableOpacity>;
}
