import React, { useCallback, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { calculateMacroTargets, getFitnessProfile, type MacroTargets } from '@/services/fitnessProfileService';
import { connectDailySteps, readDailySteps } from '@/services/dailyStepsService';
import { describeWorkoutVideoReference } from '@/services/workoutVideoPreview';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from './workouts/WorkoutMuscleImage';
import { getMealPlanForDate, isMealConsumed, trackerDateKey } from '@/services/mealPlanService';
import { createMealCardLoader } from '@/services/trackerMealCards';
import { getActiveWorkout, getWorkoutHistory, getWorkoutPlans } from '@/services/workoutPlannerService';
import { getScheduledWorkoutVideos } from '@/services/workoutCalendarService';
import { assertAccount } from '@/services/accountData';
import { localDay } from '@/src/workouts/domain';
import { WorkoutButton, workoutStyles } from './workouts/WorkoutUi';

export function TodayOverview() {
  const owner = useAuth().session?.user.id;
  return owner ? <TodayOverviewContent key={owner} owner={owner} /> : null;
}

function TodayOverviewContent({ owner }: { owner: string }) {
  const s = useThemedStyles(workoutStyles); const router = useRouter();
  const [nutrition, setNutrition] = useState<string>('Loading meals…');
  const [workout, setWorkout] = useState<string>('Loading workouts…');
  const [target, setTarget] = useState<MacroTargets | null>(null);
  const [totals, setTotals] = useState<Pick<MacroTargets, 'calories' | 'proteinG' | 'carbsG' | 'fatG'> | null>(null);
  const [workoutNames, setWorkoutNames] = useState<{ id: string; name: string; exercises: WorkoutExercise[]; thumbnail?: string }[]>([]);
  const [steps, setSteps] = useState('Loading steps…'); const [connecting, setConnecting] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let alive = true; let lastDate = '';
    const load = () => {
      const today = trackerDateKey(new Date()); lastDate = today;
      setNutrition('Loading meals…'); setWorkout('Loading workouts…'); setActiveId(null); setTarget(null); setWorkoutNames([]); setTotals(null);
      void readDailySteps().then(result => {
        if (alive) setSteps(result.status === 'ready' ? `${result.count.toLocaleString()} steps today` : result.status === 'disconnected' ? 'Connect steps' : result.status === 'unavailable' ? 'Steps require an updated app build or health support' : 'Steps unavailable · Connect or refresh');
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
        const day = new Date().getDay();
        const scheduled = plans.filter(plan => plan.weekdays.includes(day)).length + videos.filter(video => video.weekdays.includes(day)).length;
        const completed = history.filter(session => session.status === 'completed' && localDay(session.finishedAt ?? session.startedAt) === today).length;
        if (alive) {
          setWorkout(`${scheduled} scheduled today · ${completed} workouts completed${active ? ' · Workout in progress' : ''}`);
          setWorkoutNames([...plans.filter(plan => plan.weekdays.includes(day)).map(plan => ({ id: plan.id, name: plan.name, exercises: plan.exercises.filter(exercise => exercise.stage === 'strength') })), ...videos.filter(video => video.weekdays.includes(day)).map(video => ({ id: video.id, name: video.title, exercises: [], thumbnail: describeWorkoutVideoReference(video.url)?.thumbnailUrl }))]);
          setActiveId(active?.id ?? null);
        }
      }).catch(() => { if (alive) setWorkout('Workouts unavailable. Open My Workouts to retry.'); });
    };
    load();
    const timer = setInterval(() => { if (trackerDateKey(new Date()) !== lastDate) load(); }, 60000);
    return () => { alive = false; clearInterval(timer); };
  }, [owner]));
  return <View style={s.card}>
    <Text accessibilityRole="header" style={s.heading}>Today</Text>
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
            <Text style={[s.label, { fontSize: 14 }]}>{difference !== null ? Math.round(Math.abs(difference)) : value !== undefined ? Math.round(value) : '—'}{value !== undefined && macro.key !== 'calories' ? 'g' : ''}</Text>
            <Text style={[s.muted, { fontSize: 10, textAlign: 'center', lineHeight: 13 }]}>{macro.label} {difference !== null ? difference < 0 ? 'over' : 'left' : 'logged'}</Text>
          </View>;
        })}
      </View>
    </TouchableOpacity>
    {!totals && <Text style={s.muted}>{nutrition}</Text>}
    <Text style={s.label}>Today’s workout plan</Text>
    <Text style={s.text}>{workout}</Text>
    {!!workoutNames.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {workoutNames.map(item => <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityLabel={`Open workout plan: ${item.name}`}
        onPress={() => router.push({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(new Date().getDay()), selection: String(Date.now()) } })}
        style={{ width: 112, gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {item.exercises.length ? item.exercises.slice(0, 2).map(exercise => <WorkoutMuscleImage key={exercise.id} exercise={exercise} muscle={exercise.muscle} size={48} decorative />)
            : item.thumbnail ? <Image source={{ uri: item.thumbnail }} style={{ width: 80, height: 48, borderRadius: 10 }} contentFit="cover" /> : <Ionicons name="play-circle-outline" size={44} color="#3488F5" />}
        </View><Text style={[s.muted, { fontSize: 11, lineHeight: 14 }]} numberOfLines={2}>{item.name}</Text>
      </TouchableOpacity>)}
    </ScrollView>}
    <TouchableOpacity accessibilityRole="button" disabled={connecting} accessibilityLabel="Connect or refresh today's steps"
      onPress={() => {
        setConnecting(true);
        void connectDailySteps().then(() => readDailySteps()).then(result => setSteps(result.status === 'ready' ? `${result.count.toLocaleString()} steps today` : 'No accessible step data today'))
          .catch(error => setSteps(error instanceof Error ? error.message : 'Steps unavailable')).finally(() => setConnecting(false));
      }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
      <Ionicons name="footsteps-outline" size={18} color="#3488F5" /><Text style={s.muted}>{connecting ? 'Connecting steps…' : steps}</Text>
    </TouchableOpacity>
    <View style={s.actions}>
      <WorkoutButton title="Meals & protein" onPress={() => router.push('/screens/MealPlanScreen')} />
      <WorkoutButton title={activeId ? 'Resume workout' : 'Today’s workouts'} onPress={() => activeId
        ? router.push({ pathname: '/screens/WorkoutSessionScreen', params: { id: activeId } })
        : router.push({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(new Date().getDay()), selection: String(Date.now()) } })} />
    </View>
  </View>;
}
