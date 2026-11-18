import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutVoiceLogger } from '@/components/workouts/WorkoutVoiceLogger';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';
import { clock, logSet, newId, secondsLeft, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutExercise, WorkoutSession, WorkoutVoiceDraft } from '@/src/workouts/types';
import { hasProgressionOpportunity } from '@/src/workouts/progression';
import { finishWorkout, getActiveWorkout, getWorkoutHistory, getWorkoutPlan, getWorkoutSession, persistWorkout } from '@/services/workoutPlannerService';

export default function WorkoutSessionScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session } = useAuth(); const owner = session?.user.id;
  return <WorkoutSessionContent key={`${owner ?? 'signed-out'}:${id ?? ''}`} owner={owner} id={id} />;
}

function WorkoutSessionContent({ owner, id }: { owner: string | undefined; id: string | undefined }) {
  const router = useRouter(); const navigation = useNavigation(); const insets = useSafeAreaInsets();
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [history, setHistory] = useState<WorkoutSession[]>([]);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [loggingId, setLoggingId] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); const [, tick] = useState(0);
  const pager = useRef<ScrollView | null>(null);
  const alive = useRef(true); const locked = useRef(false); const allowLeave = useRef(false);
  usePreventRemove(busy, ({ data }) => {
    if (allowLeave.current) navigation.dispatch(data.action);
    else Alert.alert('Saving workout', 'Please wait until your latest change is saved.');
  });
  useEffect(() => {
    let current = true; alive.current = true; setLoading(true); setError('');
    if (!owner) { setLoading(false); setError('Sign in to resume your workout.'); return; }
    void Promise.all([id ? getWorkoutSession(owner, id) : getActiveWorkout(owner), getWorkoutHistory(owner)]).then(async ([loadedSession, pastSessions]) => {
      let value = loadedSession;
      if (value?.status === 'active') {
        const latestPlan = await getWorkoutPlan(owner, value.plan.id);
        if (latestPlan) {
          const activeSession = value;
          value = { ...value, plan: { ...value.plan, exercises: value.plan.exercises.map(exercise => {
            const hasResults = activeSession.results.some(row => row.exerciseId === exercise.id)
              || activeSession.completedExercises?.some(item => item.exerciseId === exercise.id)
              || activeSession.completedSets?.some(item => item.exerciseId === exercise.id);
            const latest = latestPlan.exercises.find(item => item.id === exercise.id
              && item.libraryId === exercise.libraryId && item.equipment === exercise.equipment && item.stage === exercise.stage);
            return !hasResults && latest ? { ...exercise, sets: latest.sets.map(set => ({ ...set })), restSeconds: latest.restSeconds } : exercise;
          }) } };
        }
      }
      if (!current) return;
      if (!value) setError('No active workout was found.');
      else if (value.status === 'completed') router.replace({ pathname: '/screens/WorkoutHistoryScreen', params: { id: value.id } } as Href);
      else { setHistory(pastSessions); setSession(value); }
    }).catch(failure => { if (current) setError(failure instanceof Error ? failure.message : 'Could not load this workout.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; alive.current = false; };
  }, [owner, id, retry]);
  useEffect(() => {
    const timer = setInterval(() => tick(value => value + 1), 1000);
    const listener = AppState.addEventListener('change', () => tick(value => value + 1));
    return () => { clearInterval(timer); listener.remove(); };
  }, []);
  const save = async (next: WorkoutSession, finishing = false) => {
    if (!owner || locked.current || !alive.current) throw new Error('Please wait for the current save.');
    locked.current = true; setBusy(true); setError('');
    try {
      const active = await getActiveWorkout(owner);
      if (!active || active.id !== next.id) throw new Error('This workout is no longer active. Return to the planner to see your latest session.');
      if (!alive.current) return;
      if (finishing) {
        const finished = await finishWorkout(owner, next);
        if (alive.current) {
          allowLeave.current = true;
          router.replace({ pathname: '/screens/WorkoutHistoryScreen', params: { id: finished.id } } as Href);
        }
      } else {
        await persistWorkout(owner, next);
        if (alive.current) setSession(next);
      }
    } finally { locked.current = false; if (alive.current) setBusy(false); }
  };
  const perform = async (action: () => Promise<void>) => {
    if (locked.current) return;
    try { await action(); }
    catch (failure) { if (alive.current) setError(failure instanceof Error ? failure.message : 'Could not save this change. Please try again.'); }
  };
  const isComplete = (exercise: WorkoutExercise) => !!session && (
    session.completedExercises?.some(item => item.exerciseId === exercise.id)
    || exercise.sets.length > 0 && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id))
  );
  const completeActivity = (exercise: WorkoutExercise) => {
    if (!session || session.status !== 'active' || isComplete(exercise)) return;
    const exerciseIndex = session.plan.exercises.findIndex(item => item.id === exercise.id);
    const hasNext = exerciseIndex + 1 < session.plan.exercises.length;
    void perform(() => save({ ...session, completedExercises: [
      ...(session.completedExercises ?? []).filter(item => item.exerciseId !== exercise.id),
      { exerciseId: exercise.id, completedAt: new Date().toISOString() },
    ], exerciseIndex: exerciseIndex + 1, setIndex: 0,
      restUntil: hasNext ? Date.now() + 45_000 : null, restPausedSeconds: null }));
  };
  const completeSet = (exercise: WorkoutExercise) => {
    if (!session || session.status !== 'active') return;
    const planned = exercise.sets[session.setIndex];
    if (!planned) return;
    const alreadyDone = session.completedSets?.some(item => item.exerciseId === exercise.id && item.setId === planned.id);
    const completedSets = alreadyDone ? session.completedSets ?? [] : [
      ...(session.completedSets ?? []).filter(item => item.exerciseId !== exercise.id || item.setId !== planned.id),
      { exerciseId: exercise.id, setId: planned.id, completedAt: new Date().toISOString() },
    ];
    const isLastSet = session.setIndex + 1 >= exercise.sets.length;
    void perform(async () => {
      await save({ ...session, completedSets, setIndex: isLastSet ? session.setIndex : session.setIndex + 1,
        restUntil: isLastSet ? null : Date.now() + 45_000, restPausedSeconds: null });
      if (isLastSet && alive.current) setLoggingId(exercise.id);
    });
  };
  const skipRest = () => {
    if (!session) return;
    void perform(() => save({ ...session, restUntil: null, restPausedSeconds: null }));
  };
  const adjustRest = (amount: number) => {
    if (!session) return;
    const nextSeconds = Math.max(0, secondsLeft(session.restUntil, session.restPausedSeconds) + amount);
    if (!nextSeconds) { skipRest(); return; }
    void perform(() => save({ ...session, restUntil: Date.now() + nextSeconds * 1000, restPausedSeconds: null }));
  };
  const confirmExercise = async (rows: WorkoutVoiceDraft[], transcript: string) => {
    if (!session || !loggingId || session.status !== 'active') throw new Error('Reopen your active workout before recording completion.');
    const index = session.plan.exercises.findIndex(exercise => exercise.id === loggingId);
    if (index < 0) throw new Error('This exercise is no longer in the workout.');
    let next: WorkoutSession = { ...session, plan: { ...session.plan,
      exercises: session.plan.exercises.map(exercise => ({ ...exercise, sets: [...exercise.sets] })) } };
    const exercise = next.plan.exercises[index];
    const last = rows.length ? Math.max(...rows.map(row => row.setNumber)) : 0;
    while (exercise.sets.length < last) exercise.sets.push({ id: newId(), reps: null, seconds: null,
      weight: null, unit: 'lb', basis: 'unspecified', addedDuringSession: true });
    for (const row of rows) next = logSet(next, exercise.id, exercise.sets[row.setNumber - 1].id,
      { ...row, unit: row.unit ?? 'lb' }, 'voice');
    const completedAt = new Date().toISOString();
    next = { ...next, completedExercises: [
      ...(next.completedExercises ?? []).filter(item => item.exerciseId !== exercise.id), { exerciseId: exercise.id, completedAt },
    ], notes: transcript.trim() ? [...next.notes, { exerciseId: exercise.id, transcript: transcript.trim(), recordedAt: completedAt }] : next.notes,
      completedSets: (next.completedSets ?? []).filter(item => item.exerciseId !== exercise.id),
      exerciseIndex: index + 1, setIndex: 0,
      restUntil: index + 1 < next.plan.exercises.length ? Date.now() + 45_000 : null, restPausedSeconds: null };
    await save(next);
  };
  const requestFinish = () => {
    if (!session || busy) return;
    const completed = session.plan.exercises.filter(isComplete).length;
    const remaining = session.plan.exercises.length - completed;
    if (!remaining) {
      void perform(() => save(session, true));
      return;
    }
    Alert.alert('Some exercises are unfinished', `${remaining} ${remaining === 1 ? 'exercise is' : 'exercises are'} not marked completed. Your progress will stay saved and this workout will remain active so you can resume it from My Workouts.`, [
      { text: 'Keep working', style: 'cancel' },
      { text: 'Save and leave', onPress: () => void perform(async () => {
        await save(session);
        allowLeave.current = true;
        router.replace('/screens/WorkoutPlannerScreen' as Href);
      }) },
    ]);
  };
  const loggingExercise = session?.plan.exercises.find(exercise => exercise.id === loggingId);
  const restRemaining = session ? secondsLeft(session.restUntil, session.restPausedSeconds) : 0;
  const restActive = !!session && (session.restUntil !== null || session.restPausedSeconds !== null) && restRemaining > 0;
  const completedCount = session?.plan.exercises.filter(isComplete).length ?? 0;
  const activeExercise = session?.plan.exercises[session.exerciseIndex];
  const activeSet = activeExercise?.sets[session?.setIndex ?? 0];
  const setAlreadyComplete = !!(session && activeExercise && activeSet && session.completedSets?.some(item => item.exerciseId === activeExercise.id && item.setId === activeSet.id));
  const progressionOpportunity = !!activeExercise && hasProgressionOpportunity(activeExercise, history);
  const imageExercise = activeExercise?.stage === 'strength' ? activeExercise : session?.plan.exercises.find(exercise => exercise.stage === 'strength');
  useEffect(() => {
    const page = restActive ? 1 : 0;
    requestAnimationFrame(() => pager.current?.scrollTo({ x: page * screenWidth, animated: true }));
  }, [restActive, screenWidth]);
  useEffect(() => {
    if (!session || session.restUntil === null || session.restPausedSeconds !== null || restRemaining > 0) return;
    void perform(() => save({ ...session, restUntil: null, restPausedSeconds: null }));
  }, [session, restRemaining]);
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Leave session" disabled={busy} onPress={() => router.back()} /><Text style={s.title}>{session?.plan.name ?? 'My workout'}</Text></View>
    {loading ? <ActivityIndicator color={color(Colors.primary)} /> : session ? <>
      <Text style={[s.muted, { textAlign: 'center', paddingHorizontal: 16 }]}>{completedCount} of {session.plan.exercises.length} exercises completed · {sessionTotals(session).sets} sets logged</Text>
      <ScrollView ref={pager} horizontal pagingEnabled directionalLockEnabled showsHorizontalScrollIndicator={false} scrollEnabled={restActive}
        onMomentumScrollEnd={event => { if (restActive && event.nativeEvent.contentOffset.x < screenWidth * 0.5) skipRest(); }}
        style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ width: screenWidth, flex: 1, paddingHorizontal: 12, paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 10 }}>
          {activeExercise ? <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={s.heading}>{activeExercise.stage === 'warmup' ? 'Warm-up' : activeExercise.stage === 'cooldown' ? 'Cool-down' : activeExercise.stage === 'cardio' ? 'Cardio' : 'Strength training'}</Text>
              {activeExercise.stage === 'strength' && <Text style={s.label}>Set {(session.setIndex ?? 0) + 1} of {activeExercise.sets.length}</Text>}
            </View>
            <Text style={[s.title, { textAlign: 'center', flex: 0 }]}>{activeExercise.name}</Text>
            <WorkoutMuscleImage muscle={activeExercise.stage === 'strength' ? activeExercise.muscle : 'Full body'} exercise={imageExercise}
              width={screenWidth - 24} height={Math.min(screenHeight * 0.4, 380)} contentFit="cover" decorative style={{ alignSelf: 'center', borderRadius: 22 }} />
            {progressionOpportunity && <View style={{ borderRadius: 12, backgroundColor: Colors.surface, borderColor: Colors.primary, borderWidth: 1, padding: 10 }}>
              <Text style={s.label}>Progression opportunity · consider a small increase next time.</Text>
            </View>}
            {activeExercise.video && <WorkoutVideoReference url={activeExercise.video.url} title={activeExercise.name} compact disabled={busy} />}
            <Text style={s.muted}>{activeExercise.stage === 'strength' && activeSet
              ? `Target: ${[activeSet.reps !== null ? `${activeSet.reps} reps` : '', activeSet.seconds !== null ? `${activeSet.seconds} seconds` : '', activeSet.weight !== null && activeSet.weight > 0 ? `${activeSet.weight} ${activeSet.unit}` : ''].filter(Boolean).join(' · ') || 'Complete this set'}`
              : activeExercise.muscle ? `Focus: ${activeExercise.muscle}` : 'Full body'}</Text>
            <View style={{ flex: 1 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={s.muted}>Swipe left after completing to continue</Text><Ionicons name="arrow-forward" size={22} color={color(Colors.primary)} />
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={activeExercise.stage === 'strength' ? setAlreadyComplete && session.setIndex + 1 === activeExercise.sets.length ? 'Log workout' : 'Complete set' : `Complete ${activeExercise.stage}`}
              accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => {
                if (activeExercise.stage === 'strength') completeSet(activeExercise);
                else completeActivity(activeExercise);
              }} style={[s.button, s.primary, { minHeight: 58, flexDirection: 'row', gap: 10, alignSelf: 'stretch' }, busy && s.disabled]}>
              <Text style={s.primaryText}>{activeExercise.stage === 'strength' ? setAlreadyComplete && session.setIndex + 1 === activeExercise.sets.length ? 'Log workout' : 'Complete set' : 'Complete'}</Text>
              <Ionicons name="arrow-forward" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </> : <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18 }}>
            <Text style={s.heading}>Workout complete</Text>
            <Text style={s.muted}>{completedCount} exercises completed · {sessionTotals(session).sets} sets logged</Text>
            <WorkoutButton title="Finish workout" primary disabled={busy} onPress={requestFinish} />
          </View>}
        </View>
        <View style={{ width: screenWidth, flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, paddingBottom: insets.bottom + 24, gap: 20 }}>
          <Text style={s.heading}>Rest{session.restPausedSeconds !== null ? ' · paused' : ''}</Text>
          <Text style={[s.timer, { fontSize: 72 }]}>{clock(restRemaining)}</Text>
          <Text style={s.muted}>{activeExercise ? `Up next: ${activeExercise.name}${activeExercise.stage === 'strength' ? ` · set ${session.setIndex + 1}` : ''}` : 'Workout complete'}</Text>
          <View style={[s.actions, { alignItems: 'center' }]}>
            <WorkoutButton title="− 15 sec" disabled={busy} onPress={() => adjustRest(-15)} />
            <WorkoutButton title="+ 15 sec" disabled={busy} onPress={() => adjustRest(15)} />
          </View>
          <WorkoutButton title="Skip rest" primary disabled={busy} onPress={skipRest} />
          <Text style={s.muted}>Swipe left to continue when you’re ready.</Text>
        </View>
      </ScrollView>
      {!!error && <Text accessibilityRole="alert" style={[s.error, { paddingHorizontal: 16 }]}>{error}</Text>}
    </> : <View style={s.content}>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <WorkoutButton title="Retry loading" onPress={() => setRetry(value => value + 1)} />
    </View>}
    {loggingExercise && session && owner && <WorkoutVoiceLogger key={`${session.id}:${loggingExercise.id}`} completionMode
      owner={owner} sessionId={session.id} exercise={loggingExercise} onClose={() => setLoggingId(null)} onConfirm={confirmExercise} />}
  </View>;
}
