import React, { useCallback, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { getCalorieTrackingDays, getWorkoutTrackingDays, getMindBodyTrackingDays } from '@/services/trackingDayService';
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
  const [mindBody, setMindBody] = useState<Count>(loading);

  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    const refresh = () => {
      const request = ++generation;
      const now = new Date();
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
      const throughDay = trackerDateKey(end);
      const sinceDay = trackerDateKey(start);
      const save = (setter: typeof setCalories, result: PromiseSettledResult<number>) => {
        if (!active || request !== generation) return;
        setter(result.status === 'fulfilled'
          ? { value: result.value, status: 'ready' }
          : { value: null, status: 'error' });
      };
      void Promise.allSettled([
        getCalorieTrackingDays(owner, throughDay, sinceDay), getWorkoutTrackingDays(owner, throughDay, sinceDay),
        getMindBodyTrackingDays(owner, throughDay, sinceDay),
      ]).then(([calorieDays, workoutDays, mindBodyDays]) => {
        save(setCalories, calorieDays);
        save(setWorkouts, workoutDays);
        save(setMindBody, mindBodyDays);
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
        { key: 'workouts', section: 'training', count: workouts, label: 'Workouts', icon: 'barbell', description: 'completed physical workout sessions, excluding yoga and meditation',
          background: '#1D5FC2', border: '#4F87E3', shield: '#DDEEFF', iconColor: '#164A9C' },
        { key: 'mindBody', section: 'training', count: mindBody, label: 'Yoga and meditation', icon: 'flower', description: 'completed yoga or meditation sessions',
          background: '#7546A6', border: '#A47BCD', shield: '#F0E3FF', iconColor: '#673399' },
      ] as const).map(item => <TouchableOpacity key={item.key} style={s.touchTarget}
        activeOpacity={0.8} accessibilityRole="button"
        onPress={() => router.push({ pathname: '/screens/ProgressReportScreen', params: { section: item.section, selection: String(Date.now()) } })}
        accessibilityHint={`Opens the ${item.section} section of Progress Report`}
        accessibilityLabel={`${item.label}. ${item.count.status === 'ready'
          ? `${item.count.value} ${item.description} in the last 7 completed days, ending yesterday. ${item.key === 'calories' ? 'Each date counts once.' : 'Each completed session counts once.'}`
          : item.count.status === 'loading' ? 'Loading count for the last 7 days.' : 'Count unavailable.'}`}>
        <View style={[s.badge, { backgroundColor: item.background, borderColor: item.border,
          minWidth: item.count.value != null && item.count.value >= 100 ? 76 : 68 }]}>
          <View style={s.emblem}>
            <Ionicons name="shield" size={22} color={item.shield} />
            <Ionicons name={item.icon} size={14} color={item.iconColor} style={s.emblemIcon} />
          </View>
          <Text style={s.value} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.25}>
            {item.count.status === 'ready' ? item.count.value?.toLocaleString() : item.count.status === 'loading' ? '…' : '—'}
          </Text>
        </View>
      </TouchableOpacity>)}
    </View>
    <Text style={s.period}>Last 7 days</Text>
  </View>;
}

const styles = StyleSheet.create({
  container: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, maxWidth: '100%', flexShrink: 1, marginRight: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 1, gap: 6 },
  touchTarget: { minHeight: 44, minWidth: 68, flexShrink: 1, maxWidth: '100%', justifyContent: 'center' },
  badge: { flexDirection: 'row', minHeight: 38, maxWidth: '100%', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5,
    borderRadius: 6, borderWidth: 1 },
  emblem: { width: 22, height: 24, alignItems: 'center', justifyContent: 'center' },
  emblemIcon: { position: 'absolute', left: 4, top: 4 },
  value: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 14, fontWeight: '800', minWidth: 20, flexGrow: 1, flexShrink: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  unit: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  period: { fontFamily: Typography.fontFamily, color: '#999999', fontSize: 10, lineHeight: 14, textAlign: 'left', maxWidth: 58, flexShrink: 0 },
});
