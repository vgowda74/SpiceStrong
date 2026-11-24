import React, { useCallback, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { getCalorieTrackingDays, getWorkoutTrackingDays } from '@/services/trackingDayService';
import { trackerDateKey } from '@/services/mealPlanService';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

type Count = { value: number | null; status: 'loading' | 'ready' | 'error' };
const loading: Count = { value: null, status: 'loading' };

export function TrackingDayCounters({ owner }: { owner: string }) {
  // These filled badges retain white lettering in both app themes.
  const s = useThemedStyles(styles, ['badge', 'value', 'unit']);
  const through = trackerDateKey(new Date());
  const [calories, setCalories] = useState<Count>(loading);
  const [workouts, setWorkouts] = useState<Count>(loading);

  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    const refresh = () => {
      const request = ++generation;
      const save = (setter: typeof setCalories, result: PromiseSettledResult<number>) => {
        if (!active || request !== generation) return;
        setter(result.status === 'fulfilled'
          ? { value: result.value, status: 'ready' }
          : { value: null, status: 'error' });
      };
      void Promise.allSettled([
        getCalorieTrackingDays(owner, through), getWorkoutTrackingDays(owner, through),
      ]).then(([calorieDays, workoutDays]) => {
        save(setCalories, calorieDays);
        save(setWorkouts, workoutDays);
      });
    };
    refresh();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => { active = false; generation += 1; listener.remove(); };
  }, [owner, through]));

  return <View style={s.container}>
    <Text style={s.caption}>Total days</Text>
    <View style={s.row}>
      {([
        { key: 'calories', count: calories, label: 'Cal tracked', icon: 'flame', description: 'days with meals marked consumed' },
        { key: 'workouts', count: workouts, label: 'Workouts', icon: 'barbell', description: 'days with completed workouts' },
      ] as const).map(item => <View key={item.key} style={s.badge} accessible
        accessibilityLabel={`${item.label}. ${item.count.status === 'ready'
          ? `${item.count.value} ${item.description}, all time. Each date counts once.`
          : item.count.status === 'loading' ? 'Loading total days.' : 'Total days unavailable.'}`}>
        <View style={s.emblem}>
          <Ionicons name="shield" size={28} color="#ECECEF" />
          <Ionicons name={item.icon} size={16} color="#2D2D30" style={s.emblemIcon} />
        </View>
        <Text style={s.value}>
          {item.count.status === 'ready' ? item.count.value?.toLocaleString() : item.count.status === 'loading' ? '…' : '—'}
          <Text style={s.unit}> {item.count.value === 1 ? 'day' : 'days'}</Text>
        </Text>
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { marginLeft: 'auto', maxWidth: '100%', gap: 3 },
  caption: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 10, textAlign: 'right' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 },
  badge: { flexDirection: 'row', minHeight: 42, maxWidth: '100%', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 5,
    borderRadius: 10, borderWidth: 1, borderColor: '#454549', backgroundColor: '#2D2D30' },
  emblem: { width: 28, height: 30, alignItems: 'center', justifyContent: 'center' },
  emblemIcon: { position: 'absolute', left: 6, top: 6 },
  value: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 16, fontWeight: '800', flexShrink: 1, fontVariant: ['tabular-nums'] },
  unit: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
});
