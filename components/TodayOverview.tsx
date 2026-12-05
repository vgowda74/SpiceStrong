import { NUTRIENT_STYLE, calorieRingColor } from '@/src/theme/nutrition';
import { CardButton } from '@/components/CardButton';
import { Typography } from '@/src/theme/typography';
import { cardDepth } from '@/src/theme/cardDepth';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter, FlatList, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { calculateMacroTargets, getFitnessProfile, type MacroTargets } from '@/services/fitnessProfileService';
import { healthCaloriesEnabled, healthProvider, readHealthCalories, type HealthCalories } from '@/services/healthCaloriesService';
import { ACTIVITY_ALLOWANCE_CHANGED, getDailyActivityAllowance, type DailyActivityAllowance } from '@/services/activityCalorieAllowanceService';
import { disconnectDailySteps, dailyStepsEnabled, readDailySteps } from '@/services/dailyStepsService';
import { disconnectDailySleep, dailySleepEnabled, readDailySleep, type DailySleep } from '@/services/dailySleepService';
import { describeWorkoutVideoReference } from '@/services/workoutVideoPreview';
import { WorkoutPlanCover } from './workouts/WorkoutPlanCover';
import { getMealPlanForDate, isMealConsumed, trackerDateKey } from '@/services/mealPlanService';
import { createMealCardLoader } from '@/services/trackerMealCards';
import { getWorkoutHistory, getWorkoutPlans } from '@/services/workoutPlannerService';
import { getScheduledWorkoutVideos } from '@/services/workoutCalendarService';
import { assertAccount } from '@/services/accountData';
import { localDay } from '@/src/workouts/domain';
import { isWorkoutScheduledOn } from '@/src/workouts/calendar';
import { workoutStyles } from './workouts/WorkoutUi';
import { TrackingDayCounters } from './TrackingDayCounters';

type DashboardWorkout = {
  id: string;
  name: string;
  running?: boolean;
  video?: boolean;
  thumbnail?: string | null;
  programId?: string;
};

export function TodayOverview() {
  const owner = useAuth().session?.user.id;
  return owner ? <TodayOverviewContent key={owner} owner={owner} /> : null;
}

function TodayOverviewContent({ owner }: { owner: string }) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const s = useThemedStyles(workoutStyles); const router = useRouter(); const color = useAppThemeColor(); const { theme } = useAppTheme();
  const light = theme === 'performance';
  const { width: windowWidth } = useWindowDimensions();
  const compactHeader = windowWidth < 370;
  const [dateStripWidth, setDateStripWidth] = useState(() => Math.max(1, Math.min(windowWidth, 720) - 40));
  const visibleDateCount = Math.min(7, Math.max(1, Math.floor(dateStripWidth / 44)));
  const dateCellWidth = dateStripWidth / visibleDateCount;
  const panelDepth = cardDepth(theme, selectedCardStyle);
  const [selectedDay, setSelectedDay] = useState(() => trackerDateKey(new Date()));
  const selectedDate = new Date(`${selectedDay}T12:00:00`);
  const todayKey = trackerDateKey(new Date());
  const dateRange = useMemo(() => {
    const start = new Date(`${todayKey}T12:00:00`);
    const dayOfMonth = start.getDate();
    start.setDate(1); start.setMonth(start.getMonth() - 6);
    start.setDate(Math.min(dayOfMonth, new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()));
    const end = new Date(`${todayKey}T12:00:00`); end.setDate(end.getDate() + 6);
    const dates: Date[] = [];
    for (const date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) dates.push(new Date(date));
    return dates;
  }, [todayKey]);
  const todayIndex = dateRange.findIndex(date => trackerDateKey(date) === todayKey);
  const [nutritionValue, setNutrition] = useState<string>('Loading meals…');
  const [workoutValue, setWorkout] = useState<string>('Loading workouts…');
  const [target, setTarget] = useState<MacroTargets | null>(null);
  const [totalsValue, setTotals] = useState<Pick<MacroTargets, 'calories' | 'proteinG' | 'carbsG' | 'fatG'> | null>(null);
  const [workoutNamesValue, setWorkoutNames] = useState<DashboardWorkout[]>([]);
  const [burnedCaloriesValue, setBurnedCalories] = useState('Loading…');
  const [hasBurnedCaloriesValue, setHasBurnedCalories] = useState(false);
  const [stepsValue, setSteps] = useState('Loading…');
  const [hasStepsValue, setHasSteps] = useState(false);
  const [sleepValue, setSleep] = useState('Connect sleep');
  const [healthConnections, setHealthConnections] = useState({ calories: false, steps: false, sleep: false });
  const [allowanceValue, setAllowance] = useState<DailyActivityAllowance | null>(null);
  const allowanceGeneration = useRef(0);
  const displayedDay = useRef<string | null>(null);
  const allHealthConnectionsEnabled = healthConnections.calories && healthConnections.steps && healthConnections.sleep;
  const openHealthApp = () => {
    if (Platform.OS === 'ios') {
      void Linking.openURL('x-apple-health://').catch(() => router.push('/screens/HealthConnectionScreen'));
    } else {
      void import('react-native-health-connect').then(hc => hc.openHealthConnectSettings())
        .catch(() => router.push('/screens/HealthConnectionScreen'));
    }
  };
  const openHealthPanel = () => {
    if (allHealthConnectionsEnabled) openHealthApp();
    else router.push('/screens/HealthConnectionScreen');
  };
  useFocusEffect(useCallback(() => {
    let alive = true; let lastDate = '';
    let loadGeneration = 0, healthGeneration = 0;
    let latestHealth: Promise<HealthCalories> | null = null;
    const refreshAllowance = (health: Promise<HealthCalories>) => {
      const generation = ++allowanceGeneration.current;
      setAllowance(null);
      void health.then(result => alive && generation === allowanceGeneration.current ? getDailyActivityAllowance(selectedDay, owner, result) : null).then(async result => {
        if (!result) return;
        await assertAccount(owner);
        if (alive && generation === allowanceGeneration.current && displayedDay.current === selectedDay && result.day === selectedDay) setAllowance(result);
      }).catch(() => {
        if (alive && generation === allowanceGeneration.current) setAllowance(null);
      });
    };
    const refreshHealth = () => {
      const generation = ++healthGeneration;
      latestHealth = readHealthCalories(selectedDay);
      void latestHealth.then(async result => {
        await assertAccount(owner);
        if (alive && generation === healthGeneration) { setBurnedCalories(caloriesBurnedSummary(result)); setHasBurnedCalories(result.status === 'ready'); }
      }).catch(() => {
        if (alive && generation === healthGeneration) { setBurnedCalories('Unavailable'); setHasBurnedCalories(false); }
      });
      refreshAllowance(latestHealth);
      void readDailySteps(selectedDay).then(async result => {
        await assertAccount(owner);
        if (alive && generation === healthGeneration && displayedDay.current === selectedDay) {
          setSteps(result.status === 'ready' ? result.count.toLocaleString() : result.status === 'disconnected' ? 'Connect' : result.status === 'no_data' ? 'No data' : result.status === 'unavailable' ? 'Unavailable' : 'Try again');
          setHasSteps(result.status === 'ready');
        }
      }).catch(() => {
        if (alive && generation === healthGeneration) { setSteps('Try again'); setHasSteps(false); }
      });
      void readDailySleep(selectedDay).then(async result => {
        await assertAccount(owner);
        if (alive && generation === healthGeneration && displayedDay.current === selectedDay) setSleep(sleepSummary(result));
      }).catch(() => {
        if (alive && generation === healthGeneration) setSleep('Try again');
      });
    };
    const load = () => {
      const today = selectedDay; lastDate = trackerDateKey(new Date());
      const generation = ++loadGeneration;
      const current = () => alive && generation === loadGeneration && displayedDay.current === today;
      // Keep the current day's cards visible while refreshing after navigation.
      // A different date must start empty, so yesterday's values never look current.
      if (displayedDay.current !== today) {
        displayedDay.current = today;
        setNutrition('Loading meals…'); setWorkout('Loading workouts…'); setTarget(null); setWorkoutNames([]); setTotals(null);
        setBurnedCalories('Loading…'); setHasBurnedCalories(false); setSteps('Loading…'); setHasSteps(false); setSleep('Loading…');
        setAllowance(null);
      }
      void Promise.all([healthCaloriesEnabled(), dailyStepsEnabled(), dailySleepEnabled()]).then(async ([calories, stepsEnabled, sleepEnabled]) => {
        await assertAccount(owner);
        if (current()) setHealthConnections({ calories, steps: stepsEnabled, sleep: sleepEnabled });
      }).catch(() => {
        if (current()) setHealthConnections({ calories: false, steps: false, sleep: false });
      });
      refreshHealth();
      void getFitnessProfile().then(async profile => {
        await assertAccount(owner);
        if (current()) setTarget(profile ? calculateMacroTargets(profile) : null);
      }).catch(() => {});
      void getMealPlanForDate(today, { includePhotos: false }).then(async meals => {
        const consumed = meals.filter(isMealConsumed);
        const loadCard = createMealCardLoader({ includeImages: false, snapshotMacrosOnly: true });
        const cards = await Promise.all(consumed.map(loadCard));
        await assertAccount(owner);
        if (current()) {
          setTotals(cards.reduce((sum, meal) => ({ calories: sum.calories + meal.calories, proteinG: sum.proteinG + meal.proteinG, carbsG: sum.carbsG + meal.carbsG, fatG: sum.fatG + meal.fatG }), { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }));
          setNutrition(`${consumed.length} meals logged`);
        }
      }).catch(() => { if (current()) { setTotals(null); setNutrition('Meals unavailable. Open Cal Tracker to retry.'); } });
      void Promise.all([getWorkoutPlans(owner), getScheduledWorkoutVideos(owner), getWorkoutHistory(owner)]).then(async ([plans, videos, history]) => {
        await assertAccount(owner);
        const completedThatDay = history.filter(session => session.status === 'completed'
          && localDay(session.finishedAt ?? session.startedAt) === today);
        if (today < trackerDateKey(new Date())) {
          if (current()) {
            setWorkout(completedThatDay.length === 0 ? 'No workouts completed' : `${completedThatDay.length} workout${completedThatDay.length === 1 ? '' : 's'} completed`);
            setWorkoutNames(completedThatDay.map(session => ({
              id: session.id,
              name: session.plan.name,
              running: session.plan.workoutType === 'running',
              programId: session.plan.programSource?.programId,
            })));
          }
          return;
        }
        const day = new Date(`${today}T12:00:00`).getDay();
        const dayPlans = plans.filter(plan => isWorkoutScheduledOn(plan, today));
        const scheduled = dayPlans.length + videos.filter(video => video.weekdays.includes(day)).length;
        const scheduledPlanIds = new Set(dayPlans.map(plan => plan.id));
        const completed = new Set(history.filter(session => session.status === 'completed'
          && localDay(session.finishedAt ?? session.startedAt) === today && scheduledPlanIds.has(session.plan.id))
          .map(session => session.plan.id)).size;
        if (current()) {
          setWorkout(`${completed} out of ${scheduled} planned workouts completed`);
          setWorkoutNames([
            ...dayPlans.map(plan => ({
              id: plan.id, name: plan.name, running: plan.workoutType === 'running',
              programId: plan.programSource?.programId,
            })),
            ...videos.filter(video => video.weekdays.includes(day)).map(video => ({
              id: video.id, name: video.title, video: true, thumbnail: describeWorkoutVideoReference(video.url)?.thumbnailUrl,
            })),
          ]);
        }
      }).catch(() => { if (current()) { setWorkoutNames([]); setWorkout('Workouts unavailable. Open Workout Planner to retry.'); } });
    };
    load();
    const appStateListener = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      const today = trackerDateKey(new Date());
      if (today !== lastDate && selectedDay === lastDate) setSelectedDay(today);
      else load();
    });
    const allowanceListener = DeviceEventEmitter.addListener(ACTIVITY_ALLOWANCE_CHANGED, (changedOwner: string) => {
      if (!alive || changedOwner !== owner) return;
      if (latestHealth) refreshAllowance(latestHealth);
      else refreshHealth();
    });
    const timer = setInterval(() => {
      const current = trackerDateKey(new Date());
      if (current !== lastDate) { if (selectedDay === lastDate) setSelectedDay(current); else load(); }
      else if (selectedDay === current) refreshHealth();
    }, 60000);
    return () => { alive = false; loadGeneration += 1; healthGeneration += 1; allowanceGeneration.current += 1; allowanceListener.remove(); appStateListener.remove(); clearInterval(timer); };
  }, [owner, selectedDay]));
  // Gate the first render of a newly selected date, before its focus effect runs.
  const showingSelectedDay = displayedDay.current === selectedDay;
  const nutrition = showingSelectedDay ? nutritionValue : 'Loading meals…';
  const workout = showingSelectedDay ? workoutValue : 'Loading workouts…';
  const totals = showingSelectedDay ? totalsValue : null;
  const workoutNames = showingSelectedDay ? workoutNamesValue : [];
  const burnedCalories = showingSelectedDay ? burnedCaloriesValue : 'Loading…';
  const hasBurnedCalories = showingSelectedDay && hasBurnedCaloriesValue;
  const steps = showingSelectedDay ? stepsValue : 'Loading…';
  const reconnectHealth = async (kind: 'steps' | 'sleep') => {
    try {
      await assertAccount(owner);
      if (kind === 'steps') await disconnectDailySteps();
      else await disconnectDailySleep();
      await assertAccount(owner);
      if (kind === 'steps') setSteps('Connect');
      else setSleep('Connect sleep');
      router.push('/screens/HealthConnectionScreen');
    } catch {
      if (kind === 'steps') setSteps('Try again');
      else setSleep('Try again');
    }
  };
  const stepsNeedsRefresh = steps === 'Try again' || steps === 'Unavailable';
  const hasSteps = showingSelectedDay && hasStepsValue;
  const sleep = showingSelectedDay ? sleepValue : 'Loading…';
  const sleepHasNoData = sleep.startsWith('No sleep data');
  const sleepNeedsRefresh = sleep === 'Sleep unavailable' || sleep.includes('requires an updated app build') || sleep === 'Health Connect is unavailable' || sleep === 'Try again';
  const activityExtra = showingSelectedDay && allowanceValue?.day === selectedDay && allowanceValue.enabled && allowanceValue.status === 'ready'
    && Number.isFinite(allowanceValue.extraCalories) ? Math.max(0, allowanceValue.extraCalories) : 0;
  const goals = showingSelectedDay && target ? { ...target, calories: target.calories + activityExtra } : null;
  const adjusted = !!goals && activityExtra > 0;
  const calorieGoalDescription = goals && target ? `Calorie goal ${Math.round(goals.calories)} kilocalories. Base target ${Math.round(target.calories)}${adjusted ? ` plus ${Math.round(activityExtra)} activity calories` : ''}. Protein, carbohydrate and fat goals are unchanged.` : 'Calorie goal is not available yet.';
  return <View style={{ gap: 8 }}>
    <View style={{ flexDirection: compactHeader ? 'column' : 'row', alignItems: compactHeader ? 'stretch' : 'center', justifyContent: 'space-between', gap: 4, marginTop: 6, marginBottom: -6 }}>
      <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
        style={[s.heading, { minWidth: 0, fontSize: 18 }]}>{selectedDay === todayKey ? 'Today' : selectedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
      <TrackingDayCounters owner={owner} />
    </View>
    <FlatList key={`dashboard-date-strip-${todayKey}-${dateCellWidth}`} horizontal showsHorizontalScrollIndicator={false} style={{ height: 58, flexGrow: 0, width: '100%' }}
      onLayout={event => { const next = event.nativeEvent.layout.width; if (next > 0 && next !== dateStripWidth) setDateStripWidth(next); }}
      snapToInterval={dateCellWidth} snapToAlignment="start" decelerationRate="fast" bounces={false}
      data={dateRange} extraData={selectedDay} keyExtractor={date => trackerDateKey(date)}
      initialScrollIndex={Math.max(0, todayIndex)} initialNumToRender={10} maxToRenderPerBatch={12} windowSize={5}
      getItemLayout={(_, index) => ({ length: dateCellWidth, offset: index * dateCellWidth, index })}
      contentContainerStyle={{ alignItems: 'center', paddingVertical: 2 }} accessibilityLabel="Daily dashboard dates, six months of history"
      renderItem={({ item: date }) => {
        const key = trackerDateKey(date); const selected = key === selectedDay;
        return <TouchableOpacity key={key} accessibilityRole="button" accessibilityState={{ selected }}
          accessibilityLabel={date.toLocaleDateString(undefined, { dateStyle: 'full' })} onPress={() => setSelectedDay(key)}
          style={{ width: dateCellWidth, alignItems: 'center', gap: 3, minHeight: 54, justifyContent: 'center' }}>
          <Text style={[s.muted, { fontFamily: Typography.fontFamily, fontSize: 10 }, selected && { fontWeight: '900', color: color(Colors.primary) }]}>{date.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
          <View style={[s.button, { width: 30, height: 30, minHeight: 30, paddingHorizontal: 0, paddingVertical: 0, borderRadius: 15 }, selected && s.selected]}>
            <Text style={[s.label, { fontFamily: Typography.fontFamily, fontSize: Typography.caption }]}>{date.getDate()}</Text>
          </View>
        </TouchableOpacity>;
      }} />
    <CardButton accessibilityRole="button" accessibilityLabel={`Open calorie and macro summary for ${selectedDay}. ${calorieGoalDescription}`} onPress={() => router.push('/screens/MealPlanScreen')}
      activeOpacity={0.86} style={[panelDepth, { backgroundColor: color(Colors.surface), padding: 8 }]}>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {([{ key: 'calories', label: 'Calories', color: calorieRingColor(light), icon: 'flame' }, { key: 'proteinG', label: 'Protein', ...NUTRIENT_STYLE.proteinG }, { key: 'carbsG', label: 'Carbs', ...NUTRIENT_STYLE.carbsG }, { key: 'fatG', label: 'Fat', ...NUTRIENT_STYLE.fatG }] as const).map(macro => {
          const value = totals?.[macro.key]; const goal = goals?.[macro.key];
          const progress = value !== undefined && goal && goal > 0 ? Math.min(1, Math.max(0, value / goal)) : 0;
          const difference = value !== undefined && goal !== undefined ? goal - value : null;
          return <View key={macro.key} style={{ flex: 1, alignItems: 'center', gap: 3 }}>
            <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={48} height={48} style={{ position: 'absolute' }}>
                <Circle cx={24} cy={24} r={20} fill="none" stroke={light ? '#F0F0F2' : '#352C25'} strokeWidth={4} />
                <Circle cx={24} cy={24} r={20} fill="none" stroke={macro.color} strokeWidth={4} strokeDasharray={`${2 * Math.PI * 20}`} strokeDashoffset={2 * Math.PI * 20 * (1 - progress)} strokeLinecap="round" rotation={-90} origin="24,24" />
              </Svg><Ionicons name={macro.icon} size={18} color={macro.color} />
            </View>
            <Text style={[s.label, { fontFamily: Typography.fontFamily, fontSize: Typography.label }]}>{difference !== null ? Math.round(Math.abs(difference)) : value !== undefined ? Math.round(value) : '—'}{value !== undefined && macro.key !== 'calories' ? 'g' : ''}</Text>
            <Text style={[s.muted, { fontFamily: Typography.fontFamily, fontSize: 10, textAlign: 'center', lineHeight: 13 }]}>{macro.label} {difference !== null ? difference < 0 ? 'over' : 'left' : 'logged'}</Text>
            {macro.key === 'calories' && adjusted && <Text style={{ fontFamily: Typography.fontFamily, color: '#E85D26', fontSize: 9, fontWeight: '700' }}>(Adjusted)</Text>}
          </View>;
        })}
      </View>
    </CardButton>
    {!totals && <Text style={s.muted}>{nutrition}</Text>}
    <CardButton accessibilityRole="button" accessibilityLabel="Open Workout Planner"
      onPress={() => router.push({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(selectedDate.getDay()), selection: String(Date.now()) } })}
      activeOpacity={0.86} style={[panelDepth, { backgroundColor: color(Colors.surface), padding: 8, gap: 6 }]}>
      <Text style={s.text}>{workout}</Text>
      {!!workoutNames.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {workoutNames.map(item => <View key={item.id} style={{ width: 112, gap: 4 }}>
          {item.video ? item.thumbnail
            ? <Image source={{ uri: item.thumbnail }} style={{ width: 80, height: 42, borderRadius: 6 }} contentFit="cover" />
            : <Ionicons name="play-circle-outline" size={44} color="#3488F5" />
            : <WorkoutPlanCover programId={item.programId} running={item.running} width={80} height={42} />}
          <Text style={[s.muted, { fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 14 }]} numberOfLines={2}>{item.name}</Text>
        </View>)}
      </ScrollView>}
    </CardButton>
    <CardButton accessibilityRole="button"
      accessibilityLabel={allHealthConnectionsEnabled
        ? `Open ${healthProvider} for calories burned, steps, and sleep`
        : 'Manage calories, steps, and sleep connections in Health settings'}
      onPress={openHealthPanel} activeOpacity={0.8}
      style={[panelDepth, { flexDirection: 'row', alignItems: 'stretch', backgroundColor: color(Colors.surface), paddingHorizontal: 4 }]}>
      <View
        style={{ flex: 1, minWidth: 0, minHeight: 70, justifyContent: 'center', alignItems: 'center', gap: 4, padding: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Ionicons name="flame-outline" size={17} color="#E85D26" />
          <Text style={[s.label, { fontSize: 10, textAlign: 'center', flexShrink: 1 }]} numberOfLines={1}>Cal burned</Text>
        </View>
        <Text style={[s.muted, { fontSize: Typography.label - 1, textAlign: 'center', fontWeight: hasBurnedCalories ? '900' : '700', color: hasBurnedCalories ? '#E85D26' : light ? '#46566B' : '#F8F1E8' }]} numberOfLines={2}>{burnedCalories}</Text>
      </View>
      <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: color(Colors.border), marginVertical: 10 }} />
      <View
        style={{ flex: 1, minWidth: 0, minHeight: 70, justifyContent: 'center', alignItems: 'center', gap: 4, padding: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Ionicons name="footsteps-outline" size={17} color="#3488F5" />
          <Text style={[s.label, { fontSize: 10, textAlign: 'center' }]}>Steps</Text>
        </View>
        {stepsNeedsRefresh ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Reconnect steps"
          onPress={event => { event.stopPropagation(); void reconnectHealth('steps'); }}
          style={{ minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
          <Ionicons name="refresh-outline" size={15} color={color(Colors.primary)} />
          <Text style={[s.label, { color: color(Colors.primary), fontSize: Typography.caption }]}>Reconnect</Text>
        </TouchableOpacity> : <Text style={[s.muted, { fontSize: Typography.label - 1, textAlign: 'center', fontWeight: hasSteps ? '900' : '700', color: hasSteps ? '#3488F5' : light ? '#46566B' : '#F8F1E8' }]} numberOfLines={2}>{steps}</Text>}
      </View>
      <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: color(Colors.border), marginVertical: 10 }} />
      <View
        style={{ flex: 1, minWidth: 0, minHeight: 70, justifyContent: 'center', alignItems: 'center', gap: 4, padding: 5 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Ionicons name="moon-outline" size={17} color="#8F3A1F" />
          <Text style={[s.label, { fontSize: 10, textAlign: 'center' }]}>Sleep</Text>
        </View>
        {sleepHasNoData ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="No sleep data available. Open Health settings"
          onPress={event => { event.stopPropagation(); openHealthPanel(); }}
          style={{ minHeight: 44, minWidth: 44, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={s.muted}>—</Text>
          <Ionicons name="information-circle-outline" size={18} color={color(Colors.textSecondary)} />
        </TouchableOpacity> : sleepNeedsRefresh ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Reconnect sleep"
          onPress={event => { event.stopPropagation(); void reconnectHealth('sleep'); }}
          style={{ minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
          <Ionicons name="refresh-outline" size={15} color={color(Colors.primary)} />
          <Text style={[s.label, { color: color(Colors.primary), fontSize: Typography.caption }]}>Reconnect</Text>
        </TouchableOpacity> : <Text style={[s.muted, { fontSize: Typography.label, textAlign: 'center', fontWeight: sleep === 'Good' || sleep === 'Average' || sleep === 'Bad' ? '800' : '700', color: sleep === 'Good' ? '#173B75' : sleep === 'Average' ? '#E2A400' : sleep === 'Bad' ? '#D62828' : light ? '#46566B' : '#F8F1E8' }]} numberOfLines={2}>{sleep}</Text>}
      </View>
    </CardButton>
  </View>;
}

function sleepSummary(result: DailySleep): string {
  if (result.status === 'disconnected') return 'Connect sleep';
  if (result.status === 'unavailable') return Platform.OS === 'ios' ? 'Sleep requires an updated app build' : 'Health Connect is unavailable';
  if (result.status === 'no_data') return `No sleep data · Check ${Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect'}`;
  if (result.status === 'error') return 'Sleep unavailable';
  if (result.status !== 'ready') return 'Sleep unavailable';
  const hours = Math.floor(result.minutes / 60);
  // Simple duration-only wellness label, not Apple’s sleep score or a sleep-quality assessment.
  return hours >= 7 ? 'Good' : hours >= 6 ? 'Average' : 'Bad';
}

function caloriesBurnedSummary(result: HealthCalories): string {
  if (result.status === 'ready') return `${Math.round(result.calories)}`;
  if (result.status === 'disconnected') return 'Connect';
  if (result.status === 'no_data') return 'No data yet';
  if (result.status === 'permission') return 'Allow access';
  if (result.status === 'unavailable') return 'Unavailable';
  return 'Try again';
}
