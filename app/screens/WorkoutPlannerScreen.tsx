import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { HomeButton } from '@/components/HomeButton';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Choice, WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WEEKDAYS, formatSet, newId, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutPlan, WorkoutSession } from '@/src/workouts/types';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import { WORKOUT_INTENSITIES } from '@/src/workouts/setup';
import { getActiveWorkout, getWorkoutHistory, getWorkoutPlans, removeWorkoutPlan, saveWorkoutPlan, startWorkout } from '@/services/workoutPlannerService';

export default function WorkoutPlannerScreen() {
  const { session } = useAuth();
  const owner = session?.user.id;
  return <WorkoutPlannerContent key={owner ?? 'signed-out'} owner={owner} />;
}

function WorkoutPlannerContent({ owner }: { owner: string | undefined }) {
  const router = useRouter();
  const insets = useSafeAreaInsets(); const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const [plans, setPlans] = useState<WorkoutPlan[]>([]); const [history, setHistory] = useState<WorkoutSession[]>([]);
  const [active, setActive] = useState<WorkoutSession | null>(null); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [tab, setTab] = useState<'plans' | 'history' | 'progress'>('plans'); const [day, setDay] = useState(new Date().getDay());
  const locked = useRef(false); const visible = useRef(false);
  const load = useCallback(async () => {
    if (!owner) return;
    const [nextPlans, nextHistory, nextActive] = await Promise.all([getWorkoutPlans(owner), getWorkoutHistory(owner), getActiveWorkout(owner)]);
    if (visible.current) { setPlans(nextPlans); setHistory(nextHistory); setActive(nextActive); setError(''); }
  }, [owner]);
  useFocusEffect(useCallback(() => {
    visible.current = true; setLoading(true);
    void load().catch(error => { if (visible.current) setError(error.message); }).finally(() => { if (visible.current) setLoading(false); });
    return () => { visible.current = false; };
  }, [load]));
  const perform = async (fn: () => Promise<unknown>) => {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { await fn(); } catch (error) { if (visible.current) setError(error instanceof Error ? error.message : 'Could not update your workouts.'); }
    finally { locked.current = false; if (visible.current) setBusy(false); }
  };
  const openSession = (id: string) => router.push({ pathname: '/screens/WorkoutSessionScreen', params: { id } } as Href);
  const begin = (plan: WorkoutPlan) => void perform(async () => {
    if (!owner) return;
    if (active) { openSession(active.id); return; }
    const started = await startWorkout(owner, plan); setActive(started); openSession(started.id);
  });
  const card = (plan: WorkoutPlan) => <View key={plan.id} style={s.card}><Text style={s.heading}>{plan.name}</Text>
    {(plan.location || plan.targetMinutes) && <Text style={s.muted}>{[plan.location === 'gym' ? 'Gym' : plan.location === 'home' ? 'Home' : '', plan.targetMinutes ? `${plan.targetMinutes} min target` : ''].filter(Boolean).join(' · ')}</Text>}
    {plan.intensity && <Text style={s.muted}>{WORKOUT_INTENSITIES.find(option => option.value === plan.intensity)?.label} targets{plan.availableEquipment?.length ? ` · ${plan.availableEquipment.join(', ')}` : ''}</Text>}
    {!!plan.cardioPreferences?.length && <Text style={s.muted}>{plan.cardioPreferences.length} cardio choice{plan.cardioPreferences.length === 1 ? '' : 's'}</Text>}
    {!!plan.healthRestrictions?.length && <Text style={s.muted}>{plan.healthRestrictions.length} movement restriction{plan.healthRestrictions.length === 1 ? '' : 's'} saved with this plan</Text>}
    {!!plan.targetMuscles?.length && <Text style={s.muted}>{MUSCLE_FOCUS_OPTIONS.filter(option => plan.targetMuscles?.includes(option.id)).map(option => option.label).join(' · ')}</Text>}
    <Text style={s.muted}>{plan.exercises.length} movements · {plan.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0)} planned sets</Text>
    <Text style={s.muted}>{plan.weekdays.length ? plan.weekdays.map(index => WEEKDAYS[index]).join(' · ') : 'On demand'}</Text>
    <View style={s.actions}><WorkoutButton title={active ? 'Resume current session' : 'Start workout'} primary disabled={busy} onPress={() => begin(plan)} />
      <WorkoutButton title="Edit" disabled={busy} onPress={() => router.push({ pathname: '/screens/WorkoutBuilderScreen', params: { id: plan.id } } as Href)} />
      <WorkoutButton title="Duplicate" disabled={busy} onPress={() => void perform(async () => {
        if (!owner) return;
        await saveWorkoutPlan(owner, { ...plan, id: newId(), name: `${plan.name.slice(0, 110)} (copy)` }); await load();
      })} />
      <WorkoutButton title="Delete" disabled={busy} onPress={() => Alert.alert('Delete this workout plan?', 'Your completed sessions and active session snapshot will be kept.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Delete plan', style: 'destructive', onPress: () => void perform(async () => { if (owner) { await removeWorkoutPlan(owner, plan.id); await load(); } }) },
      ])} />
    </View></View>;
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Back" onPress={() => router.back()} /><Text style={s.title}>My Workouts</Text><HomeButton /></View>
    <ScrollView contentContainerStyle={s.content}>
      <Choice value={tab} onChange={setTab} options={[{ value: 'plans', label: 'My workouts' }, { value: 'history', label: 'History' }, { value: 'progress', label: 'Progress' }]} />
      {!!error && <><Text accessibilityRole="alert" style={s.error}>{error}</Text><WorkoutButton title="Retry loading" disabled={busy} onPress={() => void perform(load)} /></>}
      {loading ? <ActivityIndicator color={color(Colors.primary)} /> : <>
        {active && <View style={s.card}><Text style={s.heading}>Continue where you left off</Text><Text style={s.text}>{active.plan.name}</Text><Text style={s.muted}>{active.results.length} sets logged</Text><WorkoutButton title="Resume workout" primary disabled={busy} onPress={() => openSession(active.id)} /></View>}
        {tab === 'plans' && <>
          <Text style={s.muted}>Build your own sessions with warm-ups, muscle groups, video references and individual set targets.</Text>
          <WorkoutButton title="Create workout" primary disabled={busy} onPress={() => router.push('/screens/CreateWorkoutScreen' as Href)} />
          <Text style={s.heading}>Your weekly schedule</Text><Choice value={day} onChange={setDay} options={WEEKDAYS.map((label, value) => ({ value, label }))} />
          {plans.filter(plan => plan.weekdays.includes(day)).length ? plans.filter(plan => plan.weekdays.includes(day)).map(card) : <Text style={s.muted}>No workout scheduled for {WEEKDAYS[day]}. Set repeat days when creating or editing a workout.</Text>}
          <Text style={s.heading}>All workouts</Text>{plans.length ? plans.map(card) : <View style={s.card}><Text style={s.text}>Your first workout starts here.</Text><Text style={s.muted}>Add your own exercises and YouTube, Instagram or other video references. Warm-up and cooldown sections are optional.</Text></View>}
        </>}
        {tab === 'history' && <><Text style={s.heading}>Completed sessions</Text>{history.length ? history.map(item => {
          const totals = sessionTotals(item);
          return <View key={item.id} style={s.card}><Text style={s.heading}>{item.plan.name}</Text><Text style={s.muted}>{new Date(item.startedAt).toLocaleString()}</Text><Text style={s.text}>{totals.sets} logged sets · {totals.exercises} exercises · {totals.reps} reps</Text><WorkoutButton title="View session" onPress={() => router.push({ pathname: '/screens/WorkoutHistoryScreen', params: { id: item.id } } as Href)} /></View>;
        }) : <Text style={s.muted}>Finish a session to see the sets you actually logged.</Text>}</>}
        {tab === 'progress' && <WorkoutProgress history={history} />}
      </>}
    </ScrollView>
  </View>;
}

function WorkoutProgress({ history }: { history: WorkoutSession[] }) {
  const s = useThemedStyles(workoutStyles);
  const cutoff = Date.now() - 7 * 86400000; const recent = history.filter(session => new Date(session.startedAt).getTime() >= cutoff);
  const comparisons = new Map<string, { name: string; equipment: string; entries: { sessionId: string; date: string; sets: string[] }[] }>();
  for (const session of history) for (const exercise of session.plan.exercises) {
    const results = session.results.filter(row => row.exerciseId === exercise.id);
    if (!results.length) continue;
    const key = `${exercise.libraryId ?? exercise.name.trim().toLowerCase()}:${exercise.equipment}`;
    const item = comparisons.get(key) ?? { name: exercise.name, equipment: exercise.equipment, entries: [] };
    const recorded = exercise.sets.flatMap((set, index) => {
      const result = results.find(row => row.setId === set.id);
      return result ? [`Set ${index + 1}: ${formatSet(result)}`] : [];
    });
    const sameSession = item.entries.find(entry => entry.sessionId === session.id);
    if (sameSession) sameSession.sets.push(...recorded);
    else if (item.entries.length < 2) item.entries.push({ sessionId: session.id, date: session.startedAt, sets: recorded });
    comparisons.set(key, item);
  }
  return <><Text style={s.heading}>Your recorded progress</Text>
    <View style={s.card}><Text style={s.text}>Last 7 days: {recent.length} sessions · {recent.reduce((total, session) => total + session.results.length, 0)} completed sets</Text>
      <Text style={s.muted}>{history.length} sessions in your history. Planned and skipped sets are not counted.</Text></View>
    {[...comparisons.entries()].map(([key, item]) => <View key={key} style={s.card}><Text style={s.heading}>{item.name}</Text><Text style={s.muted}>{item.equipment}</Text>
      {item.entries.map((entry, index) => <View key={entry.sessionId}><Text style={s.label}>{index === 0 ? 'Most recent' : 'Previous'} · {new Date(entry.date).toLocaleDateString()}</Text>{entry.sets.map((set, setIndex) => <Text key={setIndex} style={s.text}>{set}</Text>)}</View>)}
      <Text style={s.muted}>{item.entries.length === 1 ? 'Complete another session with this exercise to compare your records.' : 'Compare repetitions, load basis and units together when reviewing your next targets.'}</Text>
    </View>)}
    {!comparisons.size && <Text style={s.muted}>Your exercise comparisons will appear after you log completed sets.</Text>}
  </>;
}
