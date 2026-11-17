import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { calculateMacroTargets, getFitnessProfile } from '@/services/fitnessProfileService';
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
  const [target, setTarget] = useState<{ calories: number; proteinG: number } | null>(null);
  const [workoutNames, setWorkoutNames] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let alive = true; let lastDate = '';
    const load = () => {
      const today = trackerDateKey(new Date()); lastDate = today;
      setNutrition('Loading meals…'); setWorkout('Loading workouts…'); setActiveId(null); setTarget(null); setWorkoutNames([]);
      void getFitnessProfile().then(async profile => {
        await assertAccount(owner);
        if (alive) setTarget(profile ? calculateMacroTargets(profile) : null);
      }).catch(() => {});
      void getMealPlanForDate(today).then(async meals => {
        const consumed = meals.filter(isMealConsumed);
        const loadCard = createMealCardLoader();
        const cards = await Promise.all(consumed.map(loadCard));
        await assertAccount(owner);
        if (alive) setNutrition(`${Math.round(cards.reduce((sum, meal) => sum + meal.calories, 0))} kcal · ${Math.round(cards.reduce((sum, meal) => sum + meal.proteinG, 0))} g protein · ${consumed.length} meals logged`);
      }).catch(() => { if (alive) setNutrition('Meals unavailable. Open Cal Tracker to retry.'); });
      void Promise.all([getWorkoutPlans(owner), getScheduledWorkoutVideos(owner), getWorkoutHistory(owner), getActiveWorkout(owner)]).then(async ([plans, videos, history, active]) => {
        await assertAccount(owner);
        const day = new Date().getDay();
        const scheduled = plans.filter(plan => plan.weekdays.includes(day)).length + videos.filter(video => video.weekdays.includes(day)).length;
        const completed = history.filter(session => session.status === 'completed' && localDay(session.finishedAt ?? session.startedAt) === today).length;
        if (alive) {
          setWorkout(`${scheduled} scheduled today · ${completed} workouts completed${active ? ' · Workout in progress' : ''}`);
          setWorkoutNames([...plans.filter(plan => plan.weekdays.includes(day)).map(plan => plan.name), ...videos.filter(video => video.weekdays.includes(day)).map(video => video.title)]);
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
    <Text style={s.label}>Calories & protein</Text>
    <Text style={s.text}>{nutrition}</Text>
    {target && <Text style={s.muted}>Daily goal · {Math.round(target.calories)} kcal · {Math.round(target.proteinG)} g protein</Text>}
    <Text style={s.label}>Today’s workout plan</Text>
    <Text style={s.text}>{workout}</Text>
    {workoutNames.map((name, index) => <Text key={index} style={s.muted}>{name}</Text>)}
    <View style={s.actions}>
      <WorkoutButton title="Meals & protein" onPress={() => router.push('/screens/MealPlanScreen')} />
      <WorkoutButton title={activeId ? 'Resume workout' : 'Today’s workouts'} onPress={() => activeId
        ? router.push({ pathname: '/screens/WorkoutSessionScreen', params: { id: activeId } })
        : router.push({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(new Date().getDay()), selection: String(Date.now()) } })} />
    </View>
  </View>;
}
