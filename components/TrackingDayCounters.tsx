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
  const s = useThemedStyles(styles);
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
        { key: 'calories', count: calories, label: 'Cal tracked', icon: 'flame', accent: '#E85D26', description: 'days with meals marked consumed' },
        { key: 'workouts', count: workouts, label: 'Workouts', icon: 'barbell', accent: '#3488F5', description: 'days with completed workouts' },
      ] as const).map(item => <View key={item.key} style={s.badge} accessible
        accessibilityLabel={`${item.label}. ${item.count.status === 'ready'
          ? `${item.count.value} ${item.description}, all time. Each date counts once.`
          : item.count.status === 'loading' ? 'Loading total days.' : 'Total days unavailable.'}`}>
        <View style={s.valueRow}>
          <Ionicons name={item.icon} size={16} color={item.accent} />
          <Text style={s.value}>{item.count.status === 'ready' ? item.count.value?.toLocaleString() : item.count.status === 'loading' ? '…' : '—'}</Text>
        </View>
        <Text style={s.label}>{item.label}</Text>
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { marginLeft: 'auto', maxWidth: '100%', gap: 3 },
  caption: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 10, textAlign: 'right' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 },
  badge: { minWidth: 66, alignItems: 'center', gap: 2, paddingHorizontal: 8, paddingVertical: 5,
    borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight },
  valueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  value: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 10, fontWeight: '600' },
});
