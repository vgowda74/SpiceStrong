import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useKeepAwake } from 'expo-keep-awake';
import { useAuth } from '@/src/auth/AuthProvider';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { Choice, WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { RunningSummary } from '@/components/workouts/RunningSummary';
import type { RunningEvent, RunningFeedback, WorkoutSession } from '@/src/workouts/types';
import { newId } from '@/src/workouts/domain';
import { advanceRunningSession, mergeRunningEvents, runningClock, runningControl, runningTimeline } from '@/src/workouts/running';
import { getFitnessProfile } from '@/services/fitnessProfileService';
import { cacheRunningSession, readRunningSession, saveRunningEvents } from '@/services/runningWorkoutService';
import { drainCompletedWatchWorkoutHealthSummaries } from '@/services/watchWorkoutHealthService';
import { acknowledgeWatchWorkoutCommand, pendingWatchWorkoutCommands, publishWatchWorkoutSnapshot, requestWatchWorkoutStart, watchWorkoutAvailable } from '@/services/watchWorkoutService';
import { speakWorkoutFormSpeech, stopWorkoutFormSpeech } from '@/services/workoutFormSpeech';

function runningPhaseGuidance(session: WorkoutSession): string {
  const control = runningControl(session);
  if (control.phase === 'finish') return 'Session complete. Time to cool down.';
  const seconds = Math.max(0, Math.round((control.deadline - control.since) / 1000));
  const minutes = Math.floor(seconds / 60), remainder = seconds % 60;
  const duration = [minutes ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : '',
    remainder ? `${remainder} ${remainder === 1 ? 'second' : 'seconds'}` : ''].filter(Boolean).join(' and ');
  return control.phase === 'run' ? `Start running for ${duration}.` : `Walk and recover for ${duration}.`;
}

function adjustedIntervalTarget(control: ReturnType<typeof runningControl>, delta: -60 | 60, now: number): number | null {
  if (control.phase === 'finish' || control.deadline <= now) return null;
  // Never shorten an interval into the past. Switch phases with the main
  // button instead when less than a minute remains.
  if (delta < 0 && control.deadline - now <= 60_000) return null;
  const deadline = control.deadline + delta * 1000;
  const target = (deadline - control.since) / 1000;
  if (target < 15 || target > 3600 || deadline > control.end || deadline <= now) return null;
  return target;
}

export default function RunningSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const owner = useAuth().session?.user.id;
  return <RunningSession key={`${owner}:${id}`} owner={owner} id={id} />;
}

function RunningSession({ owner, id }: { owner?: string; id?: string }) {
  useKeepAwake();
  const router = useRouter(); const insets = useSafeAreaInsets(); const color = useAppThemeColor();
  const { height: screenHeight } = useWindowDimensions();
  const s = useThemedStyles(workoutStyles);
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const current = useRef<WorkoutSession | null>(null);
  const focused = useRef(false); const syncing = useRef(false); const changing = useRef(false);
  const pendingSync = useRef(false); const writesInFlight = useRef(0);
  const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now()); const [busy, setBusy] = useState(false);
  const [age, setAge] = useState<number | null>(null);
  const [heart, setHeart] = useState<{ bpm: number; at: number } | null>(null);
  const [watchLeads, setWatchLeads] = useState(false); const watchLeadsRef = useRef(false);
  const [watchMessage, setWatchMessage] = useState('');
  const [guidanceError, setGuidanceError] = useState(false);
  const speechOwner = useRef(Symbol('running-guidance'));
  const speakGuidance = useCallback((message: string) => {
    void speakWorkoutFormSpeech(speechOwner.current, message, {
      deviceOnly: true,
      isCurrent: () => focused.current && AppState.currentState === 'active' && !watchLeadsRef.current,
      onStart: () => { if (focused.current) setGuidanceError(false); },
      onError: () => { if (focused.current) setGuidanceError(true); },
    }).catch(() => { if (focused.current) setGuidanceError(true); });
  }, []);
  const [effort, setEffort] = useState<RunningFeedback['effort'] | ''>('');
  const [pain, setPain] = useState<'yes' | 'no' | ''>('');
  const [extraRecovery, setExtraRecovery] = useState<'yes' | 'no' | ''>('');
  const [feedbackDismissed, setFeedbackDismissed] = useState(false);
  const watchChecked = useRef(false);
  const cue = useRef(''); const ageRef = useRef<number | null>(null);
  const adopt = useCallback((value: WorkoutSession) => {
    const old = current.current;
    const events = mergeRunningEvents(value.startedAt, value.runningEvents ?? [], old?.id === value.id ? old.runningEvents ?? [] : []);
    const finish = events.find(event => event.phase === 'finish');
    const merged: WorkoutSession = { ...value, runningEvents: events, ...(finish ? { status: 'completed', finishedAt: new Date(finish.at).toISOString() } : {}) };
    current.current = merged;
    if (focused.current) setSession(merged);
    return merged;
  }, []);
  const publish = useCallback(async (value: WorkoutSession) => publishWatchWorkoutSnapshot({
    mode: 'running', sessionId: value.id, status: value.status, startedAt: Date.parse(value.startedAt),
    planName: value.plan.name, runningEvents: value.runningEvents ?? [], age: ageRef.current,
    runSeconds: value.plan.running?.runSeconds ?? 60, walkSeconds: value.plan.running?.walkSeconds ?? 90,
    targetMinutes: value.plan.targetMinutes ?? 30,
    controller: watchLeadsRef.current ? 'watch' : 'phone',
  }), []);
  const save = useCallback(async (events: RunningEvent[]) => {
    if (!owner || !id || !current.current) return;
    const next = adopt({ ...current.current, runningEvents: mergeRunningEvents(current.current.startedAt, current.current.runningEvents ?? [], events) });
    pendingSync.current = true;
    writesInFlight.current += 1;
    try {
      // Save the controls locally before the network request; retries keep the same IDs.
      await cacheRunningSession(owner, next);
      if (focused.current) await publish(next);
      const saved = await saveRunningEvents(owner, id, next.runningEvents ?? []);
      if (!saved) throw new Error('This run is no longer available.');
      const merged = adopt(saved);
      await cacheRunningSession(owner, merged);
      pendingSync.current = JSON.stringify(merged.runningEvents) !== JSON.stringify(saved.runningEvents);
      if (focused.current) setError('');
    } catch (failure) { if (focused.current) setError(`${failure instanceof Error ? failure.message : 'Could not sync your run.'} Your timer changes will retry.`); }
    finally { writesInFlight.current -= 1; }
  }, [owner, id, adopt, publish]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    let cancelled = false;
    if (!owner || !id) { setError('Sign in and choose a running session.'); setLoading(false); return () => { focused.current = false; }; }
    const load = async () => {
      try {
        await drainCompletedWatchWorkoutHealthSummaries(owner);
        const saved = await readRunningSession(owner, id);
        if (cancelled) return;
        if (!saved) throw new Error('This running session was not found.');
        adopt(saved);
        // A read can fall back to the offline journal. Reconcile it once,
        // then retry only unsaved controls instead of writing every 15 seconds.
        pendingSync.current = true;
        void getFitnessProfile().then(profile => { if (!cancelled) { ageRef.current = profile?.age ?? null; setAge(profile?.age ?? null); } }).catch(() => {});
      } catch (failure) { if (!cancelled) setError(failure instanceof Error ? failure.message : 'Could not open your run.'); }
      finally { if (!cancelled) setLoading(false); }
    };
    void load();
    const poll = async () => {
      if (syncing.current || cancelled || AppState.currentState !== 'active') return;
      syncing.current = true;
      try {
        for (const command of await pendingWatchWorkoutCommands()) {
          if (command.sessionId !== id) continue;
          if (command.type === 'runningUpdate' && command.watchControls === true) {
            if (!watchLeadsRef.current) void stopWorkoutFormSpeech(speechOwner.current);
            watchLeadsRef.current = true; if (!cancelled) setWatchLeads(true);
          }
          if (command.type === 'heartRate') {
            if (!cancelled && Number.isFinite(command.heartRate) && command.heartRate! >= 20 && command.heartRate! <= 300
              && Number.isFinite(command.capturedAt) && Math.abs(Date.now() - command.capturedAt!) <= 30_000) {
              setHeart({ bpm: command.heartRate!, at: command.capturedAt! });
            }
            await acknowledgeWatchWorkoutCommand(command.id);
          }
        }
        const updated = await drainCompletedWatchWorkoutHealthSummaries(owner);
        for (const value of updated) if (value.id === id && !cancelled) {
          const next = adopt(value); await cacheRunningSession(owner, next); await publish(next);
        }
      } catch { /* The native queue retains unacknowledged Watch actions. */ }
      finally { syncing.current = false; }
    };
    const timer = setInterval(() => { void poll(); }, 1500);
    const retry = setInterval(() => {
      if (AppState.currentState === 'active' && pendingSync.current && current.current && !writesInFlight.current && !syncing.current && !changing.current) void save([]);
    }, 15_000);
    return () => { cancelled = true; focused.current = false; clearInterval(timer); clearInterval(retry); void stopWorkoutFormSpeech(speechOwner.current); };
  }, [owner, id, adopt, publish, save]));

  useEffect(() => {
    const timer = setInterval(() => {
      const time = Date.now(); setNow(time);
      const value = current.current;
      if (!focused.current || AppState.currentState !== 'active' || !value || value.status !== 'active' || watchLeadsRef.current || changing.current) return;
      const generated = advanceRunningSession(value, time);
      if (generated.length) {
        speakGuidance(runningPhaseGuidance({ ...value,
          runningEvents: mergeRunningEvents(value.startedAt, value.runningEvents ?? [], generated) }));
        void save(generated); return;
      }
      const control = runningControl(value);
      const left = Math.ceil((control.deadline - time) / 1000);
      const key = `${control.since}:${control.target}:${left}`;
      if ([10, 3, 2, 1].includes(left) && cue.current !== key) {
        cue.current = key; speakGuidance(left === 10 ? 'Ten seconds left.' : String(left));
      }
    }, 250);
    return () => clearInterval(timer);
  }, [save, speakGuidance]);
  useEffect(() => { if (session && focused.current) void publish(session); }, [session, age, publish]);

  const startWatch = async (takeControl = true) => {
    if (!current.current || busy) return;
    setBusy(true);
    try {
      const available = await watchWorkoutAvailable();
      if (!focused.current || current.current?.status !== 'active') return;
      if (!available.runningSupported) { setWatchMessage('Open the updated SpiceStrong app on your paired Watch, then try again.'); return; }
      watchLeadsRef.current = takeControl; setWatchLeads(takeControl);
      if (takeControl) await stopWorkoutFormSpeech(speechOwner.current);
      await publish(current.current);
      if (await requestWatchWorkoutStart()) {
        if (focused.current) setWatchMessage(takeControl
          ? 'Check that the timer and workout sensors have started on your Watch before locking your phone.'
          : 'Watch metrics are connected. Phone voice guidance remains active while this screen is open. Choose Use Apple Watch for guidance with your phone locked.');
      } else {
        watchLeadsRef.current = false; setWatchLeads(false);
        if (current.current) await publish(current.current);
        if (focused.current) setWatchMessage('Open SpiceStrong on your Watch to connect. Phone guidance is still active.');
      }
    } catch {
      watchLeadsRef.current = false;
      if (focused.current) { setWatchLeads(false); setWatchMessage('Watch connection failed. Keep this screen open for phone guidance.'); }
      if (current.current && focused.current) await publish(current.current);
    } finally { if (focused.current) setBusy(false); }
  };
  useEffect(() => {
    if (!session || session.status !== 'active' || watchChecked.current) return;
    watchChecked.current = true;
    let alive = true;
    // The first cue must not wait for Watch availability, health permissions,
    // or a failed connection request.
    if (!watchLeadsRef.current && Date.now() - Date.parse(session.startedAt) < 15_000) {
      speakGuidance(runningPhaseGuidance(session));
    }
    void watchWorkoutAvailable().then(async availability => {
      if (!alive || !focused.current) return;
      // Connecting workout sensors must not silently move cues away from the
      // phone/headphones that are playing the user's background music.
      if (availability.runningSupported) await startWatch(false);
    }).catch(() => {});
    return () => { alive = false; };
  }, [session?.id]);
  const change = async (phase: RunningEvent['phase']) => {
    if (!current.current || current.current.status !== 'active' || changing.current) return;
    changing.current = true;
    try {
      // Applying the journal is synchronous. Network latency must not prevent
      // another control or the next timed transition from taking effect.
      void save([{ id: newId(), at: Date.now(), phase }]);
      if (!watchLeadsRef.current && current.current) speakGuidance(runningPhaseGuidance(current.current));
    } finally { changing.current = false; }
  };
  const adjustInterval = (delta: -60 | 60) => {
    if (!current.current || current.current.status !== 'active' || changing.current || busy) return;
    const control = runningControl(current.current);
    const at = Date.now();
    const targetSeconds = adjustedIntervalTarget(control, delta, at);
    if (targetSeconds === null) return;
    changing.current = true;
    try {
      // A same-phase event changes this interval's deadline without restarting
      // its elapsed time or altering the plan and future interval targets.
      void save([{ id: newId(), at, phase: control.phase, targetSeconds }]);
    } finally { changing.current = false; }
  };
  const feedback = async () => {
    if (!owner || !id || !effort || !pain || !extraRecovery || busy) return;
    setBusy(true);
    try {
      const saved = await saveRunningEvents(owner, id, current.current?.runningEvents ?? [], undefined,
        { effort, pain: pain === 'yes', extraRecovery: extraRecovery === 'yes', savedAt: new Date().toISOString() });
      if (!saved) throw new Error('Could not find this run.');
      adopt(saved); await cacheRunningSession(owner, saved); setError('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save feedback.'); }
    finally { setBusy(false); }
  };
  const control = session ? runningControl(session) : null;
  const timeline = session ? runningTimeline(session, now) : null;
  const bpm = heart && now - heart.at <= 30_000 ? Math.round(heart.bpm) : null;
  const active = session?.status === 'active';
  const canShorten = !!control && !busy && adjustedIntervalTarget(control, -60, now) !== null;
  const canExtend = !!control && !busy && adjustedIntervalTarget(control, 60, now) !== null;
  return <View style={[s.screen, { paddingTop: insets.top }]}>
    {active && timeline ? <View style={[s.header, { paddingHorizontal: 12, paddingVertical: 8, gap: 8 }]}>
      <View style={[s.button, styles.headerItem]}><Text style={[s.label, styles.headerLabel]}>Running</Text></View>
      <View accessible accessibilityLabel={`Elapsed time ${runningClock(timeline.totalSeconds)}`}
        style={[s.button, styles.headerItem]}>
        <Text style={[s.label, styles.elapsed]}>{runningClock(timeline.totalSeconds)}</Text>
        <Text style={[s.muted, styles.headerLabel]}>Elapsed</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Finish running session"
        onPress={() => void change('finish')} style={[s.button, s.primary, styles.headerItem]}>
        <Text style={[s.primaryText, styles.headerLabel, { color: '#FFFFFF' }]}>Finish</Text>
      </TouchableOpacity>
    </View> : <HeaderFrame style={s.header}><BackButton onPress={() => router.back()} /><Text style={s.title}>Running</Text></HeaderFrame>}
    <ScrollView showsVerticalScrollIndicator={false}
      contentContainerStyle={[s.content, { flexGrow: 1, paddingTop: 10, gap: 10, paddingBottom: insets.bottom + 12 }]}>
      {loading && <ActivityIndicator color={color(Colors.primary)} />}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {guidanceError && !watchLeads && <Text accessibilityRole="alert" style={s.error}>Voice guidance could not play. Check your audio output and volume.</Text>}
      {session && control && timeline && <>
        {session.status === 'active' ? <>
          <Text style={[s.heading, { fontSize: 17, textAlign: 'center' }]}>{control.phase === 'walk' ? 'Walk / Recover' : 'Running'}</Text>
          <View style={[styles.hero, { height: Math.min(screenHeight * 0.4, 380) }]}>
            <Image source={require('@/assets/images/workouts/running-session.png')} contentFit="cover" style={StyleSheet.absoluteFillObject} />
            <View pointerEvents="none" accessible accessibilityLabel={bpm === null ? 'Heart rate unavailable' : `Heart rate ${bpm} beats per minute`} style={styles.heart}>
              <Ionicons accessible={false} name="heart" size={36} color="#FF4D5A" />
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.heartText}>{bpm ?? '—'}</Text>
            </View>
          </View>
          <Text style={[s.label, { fontSize: 16, textAlign: 'center' }]}>Target · {session.plan.targetMinutes} min session</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>Run {runningClock(session.plan.running?.runSeconds ?? 60)} · Recover {runningClock(session.plan.running?.walkSeconds ?? 90)}</Text>
          <View style={styles.timerRow}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Shorten current interval by one minute"
              accessibilityState={{ disabled: !canShorten }} disabled={!canShorten} onPress={() => adjustInterval(-60)}
              style={[s.button, styles.timerButton, !canShorten && s.disabled]}>
              <Text style={s.label}>−1 min</Text>
            </TouchableOpacity>
            <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}
                style={[s.timer, { fontSize: 48 }]}>{runningClock(Math.max(0, Math.ceil((control.deadline - now) / 1000)))}</Text>
              <Text style={[s.muted, { textAlign: 'center' }]}>{control.phase === 'walk' ? 'Recovery left' : 'Run time left'}</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Extend current interval by one minute"
              accessibilityState={{ disabled: !canExtend }} disabled={!canExtend} onPress={() => adjustInterval(60)}
              style={[s.button, styles.timerButton, !canExtend && s.disabled]}>
              <Text style={s.label}>+1 min</Text>
            </TouchableOpacity>
          </View>
          {!!session.plan.running?.progressionNote && <Text style={s.muted}>{session.plan.running.progressionNote}</Text>}
          {!watchLeads && <>
            {Platform.OS === 'ios' && <WorkoutButton title="Use Apple Watch" disabled={busy} onPress={() => void startWatch()} />}
            <Text style={s.muted}>{watchMessage || 'Keep this screen open for phone voice guidance, with Silent Mode off. Use your Watch for guidance while the phone is locked.'}</Text>
          </>}
          {!age && <Text style={s.muted}>Add your age to My Profile to calculate heart-rate zones.</Text>}
          <View style={{ flex: 1 }} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={control.phase === 'run' ? 'Start walking and recovery now' : 'Start running now'}
            onPress={() => void change(control.phase === 'run' ? 'walk' : 'run')}
            style={[s.button, s.primary, { minHeight: 58, flexDirection: 'row', gap: 10 }]}>
            <Text style={[s.primaryText, { color: '#FFFFFF' }]}>{control.phase === 'run' ? 'Walk / Recover' : 'Run'}</Text>
            <Ionicons accessible={false} name="arrow-forward" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </> : <>
          <Text style={s.heading}>Run completed</Text>
          {!session.runningFeedback && <WorkoutButton title="Add run feedback" onPress={() => setFeedbackDismissed(false)} />}
          <Modal visible={!session.runningFeedback && !feedbackDismissed} transparent animationType="slide" onRequestClose={() => setFeedbackDismissed(true)}>
          <View style={styles.modalBackdrop}><ScrollView style={styles.modalScroll} contentContainerStyle={[s.card, { paddingBottom: insets.bottom + 20 }]}>
            <Text style={s.heading}>How did it feel?</Text>
            <Choice<RunningFeedback['effort'] | ''> value={effort} onChange={setEffort} options={[{ value: 'easy', label: 'Easy' }, { value: 'manageable', label: 'Manageable' }, { value: 'hard', label: 'Hard' }]} />
            <Text style={s.label}>Any pain during or after your run?</Text>
            <Choice<'yes' | 'no' | ''> value={pain} onChange={setPain} options={[{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }]} />
            <Text style={s.label}>Did you need extra recovery?</Text>
            <Choice<'yes' | 'no' | ''> value={extraRecovery} onChange={setExtraRecovery} options={[{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }]} />
            {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
            <WorkoutButton title="Save feedback" primary disabled={busy || !effort || !pain || !extraRecovery} onPress={() => void feedback()} />
            <WorkoutButton title="Later" disabled={busy} onPress={() => setFeedbackDismissed(true)} />
            <Text style={s.muted}>You can leave feedback later from workout history. Progression waits for complete feedback.</Text>
          </ScrollView></View></Modal>
          {session.runningFeedback && <Text style={s.muted}>Feedback saved. {session.runningFeedback.pain || session.runningFeedback.effort === 'hard' || session.runningFeedback.extraRecovery ? 'No automatic increase based on this session.' : 'Future targets also depend on your recent sessions and feedback.'}</Text>}
          <RunningSummary session={session} />
          <WorkoutButton title="Back to my schedule" onPress={() => router.dismissTo('/screens/WorkoutPlannerScreen')} />
        </>}
      </>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  headerItem: { flex: 1, minWidth: 0, minHeight: 60, paddingHorizontal: 6, paddingVertical: 6, gap: 3 },
  headerLabel: { fontSize: 13, textAlign: 'center' },
  elapsed: { fontSize: 18, fontVariant: ['tabular-nums'], textAlign: 'center' },
  hero: { borderRadius: 6, overflow: 'hidden', backgroundColor: Colors.surface },
  heart: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 9,
    paddingHorizontal: 14, paddingVertical: 9, minHeight: 64, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.82)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)' },
  heartText: { color: '#FFF', fontSize: 40, lineHeight: 46, fontWeight: '800', fontVariant: ['tabular-nums'], fontFamily: Typography.fontFamily },
  timerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timerButton: { minWidth: 72, minHeight: 48, paddingHorizontal: 8 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009', padding: 12 },
  modalScroll: { maxHeight: '85%', flexGrow: 0 },
});
