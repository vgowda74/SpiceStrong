import { Typography } from '@/src/theme/typography';
import React, { useCallback, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { calculateMacroTargets, getFitnessProfile, type MacroTargets } from '@/services/fitnessProfileService';
import { connectDailySteps, readDailySteps } from '@/services/dailyStepsService';
import { connectDailySleep, readDailySleep, type DailySleep } from '@/services/dailySleepService';
import { describeWorkoutVideoReference } from '@/services/workoutVideoPreview';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from './workouts/WorkoutMuscleImage';
import { getMealPlanForDate, isMealConsumed, trackerDateKey } from '@/services/mealPlanService';
import { createMealCardLoader } from '@/services/trackerMealCards';
import { getActiveWorkout, getWorkoutHistory, getWorkoutPlans } from '@/services/workoutPlannerService';
import { getScheduledWorkoutVideos } from '@/services/workoutCalendarService';
import { assertAccount } from '@/services/accountData';
import { localDay } from '@/src/workouts/domain';
import { workoutStyles } from './workouts/WorkoutUi';

export function TodayOverview() {
  const owner = useAuth().session?.user.id;
  return owner ? <TodayOverviewContent key={owner} owner={owner} /> : null;
}

function TodayOverviewContent({ owner }: { owner: string }) {
  const s = useThemedStyles(workoutStyles); const router = useRouter(); const color = useAppThemeColor();
  const [selectedDay, setSelectedDay] = useState(() => trackerDateKey(new Date()));
  const selectedDate = new Date(`${selectedDay}T12:00:00`);
  const weekStart = new Date(); weekStart.setHours(12, 0, 0, 0);
  const week = Array.from({ length: 7 }, (_, index) => { const date = new Date(weekStart); date.setDate(date.getDate() + index); return date; });
  const [nutrition, setNutrition] = useState<string>('Loading meals…');
  const [workout, setWorkout] = useState<string>('Loading workouts…');
  const [target, setTarget] = useState<MacroTargets | null>(null);
  const [totals, setTotals] = useState<Pick<MacroTargets, 'calories' | 'proteinG' | 'carbsG' | 'fatG'> | null>(null);
  const [workoutNames, setWorkoutNames] = useState<{ id: string; name: string; exercises: WorkoutExercise[]; thumbnail?: string }[]>([]);
  const [steps, setSteps] = useState('Loading steps…'); const [connecting, setConnecting] = useState(false);
  const [sleep, setSleep] = useState('Connect sleep'); const [connectingSleep, setConnectingSleep] = useState(false);
  useFocusEffect(useCallback(() => {
    let alive = true; let lastDate = '';
    const load = () => {
      const today = selectedDay; lastDate = trackerDateKey(new Date());
      setNutrition('Loading meals…'); setWorkout('Loading workouts…'); setTarget(null); setWorkoutNames([]); setTotals(null);
      void readDailySteps(today).then(result => {
        if (alive) setSteps(result.status === 'ready' ? `${result.count.toLocaleString()} steps` : result.status === 'disconnected' ? 'Connect steps' : result.status === 'unavailable' ? 'Steps require an updated app build or health support' : 'Steps unavailable · Connect or refresh');
      });
      void readDailySleep(today).then(result => {
        if (alive) setSleep(sleepSummary(result));
      });
      void getFitnessProfile().then(async profile => {
        await assertAccount(owner);
        if (alive) setTarget(profile ? calculateMacroTargets(profile) : null);
      }).catch(() => {});
      void getMealPlanForDate(today).then(async meals => {
        const consumed = meals.filter(isMealConsumed);
        const loadCard = createMealCardLoader();
        const cards = await Promise.all(consumed.map(loadCard));
        await assertAccount(owner);
        if (alive) {
          setTotals(cards.reduce((sum, meal) => ({ calories: sum.calories + meal.calories, proteinG: sum.proteinG + meal.proteinG, carbsG: sum.carbsG + meal.carbsG, fatG: sum.fatG + meal.fatG }), { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }));
          setNutrition(`${consumed.length} meals logged`);
        }
      }).catch(() => { if (alive) setNutrition('Meals unavailable. Open Cal Tracker to retry.'); });
      void Promise.all([getWorkoutPlans(owner), getScheduledWorkoutVideos(owner), getWorkoutHistory(owner), getActiveWorkout(owner)]).then(async ([plans, videos, history, active]) => {
        await assertAccount(owner);
        const day = new Date(`${today}T12:00:00`).getDay();
        const scheduled = plans.filter(plan => plan.weekdays.includes(day)).length + videos.filter(video => video.weekdays.includes(day)).length;
        const scheduledPlanIds = new Set(plans.filter(plan => plan.weekdays.includes(day)).map(plan => plan.id));
        const completed = new Set(history.filter(session => session.status === 'completed'
          && localDay(session.finishedAt ?? session.startedAt) === today && scheduledPlanIds.has(session.plan.id))
          .map(session => session.plan.id)).size;
        if (alive) {
          setWorkout(`${completed} out of ${scheduled} planned workouts completed`);
          setWorkoutNames([...plans.filter(plan => plan.weekdays.includes(day)).map(plan => ({ id: plan.id, name: plan.name, exercises: plan.exercises.filter(exercise => exercise.stage === 'strength') })), ...videos.filter(video => video.weekdays.includes(day)).map(video => ({ id: video.id, name: video.title, exercises: [], thumbnail: describeWorkoutVideoReference(video.url)?.thumbnailUrl }))]);
        }
      }).catch(() => { if (alive) setWorkout('Workouts unavailable. Open My Workouts to retry.'); });
    };
    load();
    const timer = setInterval(() => {
      const current = trackerDateKey(new Date());
      if (current !== lastDate) { if (selectedDay === lastDate) setSelectedDay(current); else load(); }
    }, 60000);
    return () => { alive = false; clearInterval(timer); };
  }, [owner, selectedDay]));
  return <View style={s.card}>
    <Text accessibilityRole="header" style={s.heading}>{selectedDay === trackerDateKey(new Date()) ? 'Today' : selectedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {week.map(date => {
        const key = trackerDateKey(date); const selected = key === selectedDay;
        return <TouchableOpacity key={key} accessibilityRole="button" accessibilityState={{ selected }}
          accessibilityLabel={date.toLocaleDateString(undefined, { dateStyle: 'full' })} onPress={() => setSelectedDay(key)}
          style={{ flex: 1, alignItems: 'center', gap: 3, minHeight: 54, justifyContent: 'center' }}>
          <Text style={[s.muted, { fontFamily: Typography.fontFamily, fontSize: 10 }]}>{date.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
          <View style={[s.button, { width: 30, height: 30, minHeight: 30, paddingHorizontal: 0, paddingVertical: 0, borderRadius: 15 }, selected && s.selected]}>
            <Text style={[s.label, { fontFamily: Typography.fontFamily, fontSize: Typography.caption }]}>{date.getDate()}</Text>
          </View>
        </TouchableOpacity>;
      })}
    </View>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open today's calorie and macro summary" onPress={() => router.push('/screens/MealPlanScreen')}>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {([{ key: 'calories', label: 'Calories', color: '#E85D26', icon: 'flame' }, { key: 'proteinG', label: 'Protein', color: '#EC4899', icon: 'flash' }, { key: 'carbsG', label: 'Carbs', color: '#F59E0B', icon: 'leaf' }, { key: 'fatG', label: 'Fat', color: '#3488F5', icon: 'water' }] as const).map(macro => {
          const value = totals?.[macro.key]; const goal = target?.[macro.key];
          const progress = value !== undefined && goal && goal > 0 ? Math.min(1, Math.max(0, value / goal)) : 0;
          const difference = value !== undefined && goal !== undefined ? goal - value : null;
          return <View key={macro.key} style={{ flex: 1, alignItems: 'center', gap: 3 }}>
            <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={48} height={48} style={{ position: 'absolute' }}>
                <Circle cx={24} cy={24} r={20} fill="none" stroke={macro.color} strokeOpacity={0.15} strokeWidth={4} />
                <Circle cx={24} cy={24} r={20} fill="none" stroke={macro.color} strokeWidth={4} strokeDasharray={`${2 * Math.PI * 20}`} strokeDashoffset={2 * Math.PI * 20 * (1 - progress)} strokeLinecap="round" rotation={-90} origin="24,24" />
              </Svg><Ionicons name={macro.icon} size={18} color={macro.color} />
            </View>
            <Text style={[s.label, { fontFamily: Typography.fontFamily, fontSize: Typography.label }]}>{difference !== null ? Math.round(Math.abs(difference)) : value !== undefined ? Math.round(value) : '—'}{value !== undefined && macro.key !== 'calories' ? 'g' : ''}</Text>
            <Text style={[s.muted, { fontFamily: Typography.fontFamily, fontSize: 10, textAlign: 'center', lineHeight: 13 }]}>{macro.label} {difference !== null ? difference < 0 ? 'over' : 'left' : 'logged'}</Text>
          </View>;
        })}
      </View>
    </TouchableOpacity>
    {!totals && <Text style={s.muted}>{nutrition}</Text>}
    <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: color(Colors.border), marginVertical: 6 }} />
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open My Workouts"
      onPress={() => router.push({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(selectedDate.getDay()), selection: String(Date.now()) } })}
      style={{ minHeight: 44, justifyContent: 'center', gap: 4 }}>
      <Text accessibilityRole="header" style={s.heading}>Workout summary</Text>
      <Text style={s.text}>{workout}</Text>
    </TouchableOpacity>
    {!!workoutNames.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {workoutNames.map(item => <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityLabel={`Open workout plan: ${item.name}`}
        onPress={() => router.push({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(selectedDate.getDay()), selection: String(Date.now()) } })}
        style={{ width: 112, gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {item.exercises.length ? item.exercises.slice(0, 2).map(exercise => <WorkoutMuscleImage key={exercise.id} exercise={exercise} muscle={exercise.muscle} size={48} decorative />)
            : item.thumbnail ? <Image source={{ uri: item.thumbnail }} style={{ width: 80, height: 48, borderRadius: 10 }} contentFit="cover" /> : <Ionicons name="play-circle-outline" size={44} color="#3488F5" />}
        </View><Text style={[s.muted, { fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 14 }]} numberOfLines={2}>{item.name}</Text>
      </TouchableOpacity>)}
    </ScrollView>}
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <TouchableOpacity accessibilityRole="button" disabled={connecting} accessibilityLabel="Connect or refresh steps"
        onPress={() => {
          setConnecting(true);
          void connectDailySteps().then(() => readDailySteps(selectedDay)).then(result => setSteps(result.status === 'ready' ? `${result.count.toLocaleString()} steps` : 'No accessible step data'))
            .catch(error => setSteps(error instanceof Error ? error.message : 'Steps unavailable')).finally(() => setConnecting(false));
        }} style={{ flex: 1, borderWidth: 1, borderColor: color(Colors.border), backgroundColor: color(Colors.surface), borderRadius: 14, padding: 11, gap: 3, minHeight: 72 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Ionicons name="footsteps-outline" size={16} color="#3488F5" /><Text style={s.label}>Steps</Text></View>
        <Text style={s.muted} numberOfLines={2}>{connecting ? 'Connecting…' : steps}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" disabled={connectingSleep} accessibilityLabel="Connect or refresh sleep"
        onPress={() => {
          setConnectingSleep(true);
          void readDailySleep(selectedDay).then(current => current.status === 'disconnected'
            ? connectDailySleep().then(() => readDailySleep(selectedDay))
            : current).then(result => setSleep(sleepSummary(result)))
            .catch(error => setSleep(error instanceof Error ? error.message : 'Sleep unavailable')).finally(() => setConnectingSleep(false));
        }} style={{ flex: 1, borderWidth: 1, borderColor: color(Colors.border), backgroundColor: color(Colors.surface), borderRadius: 14, padding: 11, gap: 3, minHeight: 72 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Ionicons name="moon-outline" size={16} color="#8F3A1F" /><Text style={s.label}>Sleep</Text></View>
        <Text style={s.muted} numberOfLines={2}>{connectingSleep ? 'Connecting…' : sleep}</Text>
      </TouchableOpacity>
    </View>
  </View>;
}

function sleepSummary(result: DailySleep): string {
  if (result.status === 'disconnected') return 'Connect sleep';
  if (result.status === 'unavailable') return Platform.OS === 'ios' ? 'Sleep requires an updated app build' : 'Health Connect is unavailable';
  if (result.status === 'no_data') return `No sleep data · Check ${Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect'}`;
  if (result.status === 'error') return 'Sleep unavailable · Tap to retry';
  const hours = Math.floor(result.minutes / 60);
  const minutes = result.minutes % 60;
  // Simple duration-only wellness label, not Apple’s sleep score or a sleep-quality assessment.
  const rating = result.minutes >= 7 * 60 ? 'Good' : result.minutes >= 6 * 60 ? 'Average' : 'Bad';
  return `${rating} · ${hours}h ${minutes}m`;
}
