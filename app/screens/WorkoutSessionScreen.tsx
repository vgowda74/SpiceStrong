import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutVoiceLogger } from '@/components/workouts/WorkoutVoiceLogger';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { WorkoutExerciseHeading, WorkoutCompletionControl } from '@/components/workouts/WorkoutExerciseHeading';
import { STAGES, clock, formatSet, logSet, newId, secondsLeft, sessionTotals } from '@/src/workouts/domain';
import type { WorkoutExercise, WorkoutSession, WorkoutVoiceDraft } from '@/src/workouts/types';
import { finishWorkout, getActiveWorkout, getWorkoutPlan, getWorkoutSession, persistWorkout } from '@/services/workoutPlannerService';

export default function WorkoutSessionScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session } = useAuth(); const owner = session?.user.id;
  return <WorkoutSessionContent key={`${owner ?? 'signed-out'}:${id ?? ''}`} owner={owner} id={id} />;
}

function WorkoutSessionContent({ owner, id }: { owner: string | undefined; id: string | undefined }) {
  const router = useRouter(); const navigation = useNavigation(); const insets = useSafeAreaInsets();
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [loggingId, setLoggingId] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); const [, tick] = useState(0);
  const alive = useRef(true); const locked = useRef(false); const allowLeave = useRef(false);
  usePreventRemove(busy, ({ data }) => {
    if (allowLeave.current) navigation.dispatch(data.action);
    else Alert.alert('Saving workout', 'Please wait until your latest change is saved.');
  });
  useEffect(() => {
    let current = true; alive.current = true; setLoading(true); setError('');
    if (!owner) { setLoading(false); setError('Sign in to resume your workout.'); return; }
    void (id ? getWorkoutSession(owner, id) : getActiveWorkout(owner)).then(async value => {
      if (value?.status === 'active') {
        const latestPlan = await getWorkoutPlan(owner, value.plan.id);
        if (latestPlan) {
          const activeSession = value;
          value = { ...value, plan: { ...value.plan, exercises: value.plan.exercises.map(exercise => {
            const hasResults = activeSession.results.some(row => row.exerciseId === exercise.id)
              || activeSession.completedExercises?.some(item => item.exerciseId === exercise.id);
            const latest = latestPlan.exercises.find(item => item.id === exercise.id
              && item.libraryId === exercise.libraryId && item.equipment === exercise.equipment && item.stage === exercise.stage);
            return !hasResults && latest ? { ...exercise, sets: latest.sets.map(set => ({ ...set })), restSeconds: latest.restSeconds } : exercise;
          }) } };
        }
      }
      if (!current) return;
      if (!value) setError('No active workout was found.');
      else if (value.status === 'completed') router.replace({ pathname: '/screens/WorkoutHistoryScreen', params: { id: value.id } } as Href);
      else setSession(value);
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
    void perform(() => save({ ...session, completedExercises: [
      ...(session.completedExercises ?? []).filter(item => item.exerciseId !== exercise.id),
      { exerciseId: exercise.id, completedAt: new Date().toISOString() },
    ] }));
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
      exerciseIndex: index, setIndex: 0 };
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
  const restActive = session && (session.restUntil !== null || session.restPausedSeconds !== null);
  const completedCount = session?.plan.exercises.filter(isComplete).length ?? 0;
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Leave session" disabled={busy} onPress={() => router.back()} /><Text style={s.title}>My workout</Text></View>
    {loading ? <ActivityIndicator color={color(Colors.primary)} /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      {session && <>
        <View style={s.card}><Text style={s.heading}>{session.plan.name}</Text>
          <Text style={s.muted}>{completedCount} of {session.plan.exercises.length} exercises completed - {sessionTotals(session).sets} sets recorded</Text>
          <Text style={s.muted}>Work at your own pace. Tap Completed after an exercise to record what you did.</Text>
        </View>
        {restActive && <View style={s.card}>
          <Text style={s.heading}>Rest{session.restPausedSeconds !== null ? ' - paused' : ''}</Text>
          <Text style={s.timer}>{clock(secondsLeft(session.restUntil, session.restPausedSeconds))}</Text>
          <View style={s.actions}>
            <WorkoutButton title="End rest" disabled={busy} onPress={() => void perform(() => save({ ...session, restUntil: null, restPausedSeconds: null }))} />
            <WorkoutButton title={session.restPausedSeconds !== null ? 'Resume rest' : 'Pause rest'} disabled={busy}
              onPress={() => void perform(() => save({ ...session, ...(session.restPausedSeconds !== null
                ? { restUntil: Date.now() + session.restPausedSeconds * 1000, restPausedSeconds: null }
                : { restUntil: null, restPausedSeconds: secondsLeft(session.restUntil, null) }) }))} />
          </View>
        </View>}
        {STAGES.map(stage => {
          const exercises = session.plan.exercises.filter(exercise => exercise.stage === stage.id);
          return exercises.length ? <View key={stage.id} style={['strength', 'warmup', 'cooldown', 'cardio'].includes(stage.id) ? s.section : s.card}>
            <Text style={s.heading}>{stage.id === 'strength' ? 'Strength Training' : stage.label}</Text>
            {stage.id === 'strength' && <Text style={s.muted}>Work through your exercises at your own pace and record each one when complete.</Text>}
            {exercises.map((exercise, index) => {
              const actual = session.results.filter(row => row.exerciseId === exercise.id);
              const simpleActivity = stage.id === 'warmup' || stage.id === 'cooldown' || stage.id === 'cardio';
              const completionOnly = simpleActivity;
              return <View key={exercise.id} style={[s.card, stage.id !== 'strength' && { backgroundColor: color(Colors.background) }]}>
                {!completionOnly && <Text style={s.muted}>Planned targets</Text>}
                <WorkoutExerciseHeading exercise={simpleActivity ? { ...exercise, libraryId: undefined, name: stage.id === 'cardio' ? 'Cardio' : stage.id === 'warmup' ? 'Warm-up' : 'Cool-down', description: '' } : exercise} number={simpleActivity ? undefined : index + 1} anatomyOnly={!!session.plan.customTemplate} showSetDetails={!completionOnly} disabled={busy} />
                {!completionOnly && <Text style={s.muted}>{actual.length} sets recorded{isComplete(exercise) && !actual.length ? ' - completed without set details' : ''}</Text>}
                {!!actual.length && <View style={s.divider}>
                  <Text style={s.label}>Recorded sets</Text>
                  {actual.map(result => <Text key={result.setId} style={s.text}>Set {exercise.sets.findIndex(set => set.id === result.setId) + 1}: {formatSet(result)}</Text>)}
                </View>}
                {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={exercise.name} compact unframed={stage.id === 'warmup' || stage.id === 'cooldown' || stage.id === 'cardio'} disabled={busy} />}
                {!completionOnly && <WorkoutButton title={`Rest timer - ${exercise.restSeconds} seconds`} disabled={busy || exercise.restSeconds <= 0}
                  onPress={() => void perform(() => save({ ...session, restUntil: Date.now() + exercise.restSeconds * 1000, restPausedSeconds: null }))} />}
                <WorkoutCompletionControl exercise={exercise} disabled={busy} isComplete={isComplete(exercise)}
                  onComplete={() => completionOnly ? completeActivity(exercise) : setLoggingId(exercise.id)} />
              </View>;
            })}
          </View> : null;
        })}
        <WorkoutButton title="Finish workout" primary disabled={busy} onPress={requestFinish} />
        <Text style={s.muted}>Confirmed exercise completions, sets and notes are saved to your account. Planned targets stay separate from actual results.</Text>
      </>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {!session && !loading && <WorkoutButton title="Retry loading" onPress={() => setRetry(value => value + 1)} />}
    </ScrollView>}
    {loggingExercise && session && owner && <WorkoutVoiceLogger key={`${session.id}:${loggingExercise.id}`} completionMode
      owner={owner} sessionId={session.id} exercise={loggingExercise} onClose={() => setLoggingId(null)} onConfirm={confirmExercise} />}
  </View>;
}
