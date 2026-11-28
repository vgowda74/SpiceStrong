import React, { useCallback, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { getCalorieTrackingDays, getWorkoutTrackingDays } from '@/services/trackingDayService';
import { trackerDateKey } from '@/services/mealPlanService';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

type Count = { value: number | null; status: 'loading' | 'ready' | 'error' };
const loading: Count = { value: null, status: 'loading' };

export function TrackingDayCounters({ owner }: { owner: string }) {
  const router = useRouter();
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
    <View style={s.row}>
      {([
        { key: 'calories', section: 'nutrition', count: calories, label: 'Cal tracked', icon: 'nutrition', description: 'days with meals marked consumed',
          background: '#B3481D', border: '#D87239', shield: '#FFE0B3', iconColor: '#267442' },
        { key: 'workouts', section: 'training', count: workouts, label: 'Workouts', icon: 'barbell', description: 'days with completed workouts',
          background: '#1D5FC2', border: '#4F87E3', shield: '#DDEEFF', iconColor: '#164A9C' },
      ] as const).map(item => <TouchableOpacity key={item.key} style={s.touchTarget}
        activeOpacity={0.8} accessibilityRole="button"
        onPress={() => router.push({ pathname: '/screens/ProgressReportScreen', params: { section: item.section, selection: String(Date.now()) } })}
        accessibilityHint={`Opens the ${item.section} section of Progress Report`}
        accessibilityLabel={`${item.label}. ${item.count.status === 'ready'
          ? `${item.count.value} ${item.description}, all time. Each date counts once.`
          : item.count.status === 'loading' ? 'Loading total days.' : 'Total days unavailable.'}`}>
        <View style={[s.badge, { backgroundColor: item.background, borderColor: item.border }]}>
          <View style={s.emblem}>
            <Ionicons name="shield" size={22} color={item.shield} />
            <Ionicons name={item.icon} size={14} color={item.iconColor} style={s.emblemIcon} />
          </View>
          <Text style={s.value}>
            {item.count.status === 'ready' ? item.count.value?.toLocaleString() : item.count.status === 'loading' ? '…' : '—'}
            <Text style={s.unit}> {item.count.value === 1 ? 'day' : 'days'}</Text>
          </Text>
        </View>
      </TouchableOpacity>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { marginLeft: 'auto', maxWidth: '100%' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 },
  touchTarget: { minHeight: 44, minWidth: 44, maxWidth: '100%', justifyContent: 'center' },
  badge: { flexDirection: 'row', minHeight: 32, maxWidth: '100%', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 3,
    borderRadius: 8, borderWidth: 1 },
  emblem: { width: 22, height: 24, alignItems: 'center', justifyContent: 'center' },
  emblemIcon: { position: 'absolute', left: 4, top: 4 },
  value: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 14, fontWeight: '800', flexShrink: 1, fontVariant: ['tabular-nums'] },
  unit: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
});
