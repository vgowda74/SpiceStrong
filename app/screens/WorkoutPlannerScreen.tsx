import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { HomeButton } from '@/components/HomeButton';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Choice, WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutWeekdayPicker } from '@/components/workouts/WorkoutWeekdayPicker';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { WorkoutIconButton } from '@/components/workouts/WorkoutIconButton';
import { WORKOUT_CALENDAR_DAYS, type ScheduledWorkoutVideo } from '@/src/workouts/calendar';
import { getScheduledWorkoutVideos, removeScheduledWorkoutVideo, updateScheduledWorkoutVideoDays } from '@/services/workoutCalendarService';
import { WEEKDAYS, formatSet, newId, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutPlan, WorkoutSession } from '@/src/workouts/types';
import { finishWorkout, getActiveWorkout, getWorkoutHistory, getWorkoutPlans, removeWorkoutPlan, saveWorkoutPlan, startWorkout } from '@/services/workoutPlannerService';

const FULL_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const repeatDays = (days: number[]) => WORKOUT_CALENDAR_DAYS.filter(option => days.includes(option.value)).map(option => option.label).join(' · ');

export default function WorkoutPlannerScreen() {
  const { session } = useAuth();
  const owner = session?.user.id;
  return <WorkoutPlannerContent key={owner ?? 'signed-out'} owner={owner} />;
}

function WorkoutPlannerContent({ owner }: { owner: string | undefined }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ day?: string | string[]; selection?: string | string[] }>();
  const insets = useSafeAreaInsets(); const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const [plans, setPlans] = useState<WorkoutPlan[]>([]); const [history, setHistory] = useState<WorkoutSession[]>([]);
  const [active, setActive] = useState<WorkoutSession | null>(null); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [tab, setTab] = useState<'plans' | 'history' | 'progress'>('plans'); const [day, setDay] = useState(new Date().getDay());
  const [showAll, setShowAll] = useState(false);
  const [videos, setVideos] = useState<ScheduledWorkoutVideo[]>([]);
  const [editingVideo, setEditingVideo] = useState<string | null>(null);
  const [videoDays, setVideoDays] = useState<number[]>([]);
  const routeDay = typeof params.day === 'string' && /^[0-6]$/.test(params.day) ? Number(params.day) : undefined;
  const routeSelection = typeof params.selection === 'string' ? params.selection : undefined;
  useEffect(() => {
    if (routeDay !== undefined) setDay(routeDay);
    if (routeSelection) setTab('plans');
  }, [routeDay, routeSelection]);
  const request = useRef(0);
  const locked = useRef(false); const visible = useRef(false);
  const load = useCallback(async () => {
    if (!owner) return;
    const token = ++request.current;
    const [nextPlans, nextHistory, nextActive, nextVideos] = await Promise.all([getWorkoutPlans(owner), getWorkoutHistory(owner), getActiveWorkout(owner), getScheduledWorkoutVideos(owner)]);
    if (visible.current && token === request.current) { setPlans([...new Map(nextPlans.map(plan => [plan.id, plan])).values()]); setVideos([...new Map(nextVideos.map(video => [video.id, video])).values()]); setHistory(nextHistory); setActive(nextActive); setError(''); }
  }, [owner]);
  useFocusEffect(useCallback(() => {
    visible.current = true; setLoading(true);
    let focused = true;
    void load().catch(error => { if (focused) setError(error instanceof Error ? error.message : 'Could not load your workouts.'); }).finally(() => { if (focused) setLoading(false); });
    return () => { focused = false; visible.current = false; request.current += 1; };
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
    // Refresh the active pointer so another screen's completion is respected.
    const current = await getActiveWorkout(owner);
    if (!visible.current) return;
    setActive(current);
    if (current) {
      if (current.plan.id === plan.id) openSession(current.id);
      else Alert.alert('A workout is already in progress', `“${current.plan.name}” still has an active session. Resume it, or end it and start “${plan.name}”. Only the sets you logged will be kept in history.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Resume workout', onPress: () => { if (visible.current) openSession(current.id); } },
        { text: 'End previous & start', onPress: () => void perform(async () => {
          if (!visible.current) return;
          const latest = await getActiveWorkout(owner);
          if (latest && latest.id !== current.id) {
            await load(); throw new Error('Your active workout changed. Please try starting again.');
          }
          if (latest) await finishWorkout(owner, latest);
          if (visible.current) setActive(null);
          const started = await startWorkout(owner, plan);
          if (visible.current) { setActive(started); openSession(started.id); }
        }) },
      ]);
      return;
    }
    const started = await startWorkout(owner, plan); if (visible.current) { setActive(started); openSession(started.id); }
  });
  const orphan = active && !plans.some(plan => plan.id === active.plan.id) ? active : null;
  const trash = (name: string, onPress: () => void) => <WorkoutIconButton icon="trash-outline" label={`Delete ${name}`} disabled={busy} destructive onPress={onPress} />;
  const card = (plan: WorkoutPlan, manage = false) => <View key={plan.id} style={s.card}><TouchableOpacity accessibilityRole="button" accessibilityLabel={`${active?.plan.id === plan.id ? 'Resume workout' : 'Start workout'}: ${plan.name}`} accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => begin(plan)} style={{ minHeight: 44, gap: 8 }}><Text style={s.heading}>{plan.name}</Text>
    {(plan.location || plan.targetMinutes) && <Text style={s.muted}>{[plan.location === 'gym' ? 'Gym' : plan.location === 'home' ? 'Home' : '', plan.targetMinutes ? `${plan.targetMinutes} min target` : ''].filter(Boolean).join(' · ')}</Text>}
    <Text style={s.muted}>{plan.exercises.length} movements · {plan.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0)} planned sets</Text>
    <Text style={s.muted}>{plan.weekdays.length ? repeatDays(plan.weekdays) : 'On demand'}</Text>
    </TouchableOpacity>
    <View style={s.actions}><WorkoutButton title={active?.plan.id === plan.id ? 'Resume workout' : 'Start workout'} primary disabled={busy} onPress={() => begin(plan)} />
      <WorkoutButton title="Edit" disabled={busy} onPress={() => router.push({ pathname: '/screens/WorkoutBuilderScreen', params: { id: plan.id } } as Href)} />
      {manage && <WorkoutButton title="Duplicate" disabled={busy} onPress={() => void perform(async () => {
        if (!owner) return;
        await saveWorkoutPlan(owner, { ...plan, id: newId(), name: `${plan.name.slice(0, 110)} (copy)` }); await load();
      })} />}
      {trash(plan.name, () => Alert.alert('Delete this workout plan?', `Remove “${plan.name}” from all scheduled days? Any in-progress session for this plan will end. Your logged sets and completed session history will be kept.`, [
        { text: 'Cancel', style: 'cancel' }, { text: 'Delete plan', style: 'destructive', onPress: () => void perform(async () => { if (owner) { await removeWorkoutPlan(owner, plan.id); await load(); } }) },
      ]))}
    </View></View>;
  const videoCard = (video: ScheduledWorkoutVideo) => <View key={video.id} style={s.card}>
    <WorkoutVideoReference url={video.url} title={video.title} compact disabled={busy} />
    <Text style={s.muted}>{[video.creator, video.minutes ? `~${video.minutes} min` : '', repeatDays(video.weekdays)].filter(Boolean).join(' · ')}</Text>
    {editingVideo === video.id ? <>
      <WorkoutWeekdayPicker value={videoDays} onChange={setVideoDays} disabled={busy} />
      <View style={s.actions}><WorkoutButton title="Save days" disabled={busy || !videoDays.length} primary onPress={() => void perform(async () => { if (owner) { await updateScheduledWorkoutVideoDays(owner, video.id, videoDays); if (visible.current) setEditingVideo(null); await load(); } })} /><WorkoutButton title="Cancel" disabled={busy} onPress={() => setEditingVideo(null)} /></View>
    </> : null}
    <View style={s.actions}>{editingVideo !== video.id && <WorkoutButton title="Edit" disabled={busy} onPress={() => { setEditingVideo(video.id); setVideoDays([...video.weekdays]); }} />}
      {trash(video.title, () => Alert.alert('Delete this scheduled video?', `Remove “${video.title}” from all scheduled days? The video will still be available in Explore Workouts.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void perform(async () => { if (owner) { await removeScheduledWorkoutVideo(owner, video.id); await load(); } }) }]))}
    </View>
  </View>;
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Back" onPress={() => router.back()} /><Text style={s.title}>My Workout</Text><HomeButton /></View>
    <ScrollView contentContainerStyle={s.content}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: '/screens/CreateWorkoutScreen', params: { day: String(day) } } as Href)} style={[s.card, s.primary, { flex: 1, minHeight: 78, justifyContent: 'center' }]}><Ionicons accessible={false} name="add-circle-outline" size={18} color="#FFFFFF" /><Text style={[s.heading, { fontSize: 16, color: '#FFFFFF' }]}>Create My Plan</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: '/screens/DiscoverWorkoutsScreen', params: { day: String(day) } } as Href)} style={[s.card, { flex: 1, minHeight: 78, justifyContent: 'center' }]}><Ionicons name="play-circle-outline" size={18} color={color(Colors.primary)} /><Text style={[s.heading, { fontSize: 16 }]}>Explore Workouts</Text></TouchableOpacity>
      </View>
      <Choice value={tab} onChange={setTab} options={[{ value: 'plans', label: 'Schedule' }, { value: 'history', label: 'History' }, { value: 'progress', label: 'Progress' }]} />
      {!!error && <><Text accessibilityRole="alert" style={s.error}>{error}</Text><WorkoutButton title="Retry loading" disabled={busy} onPress={() => void perform(load)} /></>}
      {loading ? <ActivityIndicator color={color(Colors.primary)} /> : <>
        {tab === 'plans' && <>
          <WorkoutWeekdayPicker value={[day]} multiple={false} onChange={days => setDay(days[0])} />
          <Text style={s.heading}>{FULL_WEEKDAYS[day]}</Text>
          {plans.filter(plan => plan.weekdays.includes(day)).map(plan => card(plan))}
          {videos.filter(video => video.weekdays.includes(day)).map(videoCard)}
          {!plans.some(plan => plan.weekdays.includes(day)) && !videos.some(video => video.weekdays.includes(day)) && <Text style={s.muted}>No workout scheduled for {WEEKDAYS[day]}. Create a plan or add a video from Explore Workouts.</Text>}
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showAll }} onPress={() => setShowAll(value => !value)} style={[s.button, { flexDirection: 'row', gap: 8 }]}><Ionicons name={showAll ? 'chevron-down' : 'chevron-forward'} size={18} color={color(Colors.text)} /><Text style={s.label}>All workouts ({plans.length + videos.length + (orphan ? 1 : 0)})</Text></TouchableOpacity>
          {showAll && (plans.length + videos.length + (orphan ? 1 : 0) ? <>{plans.map(plan => card(plan, true))}{videos.map(videoCard)}{orphan && <View style={s.card}><Text style={s.heading}>{orphan.plan.name}</Text><Text style={s.muted}>In progress · {orphan.results.length} sets logged</Text><WorkoutButton title="Resume workout" primary disabled={busy} onPress={() => openSession(orphan.id)} /></View>}</> : <View style={s.card}><Text style={s.text}>Your first workout starts here.</Text><Text style={s.muted}>Create a plan and choose repeat days to add it to your week.</Text></View>)}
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
