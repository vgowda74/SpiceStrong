import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { WorkoutButton, SetEditor, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutVoiceLogger } from '@/components/workouts/WorkoutVoiceLogger';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { STAGES, clock, formatSet, logSet, newId, secondsLeft, sessionTotals } from '@/src/workouts/domain';
import type { SetValues, WorkoutSession, WorkoutVoiceDraft } from '@/src/workouts/types';
import { finishWorkout, getActiveWorkout, getWorkoutSession, persistWorkout } from '@/services/workoutPlannerService';

const blank: SetValues = { reps: null, seconds: null, weight: null, unit: 'lb', basis: 'unspecified' };
export default function WorkoutSessionScreen() {
  const router = useRouter(); const { id } = useLocalSearchParams<{ id?: string }>();
  const { session: auth } = useAuth(); const owner = auth?.user.id;
  const insets = useSafeAreaInsets(); const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const [session, setSession] = useState<WorkoutSession | null>(null); const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false); const locked = useRef(false); const alive = useRef(true);
  const [error, setError] = useState(''); const [voice, setVoice] = useState(false); const [, tick] = useState(0);
  const [values, setValues] = useState<SetValues>(blank);
  const context = `${owner ?? ''}:${id ?? ''}`; const currentContext = useRef(context); currentContext.current = context;
  const navigation = useNavigation(); const allowLeave = useRef(false);
  usePreventRemove(busy, ({ data }) => {
    if (allowLeave.current) navigation.dispatch(data.action);
    else Alert.alert('Saving set', 'Please wait until your latest change is saved.');
  });
  useEffect(() => {
    let current = true; alive.current = true; setSession(null); setVoice(false); setLoading(true);
    if (!owner) { setLoading(false); return; }
    (id ? getWorkoutSession(owner, id) : getActiveWorkout(owner)).then(value => {
      if (!current || !alive.current || currentContext.current !== context) return;
      if (!value) setError('No active workout was found.');
      else if (value.status === 'completed') router.replace({ pathname: '/screens/WorkoutHistoryScreen', params: { id: value.id } } as Href);
      else setSession(value);
    }).catch(error => { if (current && alive.current && currentContext.current === context) setError(error.message); }).finally(() => { if (current && alive.current && currentContext.current === context) setLoading(false); });
    return () => { current = false; alive.current = false; };
  }, [owner, id]);
  useEffect(() => {
    const interval = setInterval(() => tick(value => value + 1), 500);
    const listener = AppState.addEventListener('change', () => tick(value => value + 1));
    return () => { clearInterval(interval); listener.remove(); };
  }, []);
  const exercise = session?.plan.exercises[session.exerciseIndex]; const planned = exercise?.sets[session?.setIndex ?? 0];
  const completed = session?.results.find(row => row.exerciseId === exercise?.id && row.setId === planned?.id);
  const exerciseComplete = exercise && session && exercise.sets.every(set => session.results.some(row => row.exerciseId === exercise.id && row.setId === set.id));
  const currentKey = exercise && planned ? `${exercise.id}:${planned.id}` : '';
  useEffect(() => {
    // Planned targets stay in the target label. A new actual set must be entered explicitly.
    setValues(completed ? { ...completed } : { ...blank, unit: planned?.unit ?? 'lb' }); setError('');
  }, [currentKey]);
  const commit = async (next: WorkoutSession) => {
    if (!owner || locked.current) throw new Error('Please wait for the current save.');
    locked.current = true; setBusy(true); setError('');
    try {
      await persistWorkout(owner, next);
      if (!alive.current || currentContext.current !== context) throw new Error('Your account or workout changed. Reopen the session to view its saved progress.');
      setSession(next); return next;
    }
    finally { locked.current = false; if (alive.current) setBusy(false); }
  };
  const perform = async (action: () => Promise<unknown>) => {
    if (locked.current) return;
    try { await action(); } catch (error) { if (alive.current) setError(error instanceof Error ? error.message : 'Could not save this change. Your previous progress is safe.'); }
  };
  const finish = async (next: WorkoutSession) => {
    if (!owner || locked.current) return;
    locked.current = true; setBusy(true);
    try {
      const finished = await finishWorkout(owner, next);
      if (!alive.current || currentContext.current !== context) return;
      allowLeave.current = true; router.replace({ pathname: '/screens/WorkoutHistoryScreen', params: { id: finished.id } } as Href);
    }
    finally { locked.current = false; if (alive.current) setBusy(false); }
  };
  const requestFinish = () => {
    if (!session) return;
    Alert.alert('Finish this workout?', `Save ${session.results.length} logged sets. Unlogged sets will not be counted as completed.`, [
      { text: 'Keep going', style: 'cancel' }, { text: 'Finish workout', onPress: () => void perform(() => finish(session)) },
    ]);
  };
  const resetTimers = { restUntil: null, restPausedSeconds: null, movementUntil: null, movementPausedSeconds: null };
  const advance = async () => {
    if (!session || !exercise || !planned) return;
    const alreadyLogged = completed && (['reps', 'seconds', 'weight', 'unit', 'basis'] as const).every(key => completed[key] === values[key]);
    const logged = alreadyLogged ? session : logSet(session, exercise.id, planned.id, values);
    const nextSet = session.setIndex + 1;
    const nextExercise = session.exerciseIndex + (nextSet >= exercise.sets.length ? 1 : 0);
    if (nextExercise >= session.plan.exercises.length) { await finish(logged); return; }
    const restSeconds = alreadyLogged ? 0 : planned.restSeconds ?? exercise.restSeconds;
    await commit({ ...logged, ...resetTimers, exerciseIndex: nextExercise, setIndex: nextSet >= exercise.sets.length ? 0 : nextSet,
      restUntil: restSeconds > 0 ? Date.now() + restSeconds * 1000 : null });
  };
  const voiceConfirm = async (rows: WorkoutVoiceDraft[], transcript: string) => {
    if (!session || !exercise || !owner || session.status !== 'active') throw new Error('Reopen your active workout before logging these sets.');
    let next = { ...session, plan: { ...session.plan, exercises: session.plan.exercises.map(item => ({ ...item, sets: [...item.sets] })) } };
    const edited = next.plan.exercises[session.exerciseIndex]; const last = Math.max(...rows.map(row => row.setNumber));
    while (edited.sets.length < last) edited.sets.push({ ...blank, id: newId(), addedDuringSession: true });
    for (const row of rows) next = logSet(next, exercise.id, edited.sets[row.setNumber - 1].id, { ...row, unit: row.unit ?? 'lb' }, 'voice');
    const lastSet = edited.sets[last - 1];
    const finalSetOfWorkout = session.exerciseIndex === session.plan.exercises.length - 1 && last === edited.sets.length;
    const restSeconds = finalSetOfWorkout ? 0 : lastSet.restSeconds ?? exercise.restSeconds;
    next = { ...next, ...resetTimers, restUntil: restSeconds > 0 ? Date.now() + restSeconds * 1000 : null };
    next = { ...next, notes: [...next.notes, { exerciseId: exercise.id, transcript, recordedAt: new Date().toISOString() }] };
    await commit(next);
    const updated = next.results.find(row => row.exerciseId === exercise.id && row.setId === planned?.id);
    if (updated) setValues(updated);
  };
  const restActive = session && (session.restUntil !== null || session.restPausedSeconds !== null);
  const movementActive = session && (session.movementUntil !== null || session.movementPausedSeconds !== null);
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    <View style={s.header}><WorkoutButton title="Leave session" disabled={busy} onPress={() => router.back()} /><Text style={s.title}>Workout session</Text></View>
    {loading ? <ActivityIndicator color={color(Colors.primary)} /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      {session && exercise && planned && <>
        <Text style={s.muted}>{session.plan.name} · {STAGES.find(stage => stage.id === exercise.stage)?.label}</Text>
        <Text style={s.heading}>{exercise.name}</Text><Text style={s.muted}>Exercise {session.exerciseIndex + 1} of {session.plan.exercises.length} · Set {session.setIndex + 1} of {exercise.sets.length}</Text>
        <Text style={s.text}>{exercise.muscle} · {exercise.equipment}</Text>{!!exercise.description && <Text style={s.text}>{exercise.description}</Text>}
        {exercise.video && <WorkoutVideoReference url={exercise.video.url} title={exercise.video.source === 'spicestrong' ? 'Watch SpiceStrong demo' : 'Open my video reference'} disabled={busy} />}
        {restActive && <View style={s.card}><Text style={s.heading}>Rest{session.restPausedSeconds !== null ? ' · paused' : ''}</Text>
          <Text accessibilityLabel={`${secondsLeft(session.restUntil, session.restPausedSeconds)} seconds rest remaining`} style={s.timer}>{clock(secondsLeft(session.restUntil, session.restPausedSeconds))}</Text>
          <View style={s.actions}><WorkoutButton title={secondsLeft(session.restUntil, session.restPausedSeconds) ? 'Skip rest' : 'Continue'} disabled={busy} onPress={() => void perform(() => commit({ ...session, restUntil: null, restPausedSeconds: null }))} />
            <WorkoutButton title="+15 seconds" disabled={busy} onPress={() => void perform(() => commit({ ...session,
              ...(session.restPausedSeconds !== null ? { restPausedSeconds: Math.min(1800, session.restPausedSeconds + 15) } : { restUntil: Date.now() + Math.min(1800, secondsLeft(session.restUntil, null) + 15) * 1000 }) }))} />
            <WorkoutButton title={session.restPausedSeconds !== null ? 'Resume rest' : 'Pause rest'} disabled={busy} onPress={() => void perform(() => commit({ ...session,
              ...(session.restPausedSeconds !== null ? { restUntil: Date.now() + session.restPausedSeconds * 1000, restPausedSeconds: null } : { restUntil: null, restPausedSeconds: secondsLeft(session.restUntil, null) }) }))} />
          </View>
        </View>}
        <View style={s.card}><Text style={s.label}>{planned.addedDuringSession ? 'Additional set · no planned target' : `Planned: ${formatSet(planned)}`}</Text>
          {completed && <Text style={s.muted}>Already logged: {formatSet(completed)}. Logging again updates this set.</Text>}
          <Text style={s.heading}>What you completed</Text><SetEditor key={currentKey} value={values} disabled={busy} onChange={setValues} label={`Actual set ${session.setIndex + 1}`}
            showSeconds={exercise.stage !== 'strength' || planned.seconds !== null && planned.reps === null} />
          {planned.seconds !== null && <View style={s.card}><Text style={s.label}>Movement timer</Text><Text style={s.timer}>{clock(movementActive ? secondsLeft(session.movementUntil, session.movementPausedSeconds) : planned.seconds)}</Text>
            <View style={s.actions}><WorkoutButton title={!movementActive ? 'Start timer' : session.movementPausedSeconds !== null ? 'Resume timer' : 'Pause timer'} disabled={busy || !!restActive} onPress={() => void perform(() => commit({ ...session,
              ...(!movementActive ? { movementUntil: Date.now() + planned.seconds! * 1000, movementPausedSeconds: null } : session.movementPausedSeconds !== null ? { movementUntil: Date.now() + session.movementPausedSeconds * 1000, movementPausedSeconds: null } : { movementUntil: null, movementPausedSeconds: secondsLeft(session.movementUntil, null) }) }))} />
              <WorkoutButton title="Reset timer" disabled={busy || !movementActive} onPress={() => void perform(() => commit({ ...session, movementUntil: null, movementPausedSeconds: null }))} />
            </View><Text style={s.muted}>The timer does not log a completed set automatically.</Text>
          </View>}
          <WorkoutButton title={busy ? 'Saving…' : session.exerciseIndex === session.plan.exercises.length - 1 && session.setIndex === exercise.sets.length - 1 ? 'Log set & finish workout' : 'Log set & continue'} primary disabled={busy || !!restActive} onPress={() => void perform(advance)} />
          <WorkoutButton title="Log completed sets by voice" disabled={busy || !!restActive} onPress={() => setVoice(true)} />
        </View>
        <View style={s.actions}>
          <WorkoutButton title="Previous set" disabled={busy || session.exerciseIndex === 0 && session.setIndex === 0} onPress={() => void perform(() => {
            const index = session.setIndex > 0 ? session.exerciseIndex : session.exerciseIndex - 1;
            return commit({ ...session, ...resetTimers, exerciseIndex: index, setIndex: session.setIndex > 0 ? session.setIndex - 1 : session.plan.exercises[index].sets.length - 1 });
          })} />
          <WorkoutButton title={exerciseComplete ? session.exerciseIndex === session.plan.exercises.length - 1 ? 'Finish workout' : 'Next exercise' : 'Skip exercise'} disabled={busy} onPress={() => {
            if (session.exerciseIndex === session.plan.exercises.length - 1) requestFinish();
            else void perform(() => commit({ ...session, ...resetTimers, exerciseIndex: session.exerciseIndex + 1, setIndex: 0 }));
          }} />
          <WorkoutButton title="Finish early" disabled={busy} onPress={requestFinish} />
        </View>
        <Text style={s.muted}>{sessionTotals(session).sets} sets logged. Completed sets and timer changes are saved to your account. Current input fields are logged when you confirm the set.</Text>
      </>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {!session && !loading && <WorkoutButton title="Back to workout planner" onPress={() => router.back()} />}
    </ScrollView>}
    {voice && exercise && session && owner && <WorkoutVoiceLogger key={`${owner}:${session.id}:${exercise.id}`} owner={owner} sessionId={session.id} exercise={exercise} onClose={() => setVoice(false)} onConfirm={voiceConfirm} />}
  </View>;
}
