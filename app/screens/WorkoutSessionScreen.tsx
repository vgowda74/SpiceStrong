import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, usePreventRemove } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { WorkoutButton, workoutStyles } from '@/components/workouts/WorkoutUi';
import { WorkoutVoiceLogger } from '@/components/workouts/WorkoutVoiceLogger';
import { WorkoutSetWheelPicker } from '@/components/workouts/WorkoutSetWheelPicker';
import { WorkoutSetVoiceDraft } from '@/components/workouts/WorkoutSetVoiceDraft';
import { WorkoutVideoReference } from '@/components/workouts/WorkoutVideoReference';
import { WorkoutInlineVideo } from '@/components/workouts/WorkoutInlineVideo';
import { MoveKitDemoVideo } from '@/components/workouts/MoveKitDemoVideo';
import { WorkoutExerciseFormGuide } from '@/components/workouts/WorkoutExerciseFormGuide';
import { getExerciseFormCoaching } from '@/src/workouts/formCoaching';
import { useWorkoutFormNarration } from '@/hooks/useWorkoutFormNarration';
import { useWorkoutProgressionNarration } from '@/hooks/useWorkoutProgressionNarration';
import { useWorkoutSetReminder } from '@/hooks/useWorkoutSetReminder';
import { prefetchWorkoutCoachingAudio } from '@/src/workouts/workoutCoachingAudio';
import coachingShared from '@/src/workouts/coachingShared.json';
import { guidedMovementLabel, useGuidedRoutinePlayback, type GuidedMovementPosition } from '@/hooks/useGuidedRoutinePlayback';
import { advanceGuidedMovement, getGuidedMovementSeconds, skipGuidedMovement } from '@/src/workouts/guidedRoutineSession';
import { getMoveKitMedia, MOVEKIT_VIDEO_BACKGROUND } from '@/src/workouts/moveKitMedia';
import { MuscleFocusIcon } from '@/components/workouts/MuscleFocusIcon';
import { DetailedMuscleOverview } from '@/components/workouts/DetailedMuscleOverview';
import { WorkoutExerciseThumbnail } from '@/components/workouts/WorkoutExerciseThumbnail';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';
import { WorkoutSessionExerciseEditor } from '@/components/workouts/WorkoutSessionExerciseEditor';
import { WorkoutSwapPicker } from '@/components/workouts/WorkoutSwapPicker';
import { canSwapCurrentSessionExercise, swapCurrentSessionExercise, type SessionSwapPosition } from '@/src/workouts/sessionSwaps';
import type { ExerciseSwapTargets } from '@/src/workouts/swaps';
import SessionKeepAwake from '@/components/SessionKeepAwake';
import { clock, isWorkoutExerciseComplete, localDay, logSet, newId, readNumber, secondsLeft, sessionTotals } from '@/src/workouts/domain';
import { assertCooldownEntry, canStartCooldown, canStartSessionExercise, COOLDOWN_LOCK_MESSAGE,
  isSessionExerciseComplete, isStrengthExerciseComplete, nextSessionExerciseIndex } from '@/src/workouts/sessionStages';
import type { PlannedSet, SetValues, WorkoutExercise, WorkoutSession, WorkoutVoiceDraft } from '@/src/workouts/types';
import { hasProgressionOpportunity } from '@/src/workouts/progression';
import { exerciseTracksWeight, exerciseUsesTimedSets } from '@/src/workouts/setRules';
import { discardActiveWorkout, finishWorkout, getActiveWorkout, getWorkoutHistory, getWorkoutPlan, getWorkoutSession, persistWorkout } from '@/services/workoutPlannerService';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import { getFitnessProfile } from '@/services/fitnessProfileService';
import { workoutVideoEmbedUrl } from '@/services/workoutVideoPreview';
import { interpretWorkoutNote, interpretPlannedWorkoutNote } from '@/services/workoutVoiceService';
import { chooseWorkoutMusic } from '@/services/workoutMusicService';
import { publishWatchWorkoutExerciseImage } from '@/services/watchWorkoutImageService';
import { acknowledgeWatchWorkoutCommand, pendingWatchWorkoutCommands, publishWatchWorkoutSnapshot, requestWatchWorkoutStart, transcribeWatchSetAudio, watchWorkoutAvailable, type WatchWorkoutCommand } from '@/services/watchWorkoutService';
import { syncCompletedWatchWorkoutHealthSummary, watchWorkoutHealthMetrics } from '@/services/watchWorkoutHealthService';
import { getMoveKitVideoSource } from '@/services/moveKitVideoService';

const SLIDESHOW_TEXT = '#20262C';
const SLIDESHOW_MUTED = '#59626A';

function completedSetIdsFor(session: WorkoutSession, exerciseId: string): Set<string> {
  return new Set([
    ...(session.completedSets ?? []).filter(row => row.exerciseId === exerciseId).map(row => row.setId),
    ...session.results.filter(row => row.exerciseId === exerciseId).map(row => row.setId),
  ]);
}

function exerciseAwaitsLog(session: WorkoutSession, exercise: WorkoutExercise): boolean {
  if (exercise.stage !== 'strength' || !exercise.sets.length || isStrengthExerciseComplete(session, exercise)) return false;
  const completed = completedSetIdsFor(session, exercise.id);
  return exercise.sets.every(set => completed.has(set.id));
}

function setRestSeconds(exercise: WorkoutExercise, index: number): number {
  const value = exercise.sets[index]?.restSeconds ?? exercise.restSeconds;
  return Number.isFinite(value) ? Math.min(3600, Math.max(0, value)) : 45;
}

function timedSet(exercise: WorkoutExercise, set: PlannedSet): boolean {
  return exerciseUsesTimedSets(exercise) || set.seconds !== null && set.reps === null;
}

/** Each unlogged set starts from the last actual set of this exercise. */
function prefillSetValues(session: WorkoutSession, exercise: WorkoutExercise, set: PlannedSet): SetValues {
  const actual = session.results.find(row => row.exerciseId === exercise.id && row.setId === set.id);
  if (actual) return { reps: actual.reps, seconds: actual.seconds, weight: actual.weight, unit: actual.unit, basis: actual.basis };
  const previous = session.results.filter(row => row.exerciseId === exercise.id).slice(-1)[0];
  const load = previous?.weight !== null && previous?.weight !== undefined ? previous : set;
  const timed = timedSet(exercise, set);
  const weighted = exerciseTracksWeight(exercise);
  return { reps: timed ? null : previous?.reps ?? set.reps ?? null,
    seconds: timed ? previous?.seconds ?? set.seconds ?? null : null,
    weight: weighted ? load.weight : null, unit: load.unit, basis: weighted ? load.basis : 'bodyweight' };
}

function withCompletedSet(current: WorkoutSession, exerciseId: string, setId: string, values: SetValues, source: 'manual' | 'voice'): WorkoutSession {
  const exercise = current.plan.exercises[current.exerciseIndex];
  const set = exercise?.sets[current.setIndex];
  if (current.status !== 'active' || exercise?.id !== exerciseId || set?.id !== setId || exercise.stage !== 'strength') {
    throw new Error('This set has changed. Close the entry and reopen the current set.');
  }
  if (current.results.some(row => row.exerciseId === exerciseId && row.setId === setId)) throw new Error('This set is already saved. Close the entry to continue.');
  if (secondsLeft(current.restUntil, current.restPausedSeconds) > 0) throw new Error('Finish or skip rest before saving the next set.');
  const timed = timedSet(exercise, set);
  const weighted = exerciseTracksWeight(exercise);
  let next = logSet(current, exerciseId, setId, { ...values,
    reps: timed ? null : values.reps, seconds: timed ? values.seconds : null,
    weight: weighted ? values.weight : null, basis: weighted ? values.basis : 'bodyweight' }, source);
  const completedAt = next.results.find(row => row.exerciseId === exerciseId && row.setId === setId)!.completedAt;
  next = { ...next, completedSets: [...(next.completedSets ?? []).filter(row => row.exerciseId !== exerciseId || row.setId !== setId),
    { exerciseId, setId, completedAt }] };
  const exerciseDone = exercise.sets.every(item => next.results.some(row => row.exerciseId === exerciseId && row.setId === item.id));
  if (exerciseDone) next = { ...next, completedExercises: [...(next.completedExercises ?? []).filter(row => row.exerciseId !== exerciseId), { exerciseId, completedAt }] };
  const exerciseIndex = exerciseDone ? nextSessionExerciseIndex(next) : current.exerciseIndex;
  const nextExercise = exerciseIndex >= 0 ? next.plan.exercises[exerciseIndex] : undefined;
  const setIndex = nextExercise?.stage === 'strength'
    ? Math.max(0, nextExercise.sets.findIndex(item => !next.results.some(row => row.exerciseId === nextExercise.id && row.setId === item.id))) : 0;
  const rest = nextExercise ? setRestSeconds(exercise, current.setIndex) : 0;
  return { ...next, exerciseIndex: exerciseIndex >= 0 ? exerciseIndex : next.plan.exercises.length, setIndex,
    restUntil: rest > 0 ? Date.now() + rest * 1000 : null, restPausedSeconds: null };
}

type SetEntry = SetValues & { sessionId: string; exerciseId: string; setId: string; setNumber: number; timed: boolean; source: 'manual' | 'voice' };

export default function WorkoutSessionScreen() {
  const { id, planId } = useLocalSearchParams<{ id?: string; planId?: string }>();
  const { session } = useAuth(); const owner = session?.user.id;
  return <WorkoutSessionContent key={`${owner ?? 'signed-out'}:${id ?? ''}`} owner={owner} id={id} planId={planId} />;
}

function WorkoutSessionContent({ owner, id, planId }: { owner: string | undefined; id: string | undefined; planId?: string }) {
  const router = useRouter(); const navigation = useNavigation(); const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);
  const watchFocused = useRef(focused); watchFocused.current = focused;
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const landscape = screenWidth > screenHeight;
  const landscapePanelWidth = Math.min(340, Math.max(240, screenWidth * 0.36));
  const [workoutViewportHeight, setWorkoutViewportHeight] = useState(0);
  const [pagerAtCurrentExercise, setPagerAtCurrentExercise] = useState(false);
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [history, setHistory] = useState<WorkoutSession[]>([]);
  const [showExerciseList, setShowExerciseList] = useState(false);
  const [showLeaveConfirmation, setShowLeaveConfirmation] = useState(false);
  const [formGuideExerciseId, setFormGuideExerciseId] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceReplayAttempts, setVoiceReplayAttempts] = useState<Record<string, number>>({});
  const [videoReadyKey, setVideoReadyKey] = useState<string | null>(null);
  const [inlineVideoKey, setInlineVideoKey] = useState<string | null>(null);
  const inlineMoveKitKey = useRef<string | null>(null);
  const [moveKitSuppressedKey, setMoveKitSuppressedKey] = useState<string | null>(null);
  const [addExerciseRequest, setAddExerciseRequest] = useState<{ stage: 'warmup' | 'strength'; muscle?: string; exercise?: WorkoutExercise } | null>(null);
  const [swapTarget, setSwapTarget] = useState<SessionSwapPosition | null>(null);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [loggingId, setLoggingId] = useState<string | null>(null);
  const [setEntry, setSetEntry] = useState<SetEntry | null>(null);
  const [setEntryError, setSetEntryError] = useState('');
  const [timedSecondsText, setTimedSecondsText] = useState('');
  const [timedWeightText, setTimedWeightText] = useState('');
  const [setVoicePhase, setSetVoicePhase] = useState<'none' | 'waiting' | 'open' | 'returning'>('none');
  const setVoicePhaseRef = useRef(setVoicePhase); setVoicePhaseRef.current = setVoicePhase;
  const setEntrySaving = useRef(false);
  const [profileAge, setProfileAge] = useState<number | null>(null);
  const [watchInstalled, setWatchInstalled] = useState(false);
  const [watchNeedsManualOpen, setWatchNeedsManualOpen] = useState(false);
  const [liveHeartRate, setLiveHeartRate] = useState<{ bpm: number; capturedAt: number } | null>(null);
  const [watchActionReceipt, setWatchActionReceipt] = useState<{ id: string; error?: string;
    setDraft?: { exerciseId: string; setId: string; reps: number | null; seconds: number | null; weight: number | null } } | null>(null);
  const [watchVoiceReview, setWatchVoiceReview] = useState<{ id: string; exerciseId: string; transcript: string; rows: WorkoutVoiceDraft[] } | null>(null);
  const [finishedSession, setFinishedSession] = useState<WorkoutSession | null>(null);
  const wasResting = useRef(false);
  const [retry, setRetry] = useState(0); const [, tick] = useState(0);
  const pager = useRef<ScrollView | null>(null);
  const pagerOffset = useRef(0);
  const pagerHasLayout = useRef(false);
  const pagerDragging = useRef(false);
  const pagerScrollTarget = useRef<number | null>(null);
  const trackPagerOffset = useCallback((offset: number) => {
    pagerOffset.current = offset;
    if (pagerScrollTarget.current !== null && Math.abs(offset - pagerScrollTarget.current) < 1) pagerScrollTarget.current = null;
    setPagerAtCurrentExercise(pagerHasLayout.current && !pagerDragging.current
      && pagerScrollTarget.current === null && Math.abs(offset) < 1);
  }, []);
  const scrollPagerTo = useCallback((page: number, animated: boolean) => {
    // A render-page key is not visibility: stop the native player before moving it offscreen.
    setPagerAtCurrentExercise(false);
    pagerDragging.current = false;
    const target = screenWidth * page;
    pagerScrollTarget.current = target;
    requestAnimationFrame(() => {
      if (pagerScrollTarget.current !== target) return;
      pager.current?.scrollTo({ x: target, animated });
      // A same-position scroll emits no native event to restore visibility.
      if (Math.abs(pagerOffset.current - target) < 1) trackPagerOffset(pagerOffset.current);
    });
  }, [screenWidth, trackPagerOffset]);
  const alive = useRef(true); const locked = useRef(false); const allowLeave = useRef(false);
  const watchProcessing = useRef(false); const watchReviewRef = useRef<typeof watchVoiceReview>(null);
  const watchMovementControl = useRef<((action: 'pauseMovement' | 'resumeMovement' | 'skipMovement', exerciseId: string) => Promise<void>) | null>(null);
  const watchStartRequested = useRef<string | null>(null);
  const sessionRef = useRef<WorkoutSession | null>(null);
  sessionRef.current = session;
  watchReviewRef.current = watchVoiceReview;
  usePreventRemove(busy, ({ data }) => {
    if (allowLeave.current) navigation.dispatch(data.action);
    else Alert.alert('Saving workout', 'Please wait until your latest change is saved.');
  });
  useEffect(() => {
    let current = true; alive.current = true; setLoading(true); setError('');
    if (!owner) { setLoading(false); setError('Sign in to resume your workout.'); return; }
    // Progression suggestions are supplemental; a full history download must
    // never delay restoring the authoritative session and its paused timers.
    void getWorkoutHistory(owner).then(pastSessions => { if (current) setHistory(pastSessions); })
      .catch(() => { if (current) setHistory([]); });
    // The planner already knows the plan ID. Fetch both records concurrently,
    // but trust the restored session's plan ID if another edit changed it.
    void Promise.all([
      id ? getWorkoutSession(owner, id) : getActiveWorkout(owner),
      planId ? getWorkoutPlan(owner, planId) : Promise.resolve(null),
    ]).then(async ([loadedSession, prefetchedPlan]) => {
      let value = loadedSession;
      if (value?.status === 'active') {
        const latestPlan = planId === value.plan.id ? prefetchedPlan : await getWorkoutPlan(owner, value.plan.id);
        if (latestPlan) {
          const activeSession = value;
          value = { ...value, plan: { ...value.plan, exercises: value.plan.exercises.map(exercise => {
            const hasResults = activeSession.results.some(row => row.exerciseId === exercise.id)
              || activeSession.completedExercises?.some(item => item.exerciseId === exercise.id)
              || activeSession.completedSets?.some(item => item.exerciseId === exercise.id);
            const latest = latestPlan.exercises.find(item => item.id === exercise.id
              && item.libraryId === exercise.libraryId && item.equipment === exercise.equipment && item.stage === exercise.stage);
            if (!latest) return exercise;
            return { ...exercise, video: latest.video,
              ...(!hasResults ? { sets: latest.sets.map(set => ({ ...set })), restSeconds: latest.restSeconds } : {}) };
          }) } };
        }
        const firstUnfinishedIndex = nextSessionExerciseIndex(value);
        if (firstUnfinishedIndex >= 0) {
          const nextExercise = value.plan.exercises[firstUnfinishedIndex];
          const completedSetIds = completedSetIdsFor(value, nextExercise.id);
          const firstUncompletedSet = nextExercise.stage === 'strength'
            ? nextExercise.sets.findIndex(set => !completedSetIds.has(set.id))
            : -1;
          const awaitingLog = exerciseAwaitsLog(value, nextExercise);
          value = { ...value, exerciseIndex: firstUnfinishedIndex,
            setIndex: awaitingLog ? nextExercise.sets.length - 1 : firstUncompletedSet >= 0 ? firstUncompletedSet : 0 };
          if (awaitingLog) setLoggingId(nextExercise.id);
        } else {
          value = { ...value, exerciseIndex: value.plan.exercises.length, setIndex: 0,
            restUntil: null, restPausedSeconds: null };
        }
        // An old wall-clock deadline must never count time while the app was
        // closed. A saved pause resumes its remaining time; an interrupted run
        // conservatively resumes the full current movement after a tap.
        const currentMovement = value.plan.exercises[value.exerciseIndex];
        const movementSeconds = currentMovement ? getGuidedMovementSeconds(currentMovement) : null;
        const savedMovementSeconds = value.movementPausedSeconds;
        const resumeSeconds = movementSeconds !== null && typeof savedMovementSeconds === 'number'
          && Number.isInteger(savedMovementSeconds) && savedMovementSeconds > 0
          ? Math.min(savedMovementSeconds, movementSeconds) : movementSeconds;
        value = { ...value, movementUntil: null,
          movementPausedSeconds: movementSeconds !== null && value.movementExerciseId === currentMovement?.id
            ? resumeSeconds : null,
          movementExerciseId: movementSeconds !== null && value.movementExerciseId === currentMovement?.id ? currentMovement?.id ?? null : null };
        if (loadedSession && ((loadedSession.movementUntil ?? null) !== value.movementUntil
          || (loadedSession.movementPausedSeconds ?? null) !== value.movementPausedSeconds
          || (loadedSession.movementExerciseId ?? null) !== value.movementExerciseId
          || loadedSession.exerciseIndex !== value.exerciseIndex || loadedSession.setIndex !== value.setIndex
          || loadedSession.restUntil !== value.restUntil || loadedSession.restPausedSeconds !== value.restPausedSeconds)) {
          if (!current) return;
          await persistWorkout(owner, value);
        }
      }
      if (!current) return;
      if (!value) setError('No active workout was found.');
      else if (value.status === 'completed') router.replace({ pathname: '/screens/WorkoutHistoryScreen', params: { id: value.id } } as Href);
      else if (value.status === 'incomplete') setError('This workout is incomplete because its day has passed. It can’t be resumed.');
      else setSession(value);
    }).catch(failure => { if (current) setError(failure instanceof Error ? failure.message : 'Could not load this workout.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; alive.current = false; };
  }, [owner, id, planId, retry]);
  useEffect(() => {
    if (!owner || !session || session.status !== 'active') return;
    const expireIfDayPassed = () => {
      if (localDay(session.startedAt) === localDay(new Date().toISOString())) return;
      void getActiveWorkout(owner).finally(() => {
        if (!alive.current) return;
        setSession(null);
        setError('This workout is incomplete because its day has passed. It can’t be resumed.');
      });
    };
    expireIfDayPassed();
    const timer = setInterval(expireIfDayPassed, 30_000);
    return () => clearInterval(timer);
  }, [owner, session?.id, session?.startedAt, session?.status]);
  useEffect(() => {
    const timer = setInterval(() => tick(value => value + 1), 1000);
    const listener = AppState.addEventListener('change', state => { setAppState(state); tick(value => value + 1); });
    return () => { clearInterval(timer); listener.remove(); };
  }, []);
  useEffect(() => {
    let current = true;
    if (owner) void getFitnessProfile().then(profile => {
      if (current) setProfileAge(profile?.age ?? null);
    }).catch(() => { if (current) setProfileAge(null); });
    return () => { current = false; };
  }, [owner]);
  useEffect(() => {
    let current = true;
    void watchWorkoutAvailable().then(status => { if (current) setWatchInstalled(status.paired && status.installed); })
      .catch(() => { if (current) setWatchInstalled(false); });
    return () => { current = false; };
  }, []);
  useEffect(() => { setLiveHeartRate(null); }, [session?.id]);
  const save = async (next: WorkoutSession, finishing = false, expectedSet?: { exerciseId: string; setId: string }, allowPartial = false,
    expectedMovement?: GuidedMovementPosition, expectedSwap?: SessionSwapPosition & {
      templateId: string; selectedEquipment: readonly string[]; reviewedTargets: ExerciseSwapTargets;
    }) => {
    if (!owner || locked.current || !alive.current) throw new Error('Please wait for the current save.');
    locked.current = true; if (!expectedMovement) setBusy(true); setError('');
    try {
      const active = await getActiveWorkout(owner);
      if (!active || active.id !== next.id) throw new Error('This workout is no longer active. Return to the planner to see your latest session.');
      if (expectedSwap) {
        try { next = swapCurrentSessionExercise(active, expectedSwap, expectedSwap.templateId, expectedSwap.selectedEquipment, expectedSwap.reviewedTargets); }
        catch (failure) { if (alive.current) { sessionRef.current = active; setSession(active); } throw failure; }
      }
      if (expectedMovement && !expectedMovement.isCurrent()) return;
      if (expectedSet && (active.plan.exercises[active.exerciseIndex]?.id !== expectedSet.exerciseId
        || active.plan.exercises[active.exerciseIndex]?.sets[active.setIndex]?.id !== expectedSet.setId
        || active.results.some(row => row.exerciseId === expectedSet.exerciseId && row.setId === expectedSet.setId))) {
        if (alive.current) { sessionRef.current = active; setSession(active); }
        throw new Error('This set was updated elsewhere. Close the entry to continue with the latest workout.');
      }
      if (expectedSet && secondsLeft(active.restUntil, active.restPausedSeconds) > 0) throw new Error('Finish or skip rest before saving the next set.');
      if (expectedMovement) {
        const currentMovement = active.plan.exercises[active.exerciseIndex];
        if (!currentMovement || active.id !== expectedMovement.sessionId || currentMovement.id !== expectedMovement.exerciseId
          || (active.movementExerciseId ?? null) !== expectedMovement.movementExerciseId
          || (active.movementUntil ?? null) !== expectedMovement.until || (active.movementPausedSeconds ?? null) !== expectedMovement.paused
          || isWorkoutExerciseComplete(active, currentMovement)) {
          if (alive.current) { sessionRef.current = active; setSession(active); }
          throw new Error('Movement progress changed. Resume the current movement to continue.');
        }
        if (expectedMovement.action === 'skip') {
          // Recompute the next unfinished movement from the latest plan and
          // Watch markers instead of advancing a stale phone snapshot.
          next = skipGuidedMovement(active, currentMovement.id);
          if (next === active) throw new Error('This movement can no longer be skipped. Resume the latest workout.');
        } else if (isWorkoutExerciseComplete(next, currentMovement)) {
          next = advanceGuidedMovement(active, currentMovement.id);
          if (next === active) throw new Error('Movement progress changed. Resume the current movement to continue.');
        }
        // Timing never overwrites sets, notes, or HealthKit updates arriving
        // from the Watch while the phone was waiting for storage.
        next = { ...active, ...next, plan: active.plan, results: active.results, notes: active.notes,
          completedSets: active.completedSets, healthMetrics: active.healthMetrics,
          completedExercises: [...new Map([...(active.completedExercises ?? []), ...(next.completedExercises ?? [])]
            .map(item => [item.exerciseId, item] as const)).values()] };
      }
      const cooldownIds = new Set(next.plan.exercises.filter(exercise => exercise.stage === 'cooldown').map(exercise => exercise.id));
      const newCooldownProgress = next.results.some(row => cooldownIds.has(row.exerciseId)
        && !active.results.some(before => before.exerciseId === row.exerciseId && before.setId === row.setId && before.completedAt === row.completedAt))
        || next.completedExercises?.some(row => cooldownIds.has(row.exerciseId)
          && !active.completedExercises?.some(before => before.exerciseId === row.exerciseId && before.completedAt === row.completedAt));
      if (!finishing && (next.plan.exercises[next.exerciseIndex]?.stage === 'cooldown' || newCooldownProgress)) {
        assertCooldownEntry(next);
        // A newly added/set-updated strength exercise from another controller
        // must not be lost when this phone tries to enter cooldown.
        if (!canStartCooldown(next) || !canStartCooldown({ ...next, plan: active.plan })) {
          if (alive.current) { sessionRef.current = active; setSession(active); }
          throw new Error(COOLDOWN_LOCK_MESSAGE);
        }
      }
      if (!alive.current) return;
      if (finishing) {
        const finished = await finishWorkout(owner, allowPartial ? active : next, { allowPartial });
        if (alive.current) {
          allowLeave.current = true;
          sessionRef.current = finished;
          setSession(finished);
          if (!allowPartial) setFinishedSession(finished);
        }
      } else {
        if (expectedMovement && !expectedMovement.isCurrent()) return;
        await persistWorkout(owner, next);
        if (alive.current) { sessionRef.current = next; setSession(next); }
      }
    } finally { locked.current = false; if (alive.current && !expectedMovement) setBusy(false); }
  };
  const perform = async (action: () => Promise<void>) => {
    if (locked.current) return;
    try { await action(); }
    catch (failure) { if (alive.current) setError(failure instanceof Error ? failure.message : 'Could not save this change. Please try again.'); }
  };
  const isComplete = (exercise: WorkoutExercise) => !!session && isSessionExerciseComplete(session, exercise);
  const isSkipped = (exercise: WorkoutExercise) => !!session?.completedExercises?.some(item => item.exerciseId === exercise.id && item.skipped === true);
  const resumeAtExercise = (exercise: WorkoutExercise) => {
    if (!session) return;
    if (!canStartSessionExercise(session, exercise)) { setError(COOLDOWN_LOCK_MESSAGE); return; }
    const exerciseIndex = session.plan.exercises.findIndex(item => item.id === exercise.id);
    const completedSetIds = completedSetIdsFor(session, exercise.id);
    const firstUncompletedSet = exercise.stage === 'strength'
      ? exercise.sets.findIndex(set => !completedSetIds.has(set.id))
      : -1;
    const awaitingLog = exerciseAwaitsLog(session, exercise);
    void perform(async () => {
      await save({ ...session, exerciseIndex,
        ...(session.plan.customTemplate ? { templateSlideIndex: Math.max(0, blankSlides.findIndex(slide => slide.exercise?.id === exercise.id)) } : {}),
        setIndex: awaitingLog ? exercise.sets.length - 1 : firstUncompletedSet >= 0 ? firstUncompletedSet : 0,
        restUntil: null, restPausedSeconds: null, movementUntil: null, movementPausedSeconds: null, movementExerciseId: null });
      if (awaitingLog && alive.current) setLoggingId(exercise.id);
    });
  };
  const completeActivity = (exercise: WorkoutExercise) => {
    if (!session || session.status !== 'active' || isComplete(exercise)) return;
    if (!canStartSessionExercise(session, exercise)) { setError(COOLDOWN_LOCK_MESSAGE); return; }
    if (getGuidedMovementSeconds(exercise) !== null) return;
    setLoggingId(exercise.id);
  };
  const completeSet = (exercise: WorkoutExercise) => {
    const current = sessionRef.current;
    if (!current || current.status !== 'active' || locked.current || setEntrySaving.current) return;
    const activeExercise = current.plan.exercises[current.exerciseIndex];
    const planned = activeExercise?.sets[current.setIndex];
    if (!planned || activeExercise.id !== exercise.id) return;
    // Old Watch versions collect completion markers first and still need their
    // final phone review. New phone sets are saved individually instead.
    if (exerciseAwaitsLog(current, exercise)) { setLoggingId(exercise.id); return; }
    if (secondsLeft(current.restUntil, current.restPausedSeconds) > 0) return;
    setSetEntryError(''); setSetVoicePhase('none');
    const initial = prefillSetValues(current, activeExercise, planned);
    setTimedSecondsText(initial.seconds !== null ? String(initial.seconds) : '');
    setTimedWeightText(initial.weight !== null ? String(initial.weight) : '');
    setSetEntry({ ...initial, sessionId: current.id,
      exerciseId: exercise.id, setId: planned.id, setNumber: current.setIndex + 1,
      timed: timedSet(activeExercise, planned), source: 'manual' });
  };
  const closeSetEntry = () => {
    if (setEntrySaving.current || locked.current) return;
    setSetEntry(null); setSetEntryError(''); setSetVoicePhase('none');
  };
  const commitSet = async (position: { sessionId: string; exerciseId: string; setId: string }, values: SetValues, source: 'manual' | 'voice') => {
    const current = sessionRef.current;
    if (!current || current.id !== position.sessionId) throw new Error('This workout has changed. Reopen your current set.');
    const next = withCompletedSet(current, position.exerciseId, position.setId, values, source);
    await save(next, false, position);
  };
  const saveSetEntry = async (values?: { reps: number; weight: number | null; unit: 'lb' | 'kg' }) => {
    if (!setEntry || setEntrySaving.current) return;
    setEntrySaving.current = true; setSetEntryError('');
    try {
      await commitSet(setEntry, values ? { ...setEntry, ...values, seconds: null } : setEntry, setEntry.source);
      if (alive.current) { setSetEntry(null); setSetVoicePhase('none'); }
    } catch (failure) {
      if (alive.current) setSetEntryError(failure instanceof Error ? failure.message : 'Could not save this set. Please try again.');
      throw failure;
    } finally { setEntrySaving.current = false; }
  };
  const requestSetVoice = (values?: { reps: number; weight: number | null; unit: 'lb' | 'kg' }) => {
    if (!setEntry || setEntrySaving.current || locked.current) return;
    if (values) setSetEntry(previous => previous ? { ...previous, ...values } : previous);
    setSetEntryError('');
    setSetVoicePhase(Platform.OS === 'ios' ? 'waiting' : 'open');
  };
  const setEntryDismissed = () => {
    if (setVoicePhaseRef.current === 'waiting') setSetVoicePhase('open');
  };
  const closeSetVoice = () => setSetVoicePhase(Platform.OS === 'ios' ? 'returning' : 'none');
  const setVoiceDismissed = () => {
    if (setVoicePhaseRef.current === 'returning') setSetVoicePhase('none');
  };
  const applySetVoice = (next: PlannedSet) => {
    if (!setEntry || next.id !== setEntry.setId) return;
    if (setEntry.timed ? next.seconds === null || next.reps !== null : next.reps === null || next.seconds !== null) {
      throw new Error(setEntry.timed ? `Describe the hold duration in seconds for Set ${setEntry.setNumber}.` : `Describe repetitions for Set ${setEntry.setNumber}.`);
    }
    setSetEntry(previous => previous ? { ...previous, reps: next.reps, seconds: next.seconds,
      weight: next.weight, unit: next.unit, basis: next.basis, source: 'voice' } : previous);
    setTimedSecondsText(next.seconds !== null ? String(next.seconds) : '');
    setTimedWeightText(next.weight !== null ? String(next.weight) : '');
  };
  const changeTimedUnit = (unit: 'lb' | 'kg') => {
    if (!setEntry || setEntry.unit === unit) return;
    const weight = setEntry.weight !== null && Number.isFinite(setEntry.weight)
      ? Math.round((unit === 'kg' ? setEntry.weight / 2.2046226218487757 : setEntry.weight * 2.2046226218487757) * 1000) / 1000 : setEntry.weight;
    setSetEntry({ ...setEntry, unit, weight });
    setTimedWeightText(weight !== null ? String(weight) : '');
  };
  const skipRest = () => {
    if (!session) return;
    void perform(() => save({ ...session, restUntil: null, restPausedSeconds: null }));
  };
  const toggleRestPause = () => {
    if (!session) return;
    if (session.restPausedSeconds !== null) {
      const remaining = secondsLeft(session.restUntil, session.restPausedSeconds);
      if (!remaining) { skipRest(); return; }
      void perform(() => save({ ...session, restUntil: Date.now() + remaining * 1000, restPausedSeconds: null }));
      return;
    }
    const remaining = secondsLeft(session.restUntil, null);
    if (!remaining) { skipRest(); return; }
    void perform(() => save({ ...session, restUntil: null, restPausedSeconds: remaining }));
  };
  const adjustRest = (amount: number) => {
    if (!session) return;
    const remaining = secondsLeft(session.restUntil, session.restPausedSeconds);
    if (remaining <= 0) return;
    const nextSeconds = Math.min(3600, Math.max(0, remaining + amount));
    if (!nextSeconds) { skipRest(); return; }
    const paused = session.restPausedSeconds !== null;
    void perform(() => save({ ...session, restUntil: paused ? null : Date.now() + nextSeconds * 1000, restPausedSeconds: paused ? nextSeconds : null }));
  };
  const confirmExercise = async (rows: WorkoutVoiceDraft[], transcript: string) => {
    if (!session || !loggingId || session.status !== 'active') throw new Error('Reopen your active workout before recording completion.');
    const index = session.plan.exercises.findIndex(exercise => exercise.id === loggingId);
    if (index < 0) throw new Error('This exercise is no longer in the workout.');
    let next: WorkoutSession = { ...session, plan: { ...session.plan,
      exercises: session.plan.exercises.map(exercise => ({ ...exercise, sets: [...exercise.sets] })) } };
    const exercise = next.plan.exercises[index];
    if (!canStartSessionExercise(next, exercise)) throw new Error(COOLDOWN_LOCK_MESSAGE);
    if (getGuidedMovementSeconds(exercise) !== null) throw new Error('This guided movement advances automatically.');
    const last = rows.length ? Math.max(...rows.map(row => row.setNumber)) : 0;
    while (exercise.sets.length < last) exercise.sets.push({ id: newId(), reps: null, seconds: null,
      weight: null, unit: 'lb', basis: 'unspecified', addedDuringSession: true });
    for (const row of rows) {
      next = logSet(next, exercise.id, exercise.sets[row.setNumber - 1].id,
        { ...row, unit: row.unit ?? 'lb' }, 'voice');
      // Commit each confirmed set separately so an interruption cannot lose
      // earlier rows from this exercise's log.
      await save(next);
    }
    const completedAt = new Date().toISOString();
    next = { ...next, completedExercises: [
      ...(next.completedExercises ?? []).filter(item => item.exerciseId !== exercise.id), { exerciseId: exercise.id, completedAt },
    ], notes: transcript.trim() ? [...next.notes, { exerciseId: exercise.id, transcript: transcript.trim(), recordedAt: completedAt }] : next.notes,
      completedSets: (next.completedSets ?? []).filter(item => item.exerciseId !== exercise.id) };
    const nextIndex = nextSessionExerciseIndex(next, index);
    next = { ...next, exerciseIndex: nextIndex >= 0 ? nextIndex : next.plan.exercises.length, setIndex: 0,
      restUntil: nextIndex >= 0 ? Date.now() + 45_000 : null, restPausedSeconds: null };
    await save(next);
  };
  const addSessionExercise = async (exercise: WorkoutExercise) => {
    if (!session || session.status !== 'active' || !session.plan.customTemplate) throw new Error('This workout cannot add activities during the session.');
    const original = addExerciseRequest?.exercise;
    const exercises = original ? session.plan.exercises.map(item => item.id === original.id ? exercise : item)
      : [...session.plan.exercises, exercise];
    await save({ ...session, plan: { ...session.plan, exercises },
      exerciseIndex: exercises.findIndex(item => item.id === exercise.id), setIndex: 0, restUntil: null, restPausedSeconds: null });
    if (alive.current) { setAddExerciseRequest(null); setShowExerciseList(false); }
  };
  const requestFinish = () => {
    if (!session || busy) return;
    const incomplete = session.plan.exercises.filter(exercise => !isComplete(exercise));
    if (!incomplete.length) {
      void perform(() => save(session, true));
      return;
    }
    const names = incomplete.slice(0, 5).map(exercise => `• ${exercise.name}`).join('\n');
    const more = incomplete.length > 5 ? `\n…and ${incomplete.length - 5} more` : '';
    Alert.alert('Some exercises are unfinished', `Still to log or complete:\n${names}${more}\n\nYour progress stays saved.`, [
      { text: 'Keep working', style: 'cancel', onPress: () => resumeAtExercise(incomplete[0]) },
      { text: 'Save and leave', onPress: () => void perform(async () => {
        await save(session);
        allowLeave.current = true;
        router.replace('/screens/WorkoutPlannerScreen' as Href);
      }) },
    ]);
  };
  const exitSession = async (discard: boolean) => {
    const current = sessionRef.current;
    if (!owner || !current || locked.current || setEntrySaving.current) return;
    if (watchProcessing.current) {
      setError('Syncing your Watch update. Please try leaving again in a moment.');
      return;
    }
    try {
      if (discard) {
        locked.current = true; setBusy(true); setError('');
        try {
          await discardActiveWorkout(owner, current.id);
          if (alive.current) { sessionRef.current = null; setSession(null); }
        } finally { locked.current = false; if (alive.current) setBusy(false); }
      } else {
        // End today's session with only the sets actually logged; unfinished
        // exercises are not converted into fabricated completions or results.
        await save(current, true, undefined, true);
        await publishWatchWorkoutSnapshot({ sessionId: current.id, status: 'completed', planName: current.plan.name });
      }
      if (!alive.current) return;
      allowLeave.current = true;
      if (router.canGoBack()) router.back();
      else router.replace('/screens/WorkoutPlannerScreen' as Href);
    } catch (failure) {
      if (alive.current) setError(failure instanceof Error ? failure.message : 'Could not leave this session. Please try again.');
    }
  };
  const requestLeaveSession = () => {
    if (busy || locked.current) return;
    if (!sessionRef.current) { router.back(); return; }
    setError('');
    setShowLeaveConfirmation(true);
  };
  const processWatchCommand = async (command: WatchWorkoutCommand) => {
    if (!owner) return false;
    // A previous workout's summary can arrive while another workout is open.
    // Save it to its own history record before checking the current session.
    if (command.type === 'healthSummary' || command.type === 'finish') {
      const result = await syncCompletedWatchWorkoutHealthSummary(owner, command);
      if (result.handled) {
        if (alive.current && result.session && result.session.id === sessionRef.current?.id) {
          sessionRef.current = result.session;
          setSession(result.session);
          setFinishedSession(result.session);
        }
        return true;
      }
    }
    const current = sessionRef.current;
    if (!current || current.status !== 'active' || command.sessionId !== current.id) {
      // Another screen may own a video workout's live reading. Leave foreign
      // readings and durable actions for their exact session to consume.
      return false;
    }
    if (command.type === 'heartRate') {
      const now = Date.now();
      if (typeof command.heartRate === 'number' && Number.isFinite(command.heartRate)
        && command.heartRate >= 20 && command.heartRate <= 300
        && typeof command.capturedAt === 'number' && Number.isFinite(command.capturedAt)
        && command.capturedAt <= now + 5000 && command.capturedAt >= now - 30_000) {
        const next = { bpm: Math.round(command.heartRate), capturedAt: command.capturedAt };
        // This is a transient sensor display, not a saved workout measurement.
        setLiveHeartRate(previous => !previous || next.capturedAt > previous.capturedAt ? next : previous);
      }
    } else if (command.type === 'pauseMovement' || command.type === 'resumeMovement' || command.type === 'skipMovement') {
      const exercise = current.plan.exercises[current.exerciseIndex];
      if (!exercise || exercise.id !== command.exerciseId || getGuidedMovementSeconds(exercise) === null
        || !watchMovementControl.current) throw new Error('This movement changed. Wait for the Watch to update.');
      await watchMovementControl.current(command.type, exercise.id);
    } else if (command.type === 'skipRest') {
      if (current.restUntil !== null || current.restPausedSeconds !== null) {
        await save({ ...current, restUntil: null, restPausedSeconds: null });
      }
    } else if (command.type === 'adjustRest') {
      if (command.restDeltaSeconds !== -15 && command.restDeltaSeconds !== 15) throw new Error('Choose a 15-second rest adjustment.');
      const remaining = secondsLeft(current.restUntil, current.restPausedSeconds);
      // A delayed adjustment must not create another rest period after it ended.
      if (remaining > 0) {
        const nextSeconds = Math.min(3600, Math.max(0, remaining + command.restDeltaSeconds));
        const paused = current.restPausedSeconds !== null;
        await save({ ...current,
          restUntil: nextSeconds > 0 && !paused ? Date.now() + nextSeconds * 1000 : null,
          restPausedSeconds: nextSeconds > 0 && paused ? nextSeconds : null });
      }
    } else if (command.type === 'completeSet') {
      const exercise = current.plan.exercises.find(item => item.id === command.exerciseId);
      if (!exercise || exercise.stage !== 'strength' || !command.setId) throw new Error('The Watch set no longer matches this workout.');
      const done = completedSetIdsFor(current, exercise.id);
      if (done.has(command.setId)) {
        await acknowledgeWatchWorkoutCommand(command.id);
        return;
      }
      if (current.plan.exercises[current.exerciseIndex]?.id !== exercise.id
        || exercise.sets[current.setIndex]?.id !== command.setId) throw new Error('This set has changed. Wait for the Watch to update.');
      if (secondsLeft(current.restUntil, current.restPausedSeconds) > 0) throw new Error('Finish or skip rest before completing the next set.');
      done.add(command.setId);
      const nextSetIndex = exercise.sets.findIndex(set => !done.has(set.id));
      const isLastSet = nextSetIndex < 0;
      const restSeconds = isLastSet ? 0 : setRestSeconds(exercise, current.setIndex);
      // Completion records progress only. Actual reps and load are entered once,
      // on the phone, after the exercise's final set.
      await save({ ...current,
        completedSets: [...(current.completedSets ?? []), { exerciseId: exercise.id, setId: command.setId, completedAt: new Date().toISOString() }],
        setIndex: isLastSet ? current.setIndex : nextSetIndex,
        restUntil: restSeconds > 0 ? Date.now() + restSeconds * 1000 : null, restPausedSeconds: null });
      if (isLastSet && alive.current) setLoggingId(exercise.id);
    } else if (command.type === 'logSet') {
      const exercise = current.plan.exercises.find(item => item.id === command.exerciseId);
      if (!exercise || !command.setId) throw new Error('The Watch set no longer matches this workout.');
      // The same Watch action can arrive over both immediate and background delivery.
      if (current.results.some(row => row.exerciseId === exercise.id && row.setId === command.setId)) {
        await acknowledgeWatchWorkoutCommand(command.id);
        return;
      }
      if (current.plan.exercises[current.exerciseIndex]?.id !== exercise.id
        || exercise.sets[current.setIndex]?.id !== command.setId) throw new Error('This set has changed. Wait for the Watch to update.');
      await commitSet({ sessionId: current.id, exerciseId: exercise.id, setId: command.setId }, {
        reps: typeof command.reps === 'number' && Number.isFinite(command.reps) ? command.reps : null,
        seconds: typeof command.seconds === 'number' && Number.isFinite(command.seconds) ? command.seconds : null,
        weight: typeof command.weight === 'number' && Number.isFinite(command.weight) ? command.weight : null,
        unit: command.unit ?? 'lb', basis: command.basis ?? 'unspecified',
      }, 'manual');
    } else if (command.type === 'completeActivity') {
      const exercise = current.plan.exercises.find(item => item.id === command.exerciseId);
      if (!exercise || exercise.stage === 'strength') throw new Error('This activity cannot be completed from the Watch action.');
      if (!canStartSessionExercise(current, exercise)) throw new Error(COOLDOWN_LOCK_MESSAGE);
      if (getGuidedMovementSeconds(exercise) !== null) throw new Error('This guided movement advances automatically. Pause or resume it on your iPhone.');
      if (isWorkoutExerciseComplete(current, exercise)) {
        await acknowledgeWatchWorkoutCommand(command.id);
        return;
      }
      if (current.plan.exercises[current.exerciseIndex]?.id !== exercise.id) throw new Error('This activity has changed. Wait for the Watch to update.');
      const completedAt = new Date().toISOString();
      const completedExercises = [...(current.completedExercises ?? []).filter(item => item.exerciseId !== exercise.id), { exerciseId: exercise.id, completedAt }];
      const nextIndex = nextSessionExerciseIndex({ ...current, completedExercises }, current.exerciseIndex);
      await save({ ...current, completedExercises,
        exerciseIndex: nextIndex >= 0 ? nextIndex : current.plan.exercises.length, setIndex: 0,
        restUntil: nextIndex >= 0 ? Date.now() + 45_000 : null, restPausedSeconds: null });
    } else if (command.type === 'healthSummary') {
      const metrics = watchWorkoutHealthMetrics(command);
      if (metrics) await save({ ...current, healthMetrics: { ...current.healthMetrics, ...metrics } });
    } else if (command.type === 'voiceNote') {
      const exercise = current.plan.exercises.find(item => item.id === command.exerciseId);
      if (!exercise) throw new Error('The Watch exercise changed. Try again.');
      if (getGuidedMovementSeconds(exercise) !== null) throw new Error('Guided warm-ups and cool-downs do not need set logging.');
      if (command.dictatingSet) {
        const set = exercise.sets[current.setIndex];
        if (exercise.stage !== 'strength' || current.plan.exercises[current.exerciseIndex]?.id !== exercise.id
          || !set || set.id !== command.setId) throw new Error('This set changed. Dictate the current set again.');
        const transcript = command.audioBase64 ? await transcribeWatchSetAudio(command.audioBase64) : command.transcript?.trim();
        if (!transcript) throw new Error('No speech was recognized. Try again.');
        const rows = await interpretPlannedWorkoutNote(transcript, exercise);
        if (rows.length !== 1 || ![1, current.setIndex + 1].includes(rows[0].setNumber)) {
          throw new Error('Describe only this set, for example: 10 reps at 20 pounds.');
        }
        const row = rows[0];
        if (row.reps == null && row.seconds == null && row.weight == null) throw new Error('No reps, duration or weight recognized. Try again.');
        if (row.basis && row.basis !== 'unspecified' && row.basis !== command.basis) {
          throw new Error('Use the weight basis shown on your Watch, then try again.');
        }
        const latest = sessionRef.current;
        if (latest?.id !== current.id || latest.plan.exercises[latest.exerciseIndex]?.id !== exercise.id
          || latest.plan.exercises[latest.exerciseIndex]?.sets[latest.setIndex]?.id !== set.id) {
          throw new Error('This set changed while interpreting your note.');
        }
        let weight = row.weight;
        if (weight != null && row.unit && row.unit !== command.unit) {
          weight = command.unit === 'kg' ? weight / 2.2046226218 : weight * 2.2046226218;
        }
        if (weight != null && weight > 2000) throw new Error('That weight is outside the supported range.');
        await acknowledgeWatchWorkoutCommand(command.id);
        return { setDraft: { exerciseId: exercise.id, setId: set.id, reps: row.reps, seconds: row.seconds,
          weight: weight == null ? null : Math.round(weight) } };
      }
      if (!command.transcript?.trim()) throw new Error('The Watch did not send a workout note.');
      const rows = await interpretWorkoutNote(command.transcript, exercise);
      if (!rows.length) throw new Error('No set details were recognized. Please dictate the sets again.');
      const review = { id: command.id, exerciseId: exercise.id, transcript: command.transcript, rows };
      setWatchVoiceReview(review);
      await publishWatchWorkoutSnapshot({ sessionId: current.id, status: current.status, exerciseId: exercise.id,
        exerciseName: exercise.name, voiceReview: review });
    } else if (command.type === 'confirmVoiceDraft') {
      const review = watchReviewRef.current;
      if (!review || review.id !== command.reviewId) throw new Error('That voice review is no longer available. Dictate the sets again.');
      const exerciseIndex = current.plan.exercises.findIndex(item => item.id === review.exerciseId);
      if (exerciseIndex < 0) throw new Error('That exercise is no longer in the workout.');
      let next: WorkoutSession = { ...current, plan: { ...current.plan,
        exercises: current.plan.exercises.map(item => ({ ...item, sets: [...item.sets] })) } };
      const nextExercise = next.plan.exercises[exerciseIndex];
      if (!canStartSessionExercise(next, nextExercise)) throw new Error(COOLDOWN_LOCK_MESSAGE);
      if (getGuidedMovementSeconds(nextExercise) !== null) throw new Error('This guided movement advances automatically.');
      const lastSetNumber = Math.max(...review.rows.map(row => row.setNumber));
      while (nextExercise.sets.length < lastSetNumber) nextExercise.sets.push({ id: newId(), reps: null, seconds: null,
        weight: null, unit: 'lb', basis: 'unspecified', addedDuringSession: true });
      for (const row of review.rows) {
        const planned = nextExercise.sets[row.setNumber - 1];
        next = logSet(next, nextExercise.id, planned.id, { ...row, unit: row.unit ?? 'lb' }, 'voice');
      }
      const completedAt = new Date().toISOString();
      next = { ...next, completedExercises: [...(next.completedExercises ?? []).filter(item => item.exerciseId !== nextExercise.id), { exerciseId: nextExercise.id, completedAt }],
        notes: [...next.notes, { exerciseId: nextExercise.id, transcript: review.transcript, recordedAt: completedAt }] };
      const nextIndex = nextSessionExerciseIndex(next, exerciseIndex);
      next = { ...next, exerciseIndex: nextIndex >= 0 ? nextIndex : next.plan.exercises.length, setIndex: 0,
        restUntil: nextIndex >= 0 ? Date.now() + 45_000 : null, restPausedSeconds: null };
      await save(next);
      setWatchVoiceReview(null);
    } else if (command.type === 'discardVoiceDraft') {
      setWatchVoiceReview(null);
    } else if (command.type === 'finish') {
      const metrics = watchWorkoutHealthMetrics(command);
      const next = metrics ? { ...current, healthMetrics: { ...current.healthMetrics, ...metrics } } : current;
      if (next.plan.exercises.every(exercise => isWorkoutExerciseComplete(next, exercise))) await save(next, true);
      else setError('Finish the remaining exercises on your iPhone before ending this workout.');
    }
    await acknowledgeWatchWorkoutCommand(command.id);
  };
  useEffect(() => {
    if (!session || !owner || !focused) return;
    let current = true;
    const poll = async () => {
      if (watchProcessing.current || locked.current || !current || !watchFocused.current) return;
      watchProcessing.current = true;
      try {
        const commands = await pendingWatchWorkoutCommands();
        for (const command of commands) {
          if (!current || locked.current || !watchFocused.current) break;
          try {
            const applied = await processWatchCommand(command);
            if (applied !== false && current && command.type !== 'heartRate' && command.sessionId === sessionRef.current?.id) {
              setWatchActionReceipt({ id: command.id, ...(typeof applied === 'object' ? applied : {}) });
            }
          }
          catch (failure) {
            const message = failure instanceof Error ? failure.message : 'Could not apply the Watch update.';
            setError(message);
            // Retain sensor summaries/Finish payloads through a transient save
            // failure; the next poll retries without losing their measurements.
            if (command.type === 'healthSummary' || command.type === 'finish') continue;
            if (current) setWatchActionReceipt({ id: command.id, error: message });
            await acknowledgeWatchWorkoutCommand(command.id);
          }
        }
      } finally { watchProcessing.current = false; }
    };
    void poll();
    const timer = setInterval(() => void poll(), 1200);
    return () => { current = false; clearInterval(timer); };
  }, [session?.id, session?.status, owner, focused]);
  const loggingExercise = session?.plan.exercises.find(exercise => exercise.id === loggingId);
  const restRemaining = session ? secondsLeft(session.restUntil, session.restPausedSeconds) : 0;
  const restActive = !!session && (session.restUntil !== null || session.restPausedSeconds !== null) && restRemaining > 0;
  const skippedCount = session?.plan.exercises.filter(isSkipped).length ?? 0;
  const completedCount = session?.plan.exercises.filter(exercise => isComplete(exercise) && !isSkipped(exercise)).length ?? 0;
  const exerciseProgress = (exercise: WorkoutExercise) => {
    if (!session) return { status: 'Not started', done: 0 };
    const doneSets = new Set([
      ...(session.completedSets ?? []).filter(item => item.exerciseId === exercise.id).map(item => item.setId),
      ...session.results.filter(item => item.exerciseId === exercise.id).map(item => item.setId),
    ]);
    return { status: isSkipped(exercise) ? 'Skipped' : isComplete(exercise) ? 'Completed' : doneSets.size ? 'In progress' : 'Not started', done: doneSets.size };
  };
  const activeExercise = session?.plan.exercises[session.exerciseIndex];
  const activeCooldownLocked = !!session && !!activeExercise && !canStartSessionExercise(session, activeExercise);
  const afterGuidedWarmup = !!session && session.exerciseIndex > 0
    && session.plan.exercises[session.exerciseIndex - 1]?.guidedRoutine?.kind === 'warmup'
    && activeExercise?.stage !== 'warmup';
  const activeSet = activeExercise?.sets[session?.setIndex ?? 0];
  useEffect(() => {
    if (swapTarget && (!session || session.id !== swapTarget.sessionId || activeExercise?.id !== swapTarget.exerciseId
      || activeSet?.id !== swapTarget.setId || !canSwapCurrentSessionExercise(session))) setSwapTarget(null);
  }, [swapTarget, session, activeExercise?.id, activeSet?.id]);
  const activeVideoUrl = activeExercise?.video?.url;
  const activeEmbedUrl = activeVideoUrl ? workoutVideoEmbedUrl(activeVideoUrl) : null;
  const activeVideoKey = activeVideoUrl ? JSON.stringify([session?.id, activeExercise?.id, activeSet?.id, activeVideoUrl]) : null;
  const activeMoveKit = activeExercise ? getMoveKitMedia(activeExercise) : undefined;
  // The session advances before rest, so this is the exercise that resumes next.
  // Scale the fill-size poster down by 30%, leaving the neutral canvas around it.
  const restPosterWidth = Math.max(screenWidth, workoutViewportHeight * 16 / 9) * 0.7;
  const activeMoveKitKey = activeMoveKit ? JSON.stringify([session?.id, activeExercise?.id, activeSet?.id, activeMoveKit.slug]) : null;
  const resumeMoveKit = useCallback((expectedKey: string | null) => {
    if (alive.current) setMoveKitSuppressedKey(current => current === expectedKey ? null : current);
  }, []);
  const canOpenFormGuide = focused && appState === 'active' && session?.status === 'active' && !loading && !finishedSession
    && !activeCooldownLocked && !restActive && !busy && !showLeaveConfirmation && !showExerciseList && !loggingId && !setEntry && !addExerciseRequest && !swapTarget && setVoicePhase === 'none';
  const canShowInlineVideo = canOpenFormGuide && !formGuideExerciseId;
  const formGuideExercise = formGuideExerciseId === activeExercise?.id && canOpenFormGuide && !watchVoiceReview ? activeExercise : undefined;
  useEffect(() => {
    if (formGuideExerciseId && (!formGuideExercise || !pagerAtCurrentExercise)) setFormGuideExerciseId(null);
  }, [formGuideExerciseId, formGuideExercise?.id, pagerAtCurrentExercise]);
  const openFormGuide = () => {
    if (activeExercise && canOpenFormGuide && pagerAtCurrentExercise && !watchVoiceReview) {
      void mainNarration.stop(); setFormGuideExerciseId(activeExercise.id);
    }
  };
  const showInlineVideo = canShowInlineVideo && !!activeEmbedUrl && !!activeVideoKey && inlineVideoKey === activeVideoKey;
  // Exact MoveKit identities play only on the currently visible exercise slide.
  const showMoveKitVideo = !session?.plan.customTemplate && canShowInlineVideo && pagerAtCurrentExercise
    && !watchVoiceReview && !!activeMoveKit
    && activeMoveKitKey !== moveKitSuppressedKey && !showInlineVideo;
  const guided = useGuidedRoutinePlayback({ owner, session, exercise: activeExercise,
    visible: showMoveKitVideo, playable: showMoveKitVideo && !!activeMoveKitKey && videoReadyKey === activeMoveKitKey,
    screenActive: focused && appState === 'active' && !loading && !finishedSession && !showLeaveConfirmation && !showExerciseList
      && !formGuideExerciseId && !loggingId && !setEntry && !watchVoiceReview && !addExerciseRequest && !swapTarget,
    disabled: busy || activeCooldownLocked || session?.plan.customTemplate === true, voiceEnabled,
    persist: (next, expected) => save(next, false, undefined, false, expected) });
  watchMovementControl.current = guided.controlFromWatch;
  const blankSlides: { stage: 'warmup' | 'strength'; muscle: string; label: string; exercise?: WorkoutExercise }[] = session?.plan.customTemplate ? [
    ...(session.plan.exercises.some(item => item.stage === 'warmup')
      ? session.plan.exercises.filter(item => item.stage === 'warmup').map(exercise => ({ stage: 'warmup' as const, muscle: 'Full body', label: exercise.name, exercise }))
      : [{ stage: 'warmup' as const, muscle: 'Full body', label: 'Warm-up' }]),
    ...session.plan.exercises.filter(item => item.stage === 'strength').map(exercise => ({ stage: 'strength' as const, muscle: exercise.muscle, label: exercise.name, exercise })),
    ...MUSCLE_FOCUS_OPTIONS.filter(option => session.plan.targetMuscles?.includes(option.id)
      && !session.plan.exercises.some(item => item.stage === 'strength' && (option.muscles as readonly string[]).includes(item.muscle)))
      .map(option => ({ stage: 'strength' as const, muscle: option.muscles[0], label: option.label })),
  ] : [];
  const blankSlideIndex = Math.min(session?.templateSlideIndex ?? 0, blankSlides.length);
  const blankSlide = blankSlides[blankSlideIndex];
  useWorkoutFormNarration({
    text: blankSlide ? blankSlide.stage === 'warmup'
      ? 'Choose your own warm-up for this blank workout. Tap Update to enter what you did, or Next to mark the warm-up completed and continue.'
      : `Choose your exercise for ${blankSlide.muscle}. Tap Update to enter the equipment, exercise and sets. Tap Next to mark this activity completed and move on.` : '',
    onceKey: session && blankSlide ? `${session.id}:blank:${blankSlideIndex}` : undefined,
    active: !!session?.plan.customTemplate && !!blankSlide && focused && appState === 'active' && voiceEnabled
      && !loading && !busy && !addExerciseRequest && !showExerciseList && !showLeaveConfirmation,
  });
  const coachingScript = activeExercise ? getExerciseFormCoaching(activeExercise, { context: 'workout' }).narration : '';
  const narrationBaseKey = session && activeExercise ? JSON.stringify([owner, session.id, activeExercise.id]) : undefined;
  const narrationKey = narrationBaseKey ? `${narrationBaseKey}:${voiceReplayAttempts[narrationBaseKey] ?? 0}` : undefined;
  const mainNarration = useWorkoutFormNarration({ text: coachingScript, onceKey: narrationKey,
    active: !guided.enabled && voiceEnabled && showMoveKitVideo && !!activeMoveKitKey && videoReadyKey === activeMoveKitKey });
  useWorkoutProgressionNarration({ owner, exercise: activeExercise, history, sessionId: session?.id,
    active: !guided.enabled && voiceEnabled && showMoveKitVideo && session?.setIndex === 0
      && !!activeMoveKitKey && videoReadyKey === activeMoveKitKey });
  const nextAudioIndex = session ? nextSessionExerciseIndex(session, session.exerciseIndex) : -1;
  const nextAudioExercise = session && nextAudioIndex >= 0 ? session.plan.exercises[nextAudioIndex] : undefined;
  const audioStartText = (exercise: WorkoutExercise | undefined) => {
    if (!exercise) return '';
    const coaching = getExerciseFormCoaching(exercise, { context: 'workout' });
    return getGuidedMovementSeconds(exercise) !== null
      ? `${guidedMovementLabel(exercise)}. ${coaching.cues[0] || coachingShared.guidedFallback}` : coaching.narration;
  };
  const currentAudioText = audioStartText(activeExercise);
  const nextAudioText = audioStartText(nextAudioExercise);
  const nextAudioAnnouncement = nextAudioExercise?.guidedRoutine ? `Next, ${guidedMovementLabel(nextAudioExercise)}.` : '';
  useEffect(() => {
    if (!owner || session?.status !== 'active' || !voiceEnabled || !focused || appState !== 'active') return;
    const controller = new AbortController();
    const texts = new Set([currentAudioText, nextAudioText, nextAudioAnnouncement, coachingShared.setReminder,
      coachingShared.warmupComplete, coachingShared.cooldownComplete].filter(Boolean));
    for (const text of texts) void prefetchWorkoutCoachingAudio(text, controller.signal);
    return () => controller.abort();
  }, [owner, session?.id, session?.status, currentAudioText, nextAudioText, nextAudioAnnouncement, voiceEnabled, focused, appState]);
  const planAudioTextKey = JSON.stringify(session?.status === 'active' ? [...new Set([
    ...session.plan.exercises.flatMap(exercise => [audioStartText(exercise),
      ...(exercise.guidedRoutine ? [`Next, ${guidedMovementLabel(exercise)}.`] : [])]),
    ...['Warm-up', 'Cool-down'].flatMap(section => [1, 2, 3, 4, 5].map(seconds =>
      `${section} finishes in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`)),
  ].filter(Boolean))] : []);
  useEffect(() => {
    if (!owner || !session?.id || !voiceEnabled || !focused || appState !== 'active') return;
    const controller = new AbortController();
    for (const text of JSON.parse(planAudioTextKey) as string[]) void prefetchWorkoutCoachingAudio(text, controller.signal);
    return () => controller.abort();
  }, [owner, session?.id, planAudioTextKey, voiceEnabled, focused, appState]);
  const reminderSetKey = session?.status === 'active' && activeExercise?.stage === 'strength' && activeSet
    && !session.completedSets?.some(item => item.exerciseId === activeExercise.id && item.setId === activeSet.id)
    && !session.results.some(item => item.exerciseId === activeExercise.id && item.setId === activeSet.id)
    ? JSON.stringify([owner, session.id, activeExercise.id, activeSet.id]) : undefined;
  useWorkoutSetReminder({ setKey: reminderSetKey,
    active: !!reminderSetKey && !guided.enabled && voiceEnabled && canShowInlineVideo
      && pagerAtCurrentExercise && !watchVoiceReview && !showInlineVideo
      && (!activeMoveKit || showMoveKitVideo && !!activeMoveKitKey && videoReadyKey === activeMoveKitKey) });
  useEffect(() => {
    setVoiceEnabled(true); setVoiceReplayAttempts({}); setVideoReadyKey(null);
  }, [session?.id]);
  const toggleVoice = () => {
    void mainNarration.stop(); void guided.narration.stop();
    const next = !voiceEnabled; setVoiceEnabled(next);
    if (next && narrationBaseKey) setVoiceReplayAttempts(current => ({ ...current,
      [narrationBaseKey]: (current[narrationBaseKey] ?? 0) + 1 }));
  };
  const renderVoiceControl = () => <TouchableOpacity accessibilityRole="switch" accessibilityLabel="Spoken exercise form cues"
    accessibilityHint="Speaks brief cues once per exercise. Unmuting repeats the current exercise."
    accessibilityState={{ checked: voiceEnabled, disabled: busy }} disabled={busy} onPress={toggleVoice}
    style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12,
      borderWidth: 1, borderColor: color(Colors.border), backgroundColor: color(Colors.surface) }}>
    <Ionicons name={voiceEnabled ? 'volume-high-outline' : 'volume-mute-outline'} size={24} color={color(Colors.primary)} />
    <Text style={[s.label, { fontSize: 11 }]}>Audio</Text>
  </TouchableOpacity>;
  const openExerciseSwap = () => {
    const current = sessionRef.current;
    const exercise = current?.plan.exercises[current.exerciseIndex];
    const set = exercise?.sets[current?.setIndex ?? 0];
    if (!current || !exercise || !set || !canOpenFormGuide || !pagerAtCurrentExercise || watchVoiceReview || locked.current) return;
    if (!canSwapCurrentSessionExercise(current)) {
      Alert.alert('Swap before logging sets', current.plan.hasUnknownHealthRestrictions
        ? 'Review your workout movement preferences before choosing a replacement.'
        : 'You can swap an exercise before its first set is recorded. Your completed work stays in this session.');
      return;
    }
    void mainNarration.stop();
    setSwapTarget({ sessionId: current.id, exerciseId: exercise.id, setId: set.id });
  };
  const applyLiveSwap = async (replacement: WorkoutExercise, availableEquipment: readonly string[]) => {
    const current = sessionRef.current;
    if (!current || !swapTarget || !replacement.libraryId || locked.current || setEntrySaving.current) {
      throw new Error('Reopen Swap for the current exercise.');
    }
    await save(current, false, undefined, false, undefined, {
      ...swapTarget, templateId: replacement.libraryId, selectedEquipment: [...availableEquipment],
      reviewedTargets: { sets: replacement.sets.map(set => ({ ...set })), restSeconds: replacement.restSeconds },
    });
    if (alive.current) { setSwapTarget(null); setInlineVideoKey(null); setMoveKitSuppressedKey(null); setVideoReadyKey(null); }
  };
  const renderSwapControl = () => activeExercise?.stage === 'strength' ? <TouchableOpacity accessibilityRole="button"
    accessibilityLabel="Swap exercise" accessibilityHint="Choose another exercise for this muscle group using your selected equipment"
    disabled={!canOpenFormGuide || !pagerAtCurrentExercise || !!watchVoiceReview}
    accessibilityState={{ disabled: !canOpenFormGuide || !pagerAtCurrentExercise || !!watchVoiceReview }}
    onPress={openExerciseSwap} style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center', gap: 4,
      borderRadius: 12, borderWidth: 1, borderColor: color(Colors.border), backgroundColor: color(Colors.surface) }}>
    <Ionicons name="swap-horizontal-outline" size={24} color={color(Colors.primary)} />
    <Text style={[s.label, { fontSize: 11 }]}>Swap</Text>
  </TouchableOpacity> : null;
  const renderExerciseActions = () => <View pointerEvents="box-none" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Exercise information"
      accessibilityHint="Read exercise form and common mistakes" disabled={!canOpenFormGuide || !pagerAtCurrentExercise || !!watchVoiceReview}
      onPress={openFormGuide} style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12,
        borderWidth: 1, borderColor: color(Colors.border), backgroundColor: color(Colors.surface) }}>
      <Ionicons name="information-circle-outline" size={24} color={color(Colors.primary)} />
      <Text style={[s.label, { fontSize: 11 }]}>Info</Text>
    </TouchableOpacity>
    <View style={{ flex: 1, alignItems: 'center' }}>{renderHeartRate(false, true)}</View>
    {renderVoiceControl()}
  </View>;
  useEffect(() => {
    // Do not resume hidden audio after rest, a modal, leaving the screen, or a
    // different exercise/set. The user explicitly starts each reference again.
    if (!canShowInlineVideo || inlineVideoKey !== activeVideoKey) {
      if (inlineMoveKitKey.current !== null) resumeMoveKit(inlineMoveKitKey.current);
      inlineMoveKitKey.current = null;
      setInlineVideoKey(null);
    }
  }, [canShowInlineVideo, activeVideoKey, inlineVideoKey, resumeMoveKit]);
  useEffect(() => {
    if (!setEntry || setEntrySaving.current) return;
    const exercise = session?.plan.exercises[session.exerciseIndex];
    const set = exercise?.sets[session?.setIndex ?? 0];
    const stale = session?.status !== 'active' || session.id !== setEntry.sessionId
      || exercise?.id !== setEntry.exerciseId || set?.id !== setEntry.setId
      || session.results.some(row => row.exerciseId === setEntry.exerciseId && row.setId === setEntry.setId)
      || loggingId === setEntry.exerciseId;
    if (stale) { setSetEntry(null); setSetEntryError(''); setSetVoicePhase('none'); }
  }, [session, setEntry, loggingId]);
  const setEntryExercise = session?.plan.exercises.find(exercise => exercise.id === setEntry?.exerciseId);
  const setVoiceExercise = setEntry && setEntryExercise ? { ...setEntryExercise,
    sets: setEntryExercise.sets.map(set => set.id === setEntry.setId ? { ...set, reps: setEntry.reps, seconds: setEntry.seconds,
      weight: setEntry.weight, unit: setEntry.unit, basis: setEntry.basis } : set) } : null;
  useEffect(() => {
    if (focused && session?.status === 'active' && activeExercise) void publishWatchWorkoutExerciseImage(activeExercise);
  }, [focused, session?.status, activeExercise?.id, activeExercise?.imageUri, activeExercise?.name,
    activeExercise?.muscle, activeExercise?.equipment, activeExercise?.libraryId]);
  const displayedHeartRate = liveHeartRate && Date.now() - liveHeartRate.capturedAt <= 30_000 ? liveHeartRate.bpm : null;
  const renderHeartRate = (overImage = false, compact = false) => session?.status === 'active' && (watchInstalled || displayedHeartRate !== null) ? <View
    pointerEvents="none" accessible accessibilityLabel={displayedHeartRate !== null ? `Heart rate ${displayedHeartRate} beats per minute` : 'Heart rate unavailable'}
    style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, alignSelf: 'center',
      backgroundColor: 'rgba(0,0,0,0.82)', borderColor: 'rgba(255,255,255,0.32)', borderWidth: 1,
      borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, minHeight: 64 },
      compact && { minHeight: 48, paddingHorizontal: 10, paddingVertical: 5, gap: 6 },
      overImage && { position: 'absolute', top: 12, right: 12 }]}>
    <Ionicons accessible={false} name="heart" size={compact ? 24 : 36} color="#FF4D5A" />
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
      style={{ color: '#FFFFFF', fontSize: compact ? 28 : 40, lineHeight: compact ? 34 : 46, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{displayedHeartRate ?? '—'}</Text>
  </View> : null;
  const setAlreadyComplete = !!(session && activeExercise && activeSet && session.completedSets?.some(item => item.exerciseId === activeExercise.id && item.setId === activeSet.id));
  const progressionOpportunity = !!activeExercise && hasProgressionOpportunity(activeExercise, history);
  useEffect(() => {
    if (!session || !focused) return;
    const exercise = session.plan.exercises[session.exerciseIndex];
    const set = exercise?.sets[session.setIndex];
    const values = exercise && set ? prefillSetValues(session, exercise, set) : null;
    void publishWatchWorkoutSnapshot({ sessionId: session.id, status: session.status, planName: session.plan.name,
      exerciseName: exercise?.name ?? 'Workout complete', exerciseId: exercise?.id ?? '', stage: exercise?.stage ?? 'strength',
      muscle: exercise?.muscle ?? '',
      completedSetNumbers: exercise?.sets.flatMap((item, index) => session.results.some(row => row.exerciseId === exercise?.id && row.setId === item.id)
        || session.completedSets?.some(row => row.exerciseId === exercise?.id && row.setId === item.id) ? [index + 1] : []) ?? [],
      setId: set?.id ?? '', setNumber: session.setIndex + 1, setCount: exercise?.sets.length ?? 0,
      reps: values?.reps ?? 10, weight: values?.weight ?? 0, unit: values?.unit ?? 'lb', basis: values?.basis ?? 'unspecified',
      seconds: values?.seconds ?? 30, timed: !!exercise && !!set && timedSet(exercise, set),
      tracksWeight: !!exercise && exerciseTracksWeight(exercise),
      awaitingLog: !!exercise && exerciseAwaitsLog(session, exercise),
      canFinish: !loggingId && !setEntry && session.plan.exercises.length > 0 && session.plan.exercises.every(item => isWorkoutExerciseComplete(session, item)),
      restUntil: session.restUntil, restPausedSeconds: session.restPausedSeconds, age: profileAge,
      guidedMovement: !!exercise && getGuidedMovementSeconds(exercise) !== null,
      movementPaused: guided.paused,
      movementUntil: session.movementUntil, movementPausedSeconds: session.movementPausedSeconds,
      movementSeconds: exercise ? getGuidedMovementSeconds(exercise) : null,
      actionReceipt: watchActionReceipt,
      voiceReview: watchVoiceReview }).then(accepted => {
      if (accepted && alive.current && watchFocused.current && sessionRef.current?.id === session.id
        && session.status === 'active' && watchStartRequested.current !== session.id) {
        watchStartRequested.current = session.id;
        void requestWatchWorkoutStart().then(started => {
          if (alive.current) setWatchNeedsManualOpen(!started);
        });
      }
    });
  }, [session, guided.paused, profileAge, watchVoiceReview, watchActionReceipt, loggingId, !!setEntry, focused]);
  const imageExercise = activeExercise;
  const targetFor = (set: NonNullable<typeof activeSet>) => [
    set.reps !== null ? `${set.reps} reps` : '', set.seconds !== null ? `${set.seconds} sec` : '',
    set.weight !== null && set.weight > 0 ? `${set.weight} ${set.unit}` : '',
  ].filter(Boolean).join(' · ');
  const setTargets = activeExercise?.stage === 'strength' ? activeExercise.sets.map(targetFor) : [];
  const allTargetsMatch = setTargets.length > 0 && setTargets.every(target => target === setTargets[0]);
  const targetSummary = allTargetsMatch
    ? `${activeExercise!.sets.length} sets · ${setTargets[0]}`
    : setTargets.map((target, index) => `Set ${index + 1} · ${target}`).join('   ');
  const minimalGuidedWarmup = guided.enabled && (activeExercise?.stage === 'warmup' || activeExercise?.stage === 'cooldown');
  const onFinalSet = session?.status === 'active' && activeExercise?.stage === 'strength'
    && !!activeSet && session.setIndex === activeExercise.sets.length - 1;
  // Match the phone's next-exercise selection after the final set is saved.
  const upcomingExercise = session && (onFinalSet || guided.enabled) ? session.plan.exercises.find((exercise, index) =>
    exercise.id !== activeExercise!.id && (!guided.enabled || index > session.exerciseIndex)
      && !isSessionExerciseComplete(session, exercise) && canStartSessionExercise(session, exercise)) : undefined;
  const nextDemoExercise = session?.plan.exercises.find(exercise => exercise.id !== activeExercise?.id
    && !isSessionExerciseComplete(session, exercise) && canStartSessionExercise(session, exercise));
  const nextDemoSlug = nextDemoExercise ? getMoveKitMedia(nextDemoExercise)?.slug : undefined;
  useEffect(() => {
    if (!owner || !showMoveKitVideo || !nextDemoSlug) return;
    const controller = new AbortController();
    // Prepare the next clip without mounting a second player or blocking this set.
    void getMoveKitVideoSource(nextDemoSlug, { signal: controller.signal }).catch(() => {});
    return () => controller.abort();
  }, [owner, showMoveKitVideo, nextDemoSlug]);
  const upcomingTargets = upcomingExercise?.sets.map(targetFor) ?? [];
  const upcomingSummary = upcomingExercise?.stage === 'strength'
    ? [upcomingTargets.length ? `${upcomingTargets.length} ${upcomingTargets.length === 1 ? 'set' : 'sets'}` : '',
      upcomingTargets.every(target => target === upcomingTargets[0]) ? upcomingTargets[0]
        : upcomingTargets[0] ? `Starts with ${upcomingTargets[0]}` : 'Targets vary by set'].filter(Boolean).join(' · ')
    : [upcomingExercise?.stage === 'cooldown' ? 'Cool-down' : upcomingExercise?.stage === 'warmup' ? 'Warm-up' : 'Cardio',
      upcomingTargets[0]].filter(Boolean).join(' · ');
  const upcomingMedia = upcomingExercise ? getMoveKitMedia(upcomingExercise) : undefined;
  // Give the landscape poster room to show the exercise, without cropping it.
  const upcomingPosterStyle = { width: landscape ? 64 : Math.min(152, Math.round((screenWidth - 48) * 0.44)),
    aspectRatio: 16 / 9, flexShrink: 0, borderRadius: 12 };
  const renderUpcomingExercise = () => upcomingExercise && !guided.enabled ? <View accessible
    accessibilityLabel={`Up next: ${upcomingExercise.name}. ${upcomingSummary}`}
    style={{ borderRadius: 14, borderWidth: 1, borderColor: color(Colors.border), borderLeftWidth: 4,
      borderLeftColor: color(Colors.primary), backgroundColor: color(Colors.surface), padding: 10,
      flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
      <Text style={[s.label, { fontSize: 12, color: color(Colors.primary) }]}>UP NEXT</Text>
      <Text numberOfLines={2} style={[s.heading, { fontSize: 15 }]}>{upcomingExercise.name}</Text>
      {!!upcomingSummary && <Text style={[s.muted, { fontSize: 12 }]}>{upcomingSummary}</Text>}
    </View>
    {upcomingMedia ? <Image source={upcomingMedia.poster} contentFit="contain" cachePolicy="memory-disk" accessible={false}
      style={[upcomingPosterStyle, { backgroundColor: MOVEKIT_VIDEO_BACKGROUND }]} />
      : <View style={[upcomingPosterStyle, { alignItems: 'center', justifyContent: 'center', backgroundColor: color(Colors.surfaceLight) }]}>
      <Ionicons name="play-circle-outline" size={36} color={color(Colors.primary)} />
    </View>}
  </View> : null;
  const addableMuscles = session?.plan.customTemplate
    ? MUSCLE_FOCUS_OPTIONS.filter(option => session.plan.targetMuscles?.includes(option.id)
      && !session.plan.exercises.some(exercise => exercise.stage === 'strength' && (option.muscles as readonly string[]).includes(exercise.muscle)))
    : [];
  const renderTemplateChoices = () => session?.plan.customTemplate ? <View style={{ width: '100%', gap: 10 }}>
    <Text style={[s.heading, { color: SLIDESHOW_TEXT }]}>Choose what you want to work on</Text>
    {!session.plan.exercises.some(exercise => exercise.stage === 'warmup') && <TouchableOpacity accessibilityRole="button"
      onPress={() => setAddExerciseRequest({ stage: 'warmup' })} style={[s.button, { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: color(Colors.surface) }]}>
      <WorkoutMuscleImage muscle="Full body" size={52} decorative />
      <View style={{ flex: 1, gap: 3 }}><Text style={s.heading}>Warm-up</Text><Text style={s.muted}>Not started</Text></View>
      <Ionicons name="chevron-forward" size={20} color={color(Colors.primary)} />
    </TouchableOpacity>}
    {addableMuscles.map(option => <TouchableOpacity key={option.id} accessibilityRole="button" accessibilityLabel={`Add ${option.label} exercise`}
      onPress={() => setAddExerciseRequest({ stage: 'strength', muscle: option.muscles[0] })}
      style={[s.button, { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: color(Colors.surface) }]}>
      <WorkoutMuscleImage muscle={option.muscles[0]} size={52} decorative />
      <View style={{ flex: 1, gap: 3 }}><Text style={s.heading}>{option.label}</Text><Text style={s.muted}>Not started</Text></View>
      <Ionicons name="add-circle-outline" size={22} color={color(Colors.primary)} />
    </TouchableOpacity>)}
    {!addableMuscles.length && !!session.plan.targetMuscles?.length && <Text style={[s.muted, { color: SLIDESHOW_MUTED }]}>All selected muscle groups have an exercise. You can finish now or reopen the workout list to continue an unfinished one.</Text>}
    {!session.plan.targetMuscles?.length && <View style={{ backgroundColor: color(Colors.surface) }}><WorkoutButton title="Add strength exercise" onPress={() => setAddExerciseRequest({ stage: 'strength', muscle: 'Full body' })} /></View>}
  </View> : null;
  useEffect(() => {
    scrollPagerTo(restActive ? 1 : 0, false);
  }, [screenWidth]);
  useEffect(() => {
    if (restActive) {
      wasResting.current = true;
      scrollPagerTo(1, true);
      return;
    }
    if (wasResting.current) {
      wasResting.current = false;
      scrollPagerTo(0, true);
    }
  }, [restActive, scrollPagerTo]);
  useEffect(() => {
    if (!session || session.restUntil === null || session.restPausedSeconds !== null || restRemaining > 0) return;
    void perform(() => save({ ...session, restUntil: null, restPausedSeconds: null }));
  }, [session, restRemaining]);
  const renderSetCompletion = () => activeExercise && guided.enabled ? <View style={minimalGuidedWarmup ? { gap: 8 }
    : { borderRadius: 16, padding: 14, gap: 8, alignItems: 'center', backgroundColor: color(Colors.surface) }}>
    {minimalGuidedWarmup && <Text accessibilityLabel={`${guided.remaining} seconds remaining`}
      style={{ fontFamily: Typography.fontFamily, fontSize: 48, lineHeight: 56, fontWeight: '800',
        fontVariant: ['tabular-nums'], color: SLIDESHOW_TEXT, textAlign: 'center' }}>
      {guided.remaining}
    </Text>}
    {!minimalGuidedWarmup && <>
    <Text style={[s.label, { textAlign: 'center' }]}>Follow along for {activeSet?.seconds} seconds</Text>
    <Text accessibilityLabel={`${guided.remaining} seconds remaining`} style={[s.heading, { fontSize: 40,
      fontVariant: ['tabular-nums'] }]}>{clock(guided.remaining)}</Text>
    {upcomingExercise && <Text numberOfLines={2} style={[s.label, { textAlign: 'center', fontSize: 13 }]}>
      Next: {guidedMovementLabel(upcomingExercise)}
    </Text>}
    <Text style={[s.muted, { textAlign: 'center' }]}>{guided.paused ? 'Paused · resume when ready'
      : guided.waitingForVideo ? 'Preparing demonstration · timer is paused' : 'Next movement starts automatically'}</Text>
    </>}
    {!!guided.failure && <Text accessibilityRole="alert" style={{ color: '#B42318' }}>{guided.failure}</Text>}
    <View style={{ flexDirection: 'row', alignSelf: 'stretch', gap: 8 }}>
      <View style={{ flex: 1 }}><WorkoutButton title={guided.paused ? 'Resume' : 'Pause'} primary disabled={busy || guided.skipping} onPress={guided.togglePause} /></View>
      <View style={{ flex: 1 }}><TouchableOpacity accessibilityRole="button" accessibilityLabel={`Skip current ${activeExercise.stage === 'warmup' ? 'warm-up' : 'cool-down'} movement`}
        accessibilityState={{ disabled: busy || guided.skipping || guided.transitioning, busy: guided.skipping || guided.transitioning }} disabled={busy || guided.skipping || guided.transitioning}
        onPress={guided.skipCurrent} style={[s.button, { minWidth: 0, flexDirection: 'row', gap: 6, backgroundColor: color(Colors.surface) }, (busy || guided.skipping || guided.transitioning) && s.disabled]}>
        <Text style={[s.label, { flexShrink: 1, textAlign: 'center' }]}>{guided.skipping ? 'Skipping…' : 'Skip'}</Text><Ionicons name="play-skip-forward-outline" size={18} color={color(Colors.text)} />
      </TouchableOpacity></View>
    </View>
  </View> : activeExercise ? <TouchableOpacity accessibilityRole="button"
    accessibilityLabel={activeExercise.stage === 'strength' ? setAlreadyComplete && session!.setIndex + 1 === activeExercise.sets.length ? 'Log workout' : `Set ${session!.setIndex + 1} of ${activeExercise.sets.length} completed` : `Complete ${activeExercise.stage}`}
    accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => {
      void mainNarration.stop();
      if (activeExercise.stage === 'strength') completeSet(activeExercise);
      else completeActivity(activeExercise);
    }} style={[s.button, s.primary, { minHeight: 58, flexDirection: 'row', gap: 10, alignSelf: 'stretch' }, busy && s.disabled]}>
    <Text style={s.primaryText}>{activeExercise.stage === 'strength' ? setAlreadyComplete && session!.setIndex + 1 === activeExercise.sets.length ? 'Log workout' : `Set ${session!.setIndex + 1} of ${activeExercise.sets.length} completed` : 'Complete'}</Text>
    <Ionicons name="arrow-forward" size={22} color="#FFFFFF" />
  </TouchableOpacity> : null;
  const renderExercisePage = (key: string) => <View key={key} style={{ width: screenWidth, flex: 1, backgroundColor: MOVEKIT_VIDEO_BACKGROUND }}>
    {session?.plan.customTemplate ? <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 16, paddingBottom: insets.bottom + 16 }}>
      {blankSlide ? <>
        <Text style={[s.heading, { color: SLIDESHOW_TEXT, textAlign: 'center' }]}>{blankSlide.label}</Text>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {blankSlide.exercise ? <WorkoutExerciseThumbnail exercise={blankSlide.exercise} width={screenWidth - 48} height={Math.min(screenHeight * 0.45, 360)} />
            : blankSlide.stage === 'warmup' ? <DetailedMuscleOverview selectedMuscles={[]} view="front" size={240} />
            : <MuscleFocusIcon muscle={blankSlide.muscle} selected focused accent="#355CFF" size={240} />}
        </View>
        <Text style={[s.muted, { color: SLIDESHOW_MUTED, textAlign: 'center' }]}>Choose your own {blankSlide.stage === 'warmup' ? 'warm-up' : 'exercise'}. Update details to record your equipment and sets. Next marks this activity completed and moves on.</Text>
        {blankSlide.exercise && <View style={{ backgroundColor: color(Colors.surface), padding: 8 }}>
          <WorkoutButton title={blankSlide.stage === 'warmup' ? 'Complete warm-up' : 'Log completed sets'} disabled={busy} onPress={() => {
            if (blankSlide.stage === 'warmup') void perform(() => save({ ...session!, completedExercises: [
              ...(session!.completedExercises ?? []).filter(row => row.exerciseId !== blankSlide.exercise!.id),
              { exerciseId: blankSlide.exercise!.id, completedAt: new Date().toISOString() },
            ] }));
            else setLoggingId(blankSlide.exercise!.id);
          }} />
        </View>}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}><WorkoutButton title="Update" primary disabled={busy} onPress={() => setAddExerciseRequest({ stage: blankSlide.stage, muscle: blankSlide.muscle, exercise: blankSlide.exercise })} /></View>
          <View style={{ flex: 1 }}><WorkoutButton title="Next" disabled={busy} onPress={() => void perform(() => save({ ...session!, templateSlideIndex: blankSlideIndex + 1,
            completedTemplateActivities: [...new Set([...(session!.completedTemplateActivities ?? []), `${blankSlide.stage}:${blankSlide.muscle}`])],
            completedExercises: blankSlide.exercise ? [
              ...(session!.completedExercises ?? []).filter(row => row.exerciseId !== blankSlide.exercise!.id),
              { exerciseId: blankSlide.exercise.id, completedAt: new Date().toISOString() },
            ] : session!.completedExercises,
            exerciseIndex: blankSlides[blankSlideIndex + 1]?.exercise
              ? session!.plan.exercises.findIndex(item => item.id === blankSlides[blankSlideIndex + 1].exercise!.id)
              : session!.plan.exercises.length, setIndex: 0, restUntil: null, restPausedSeconds: null }))} /></View>
        </View>
      </> : <>
        <Text style={[s.heading, { color: SLIDESHOW_TEXT }]}>Workout review</Text>
        <Text style={[s.muted, { color: SLIDESHOW_MUTED }]}>Activities marked with Next are completed. Only sets you entered contribute to your reps and weight totals.</Text>
        <WorkoutButton title="Review slides" onPress={() => void perform(() => save({ ...session!, templateSlideIndex: 0 }))} />
        <WorkoutButton title="Finish workout" onPress={() => {
          const allConfirmed = blankSlides.every(slide => session!.completedTemplateActivities?.includes(`${slide.stage}:${slide.muscle}`));
          if (allConfirmed) void perform(() => save(session!, true, undefined, true));
          else requestFinish();
        }} />
      </>}
    </ScrollView> : activeMoveKit && !showInlineVideo && key === 'exercise-current' && activeExercise ? <ScrollView
      nestedScrollEnabled showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={{ flexGrow: 1, height: landscape ? workoutViewportHeight : undefined, minHeight: landscape ? undefined : workoutViewportHeight, backgroundColor: activeMoveKit.backgroundColor }}>
        <TouchableOpacity activeOpacity={1} accessibilityRole="button" accessibilityLabel={`Open form guide for ${activeExercise.name}`}
          onPress={openFormGuide} style={{ position: 'absolute', top: 0, right: landscape ? landscapePanelWidth + insets.right : 0, bottom: 0, left: landscape ? insets.left : 0 }}>
          <MoveKitDemoVideo key={activeMoveKitKey} slug={activeMoveKit.slug} poster={activeMoveKit.poster} title={activeMoveKit.name}
            backgroundColor={activeMoveKit.backgroundColor} fill active={showMoveKitVideo} paused={guided.enabled && guided.paused} requiresPlayback={guided.enabled} onReadyChange={ready => {
              if (alive.current) setVideoReadyKey(current => ready ? activeMoveKitKey : current === activeMoveKitKey ? null : current);
            }} />
        </TouchableOpacity>
        <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={landscape}
          style={{ flex: 1, width: landscape ? landscapePanelWidth + insets.right : undefined, alignSelf: landscape ? 'flex-end' : 'stretch', backgroundColor: landscape ? activeMoveKit.backgroundColor : undefined }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: minimalGuidedWarmup ? 'flex-end' : 'space-between', gap: landscape ? 8 : 20, padding: 12, paddingRight: landscape ? insets.right + 12 : 12, paddingBottom: insets.bottom + 12 }}>
          {landscape && renderExerciseActions()}
          {!minimalGuidedWarmup && <View pointerEvents="box-none" style={{ flexShrink: 0, gap: 8 }}>
            <View
              style={{ alignSelf: 'stretch', flexShrink: 0, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10,
              flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: color(Colors.surface) }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text numberOfLines={landscape ? 2 : 3} adjustsFontSizeToFit minimumFontScale={0.8} style={[s.heading, { fontSize: 17 }]}>{guided.enabled ? guidedMovementLabel(activeExercise) : activeExercise.name}</Text>
                {activeSet && <Text style={[s.label, { fontSize: 15 }]}>
                  {guided.enabled ? `${activeExercise.stage === 'warmup' ? 'Warm-up' : 'Cool-down'} · ${activeSet.seconds} seconds`
                    : targetFor(activeSet) || 'Complete this set'}
                </Text>}
              </View>
              {renderSwapControl()}
              <WorkoutMuscleImage muscle={activeExercise.muscle || 'Full body'} size={landscape ? 40 : 64} />
            </View>
            {mainNarration.error && <Text accessibilityRole="alert" style={{ color: '#9D3324', fontSize: 13 }}>
              Voice could not play. Turn the speaker off and on to retry.
            </Text>}
          </View>}
          <View pointerEvents="box-none" style={{ flexShrink: 0, gap: 8 }}>
            {!minimalGuidedWarmup && <>
            {progressionOpportunity && <View style={{ borderRadius: 12, backgroundColor: color(Colors.surface), padding: 10 }}>
              <Text style={s.label}>Progression opportunity · consider a small increase next time.</Text>
            </View>}
            {activeExercise.video && <View style={{ borderRadius: 12, backgroundColor: color(Colors.surface) }}>
              <WorkoutVideoReference key={activeVideoKey} url={activeExercise.video.url} title={activeExercise.name} compact
                disabled={busy || !focused || restActive} onBeforeOpen={() => { void mainNarration.stop(); setMoveKitSuppressedKey(activeMoveKitKey); }}
                onAfterClose={() => resumeMoveKit(activeMoveKitKey)}
                onOpenInline={activeEmbedUrl ? () => { inlineMoveKitKey.current = activeMoveKitKey; setInlineVideoKey(activeVideoKey); } : undefined} />
            </View>}
            {renderUpcomingExercise()}
            </>}
            {renderSetCompletion()}
          </View>
        </ScrollView>
      </View>
    </ScrollView> : activeExercise ? <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false}
      style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, gap: 10, paddingHorizontal: 12, paddingTop: 10, paddingBottom: insets.bottom + 12 }}>
      {!minimalGuidedWarmup && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={[s.heading, { color: SLIDESHOW_TEXT, fontSize: 17, flex: 1 }]}>
        {activeExercise.name}
      </Text>
      {renderSwapControl()}
      {activeExercise.stage === 'strength' && <WorkoutMuscleImage muscle={activeExercise.muscle || 'Full body'} size={64} />}
      </View>}
      {showInlineVideo && key === 'exercise-current' && activeVideoUrl && activeEmbedUrl ? <View style={{ width: screenWidth - 24, alignSelf: 'center' }}>
        <WorkoutInlineVideo key={activeVideoKey} url={activeVideoUrl} embedUrl={activeEmbedUrl}
          height={Math.max(200, Math.min(screenHeight * 0.4, 380) - 104)} onShowImage={() => {
            resumeMoveKit(inlineMoveKitKey.current); inlineMoveKitKey.current = null; setInlineVideoKey(null);
          }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 56 }}>
          <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
            <Text numberOfLines={2} style={[s.muted, { color: SLIDESHOW_MUTED, fontSize: 12, flexShrink: 1 }]}>{activeExercise.muscle || 'Full body'}</Text>
            <WorkoutMuscleImage muscle={activeExercise.muscle || 'Full body'} size={52} />
          </View>
        </View>
      </View> : <View style={{ alignSelf: 'center', position: 'relative' }}>
        <WorkoutMuscleImage muscle={activeExercise.stage === 'strength' ? activeExercise.muscle : 'Full body'} exercise={imageExercise}
          useMoveKitMedia={imageExercise?.id === activeExercise.id}
          width={screenWidth - 24} height={Math.min(screenHeight * 0.4, 380)} contentFit="cover" decorative style={{ borderRadius: 22 }} />
      </View>}
      {progressionOpportunity && <View style={{ borderRadius: 12, backgroundColor: color(Colors.surface), borderColor: color(Colors.primary), borderWidth: 1, padding: 10 }}>
        <Text style={s.label}>Progression opportunity · consider a small increase next time.</Text>
      </View>}
      {activeExercise.video && !(showInlineVideo && key === 'exercise-current') && <WorkoutVideoReference
        key={activeVideoKey} url={activeExercise.video.url} title={activeExercise.name} compact
        disabled={busy || key !== 'exercise-current' || !focused || restActive}
        onBeforeOpen={() => { void mainNarration.stop(); setMoveKitSuppressedKey(activeMoveKitKey); }}
        onAfterClose={() => resumeMoveKit(activeMoveKitKey)}
        onOpenInline={activeEmbedUrl ? () => { inlineMoveKitKey.current = activeMoveKitKey; setInlineVideoKey(activeVideoKey); } : undefined} />}
      {!minimalGuidedWarmup && <Text style={activeExercise.stage === 'strength' ? [s.label, { color: SLIDESHOW_TEXT, fontSize: 17, textAlign: 'center' }] : [s.muted, { color: SLIDESHOW_MUTED }]}>{activeExercise.stage === 'strength' && activeSet
        ? `Target · ${targetSummary || targetFor(activeSet) || 'Complete this set'}`
        : activeExercise.muscle ? `Focus: ${activeExercise.muscle}` : 'Full body'}</Text>}
      <View style={{ flex: 1 }} />
      {renderUpcomingExercise()}
      {renderSetCompletion()}
    </ScrollView> : session!.plan.customTemplate ? <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 28, gap: 16 }}>
      <Text style={[s.heading, { color: SLIDESHOW_TEXT, textAlign: 'center', fontSize: 22 }]}>{session!.plan.name}</Text>
      <Text style={[s.muted, { color: SLIDESHOW_MUTED, textAlign: 'center' }]}>Your workout is ready. Add each activity as you go, and choose muscle groups in any order.</Text>
      <WorkoutMuscleImage muscle={session!.plan.exercises.find(exercise => exercise.stage === 'strength')?.muscle || 'Full body'}
        width={screenWidth - 32} height={Math.min(screenHeight * 0.34, 300)} contentFit="contain" decorative style={{ alignSelf: 'center' }} />
      {renderTemplateChoices()}
      {session!.plan.exercises.length > 0 && session!.plan.exercises.every(isComplete) && <WorkoutButton title="Finish workout" primary disabled={busy} onPress={requestFinish} />}
    </ScrollView> : <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18 }}>
      <Text style={[s.heading, { color: SLIDESHOW_TEXT }]}>Workout complete</Text>
      <Text style={[s.muted, { color: SLIDESHOW_MUTED }]}>{completedCount} exercises completed{skippedCount ? ` · ${skippedCount} skipped` : ''} · {sessionTotals(session!).sets} sets logged</Text>
      <WorkoutButton title="Finish workout" primary disabled={busy} onPress={requestFinish} />
    </View>}
  </View>;
  return finishedSession ? <View style={[s.screen, { paddingTop: insets.top, justifyContent: 'center', paddingHorizontal: 22, backgroundColor: MOVEKIT_VIDEO_BACKGROUND }]}>
    <View style={[s.card, { alignItems: 'center', paddingVertical: 30, gap: 14 }]}>
      <Ionicons name="trophy" size={54} color={color(Colors.primary)} />
      <Text style={[s.heading, { textAlign: 'center', fontSize: 25 }]}>Great job!</Text>
      <Text style={[s.text, { textAlign: 'center' }]}>You completed {finishedSession.plan.name}.</Text>
      <Text style={[s.muted, { textAlign: 'center' }]}>{sessionTotals(finishedSession).sets} sets logged · {sessionTotals(finishedSession).reps} reps recorded</Text>
      <WorkoutButton title="View workout summary" primary onPress={() => router.replace({ pathname: '/screens/WorkoutHistoryScreen', params: { id: finishedSession.id } } as Href)} />
    </View>
  </View> : <View style={[s.screen, { paddingTop: insets.top, backgroundColor: MOVEKIT_VIDEO_BACKGROUND }]}>
    {owner && focused && appState === 'active' && session?.status === 'active' && <SessionKeepAwake scope="workout" />}
    <View style={{ paddingLeft: Math.max(16, insets.left), paddingRight: landscape ? insets.right + 12 : Math.max(16, insets.right), paddingTop: landscape ? 2 : 10, paddingBottom: landscape ? 2 : 8, gap: landscape ? 2 : 8, flexDirection: landscape ? 'row' : 'column', alignItems: landscape ? 'center' : undefined }}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[s.title, { color: SLIDESHOW_TEXT, fontSize: landscape ? 14 : 18, flex: landscape ? 1 : 0 }]}>{session?.plan.name ?? 'My workout'}</Text>
      {watchInstalled && !landscape && <Text style={[s.muted, { color: SLIDESHOW_MUTED, textAlign: 'center' }]}>{watchNeedsManualOpen
        ? 'Open SpiceStrong on your Watch · keep this workout screen open'
        : 'Apple Watch controls · keep this workout screen open'}</Text>}
      <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 8, width: landscape ? landscapePanelWidth - 24 : undefined }}>
        <TouchableOpacity accessibilityRole="button"
          accessibilityLabel={session ? `Workout summary, ${completedCount} of ${session.plan.exercises.length} completed${skippedCount ? `, ${skippedCount} skipped` : ''}` : 'Workout summary'}
          accessibilityHint="View completed exercises and choose an unfinished exercise"
          accessibilityState={{ disabled: busy || !session }} disabled={busy || !session}
          onPress={() => { void mainNarration.stop(); setShowExerciseList(true); }}
          style={[s.button, { flex: 1, minHeight: landscape ? 40 : 60, paddingHorizontal: 6, paddingVertical: 6, gap: 5, backgroundColor: color(Colors.surface) }, (busy || !session) && s.disabled]}>
          <View accessible={false} style={{ gap: 4 }}>
            {[0, 1, 2].map(line => <View key={line} style={{ width: 18, height: 2, borderRadius: 2, backgroundColor: color(Colors.primary) }} />)}
          </View>
          <Text style={[s.label, { fontSize: landscape ? 10 : 12, textAlign: 'center' }]}>Workout summary</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Change workout music app"
          accessibilityState={{ disabled: !owner || busy }} disabled={!owner || busy}
          onPress={() => { void mainNarration.stop(); setMoveKitSuppressedKey(activeMoveKitKey); if (owner) void chooseWorkoutMusic(owner, { chooseAgain: true }).catch(() => {
            Alert.alert('Music unavailable', 'Could not load your music choice. Try again, or open your music app manually and return to SpiceStrong. Your workout is ready.');
          }).finally(() => resumeMoveKit(activeMoveKitKey)); }}
          style={[s.button, { flex: 1, minHeight: landscape ? 40 : 60, paddingHorizontal: 6, paddingVertical: 6, gap: 5, backgroundColor: color(Colors.surface) }, (!owner || busy) && s.disabled]}>
          <Ionicons accessible={false} name="musical-notes" size={22} color={color(Colors.primary)} />
          <Text style={[s.label, { fontSize: landscape ? 10 : 12, textAlign: 'center' }]}>Music</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Leave session"
          accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => { void mainNarration.stop(); setMoveKitSuppressedKey(activeMoveKitKey); requestLeaveSession(); }}
          style={[s.button, s.primary, { flex: 1, minHeight: landscape ? 40 : 60, paddingHorizontal: 6, paddingVertical: 6 }, busy && s.disabled]}>
          <Text style={[s.primaryText, { fontSize: 14, textAlign: 'center' }]}>Leave session</Text>
        </TouchableOpacity>
      </View>
    </View>
    {loading ? <ActivityIndicator color={color(Colors.primary)} /> : session ? <>
      {activeExercise && (!landscape || !activeMoveKit || showInlineVideo || restActive) && <View style={{ paddingHorizontal: Math.max(12, insets.left), paddingVertical: landscape ? 2 : 6 }}>{renderExerciseActions()}</View>}
      <ScrollView ref={pager} horizontal pagingEnabled directionalLockEnabled showsHorizontalScrollIndicator={false} scrollEnabled={restActive}
        onLayout={event => {
          setWorkoutViewportHeight(Math.round(event.nativeEvent.layout.height));
          pagerHasLayout.current = event.nativeEvent.layout.width > 0;
          trackPagerOffset(pagerOffset.current);
        }}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => { pagerDragging.current = true; setPagerAtCurrentExercise(false); }}
        onScrollEndDrag={event => { pagerDragging.current = false; trackPagerOffset(event.nativeEvent.contentOffset.x); }}
        onMomentumScrollBegin={() => setPagerAtCurrentExercise(false)}
        onScroll={event => trackPagerOffset(event.nativeEvent.contentOffset.x)}
        onMomentumScrollEnd={event => {
          const offset = event.nativeEvent.contentOffset.x;
          pagerDragging.current = false;
          if (restActive && offset < screenWidth * 0.5) skipRest();
          else if (restActive && offset > screenWidth * 1.5) scrollPagerTo(1, false);
          trackPagerOffset(offset);
        }}
        style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        {renderExercisePage('exercise-current')}
        <View key="rest-screen" style={{ width: screenWidth, height: workoutViewportHeight || undefined, alignSelf: 'stretch',
          overflow: 'hidden', backgroundColor: MOVEKIT_VIDEO_BACKGROUND }}>
          {activeMoveKit && <View pointerEvents="none" accessible={false} accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
              alignItems: 'center', justifyContent: 'center' }}>
            <Image key={activeMoveKit.slug} source={activeMoveKit.poster} contentFit="contain" cachePolicy="memory-disk" accessible={false}
              style={{ width: restPosterWidth, aspectRatio: 16 / 9 }} />
            <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(236,236,233,0.6)' }} />
          </View>}
          <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, gap: 12 }}>
            <Text style={[s.heading, { color: SLIDESHOW_TEXT, textAlign: 'center' }]}>{afterGuidedWarmup ? 'Warm-up complete' : 'Rest'}{session.restPausedSeconds !== null ? ' · paused' : ''}</Text>
            {afterGuidedWarmup && <Text style={[s.muted, { color: SLIDESHOW_MUTED }]}>Rest before your workout starts</Text>}
            <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Decrease rest by 15 seconds" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => adjustRest(-15)}
                style={[s.button, { width: 64, minHeight: 48, flexShrink: 0, paddingHorizontal: 4, backgroundColor: color(Colors.surfaceLight) }, busy && s.disabled]}>
                <Text style={s.label}>−15s</Text>
              </TouchableOpacity>
              <Text accessibilityLabel={`Rest timer ${clock(restRemaining)}`} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
                style={[s.timer, { color: SLIDESHOW_TEXT, flex: 1, fontSize: 50 }]}>{clock(restRemaining)}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Increase rest by 15 seconds" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => adjustRest(15)}
                style={[s.button, { width: 64, minHeight: 48, flexShrink: 0, paddingHorizontal: 4, backgroundColor: color(Colors.surfaceLight) }, busy && s.disabled]}>
                <Text style={s.label}>+15s</Text>
              </TouchableOpacity>
            </View>
            <View style={{ alignItems: 'center', gap: 4 }}>
              <Text style={[s.label, { color: SLIDESHOW_TEXT, fontSize: 15 }]}>Up next</Text>
              <Text numberOfLines={2} style={[s.heading, { color: SLIDESHOW_TEXT, fontSize: 18, textAlign: 'center' }]}>{activeExercise?.name ?? 'Workout complete'}</Text>
            </View>
          </ScrollView>
          <View style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 10,
            paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderTopColor: '#CFD1D1', backgroundColor: MOVEKIT_VIDEO_BACKGROUND }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={session.restPausedSeconds !== null ? 'Resume rest timer' : 'Pause rest timer'} accessibilityState={{ disabled: busy }} disabled={busy} onPress={toggleRestPause}
              style={[s.button, { flex: 1, minHeight: 50, paddingHorizontal: 8, flexDirection: 'row', gap: 6,
                backgroundColor: color(Colors.surfaceLight), borderColor: color(Colors.border) }, busy && s.disabled]}>
              <Ionicons name={session.restPausedSeconds !== null ? 'play' : 'pause'} size={18} color={color(Colors.text)} />
              <Text numberOfLines={1} adjustsFontSizeToFit style={[s.label, { fontSize: 16, color: color(Colors.text) }]}>{session.restPausedSeconds !== null ? 'Resume' : 'Pause'}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Skip rest" accessibilityState={{ disabled: busy }} disabled={busy} onPress={skipRest}
              style={[s.button, s.primary, { flex: 1, minHeight: 50, paddingHorizontal: 8, flexDirection: 'row', gap: 6 }, busy && s.disabled]}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[s.primaryText, { fontSize: 16, color: '#FFFFFF' }]}>Skip Rest</Text>
              <Ionicons name="play-skip-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
      {!!error && <Text accessibilityRole="alert" style={[s.error, { color: '#9D3324', paddingHorizontal: 16 }]}>{error}</Text>}
    </> : <View style={s.content}>
      {!!error && <Text accessibilityRole="alert" style={[s.error, { color: '#9D3324' }]}>{error}</Text>}
      <View style={{ backgroundColor: color(Colors.surface) }}><WorkoutButton title="Retry loading" onPress={() => setRetry(value => value + 1)} /></View>
    </View>}
    {loggingExercise && session && owner && <WorkoutVoiceLogger key={`${session.id}:${loggingExercise.id}`} completionMode
      owner={owner} sessionId={session.id} exercise={loggingExercise} onClose={() => setLoggingId(null)} onConfirm={confirmExercise} />}
    {setEntry && setEntryExercise && !setEntry.timed && <WorkoutSetWheelPicker
      visible={setVoicePhase === 'none'} exerciseName={setEntryExercise.name} setNumber={setEntry.setNumber}
      reps={setEntry.reps} weight={setEntry.weight} unit={setEntry.unit} showWeight={exerciseTracksWeight(setEntryExercise)}
      disabled={busy} onSave={saveSetEntry} onClose={closeSetEntry} onVoiceNotes={requestSetVoice} onDismiss={setEntryDismissed} />}
    {setEntry && setEntryExercise && setEntry.timed && <Modal visible={setVoicePhase === 'none'} animationType="fade"
      onRequestClose={closeSetEntry} onDismiss={setEntryDismissed}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.screen, { paddingTop: insets.top }]}>
        <View style={s.header}><WorkoutButton title="Cancel" disabled={busy} onPress={closeSetEntry} /><Text style={s.title}>Set {setEntry.setNumber}</Text></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
          <Text style={s.heading}>{setEntryExercise.name}</Text>
          <Text style={s.label}>Hold duration (seconds)</Text>
          <TextInput accessibilityLabel={`Set ${setEntry.setNumber} hold duration in seconds`} keyboardType="number-pad" value={timedSecondsText}
            editable={!busy} placeholder="Seconds" placeholderTextColor={color(Colors.textSecondary)} maxLength={5} style={s.input}
            onChangeText={text => { setTimedSecondsText(text); setSetEntry(previous => previous ? { ...previous, reps: null, seconds: readNumber(text) } : previous); }} />
          {exerciseTracksWeight(setEntryExercise) && <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={s.label}>Weight</Text><View style={{ flexDirection: 'row', gap: 6 }}>{(['lb', 'kg'] as const).map(unit =>
                <TouchableOpacity key={unit} accessibilityRole="radio" accessibilityLabel={`Weight unit ${unit}`} accessibilityState={{ checked: setEntry.unit === unit }}
                  disabled={busy} onPress={() => changeTimedUnit(unit)} style={[s.chip, setEntry.unit === unit && s.selected]}><Text style={s.label}>{unit}</Text></TouchableOpacity>)}</View>
            </View>
            <TextInput accessibilityLabel={`Set ${setEntry.setNumber} weight in ${setEntry.unit}`} keyboardType="decimal-pad" value={timedWeightText}
              editable={!busy} placeholder="Weight" placeholderTextColor={color(Colors.textSecondary)} maxLength={8} style={s.input}
              onChangeText={text => { setTimedWeightText(text); setSetEntry(previous => previous ? { ...previous, weight: readNumber(text) } : previous); }} />
          </>}
          <WorkoutButton title="Voice Notes" disabled={busy} onPress={() => requestSetVoice()} />
          {!!setEntryError && <Text accessibilityRole="alert" style={s.error}>{setEntryError}</Text>}
          <WorkoutButton title={busy ? 'Saving…' : 'Save set'} primary disabled={busy}
            onPress={() => { void saveSetEntry().catch(() => {}); }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>}
    {setEntry && setVoiceExercise && owner && <WorkoutSetVoiceDraft visible={setVoicePhase === 'open'} owner={owner}
      exercise={setVoiceExercise} setId={setEntry.setId} setNumber={setEntry.setNumber} onApply={applySetVoice}
      onClose={closeSetVoice} onDismiss={setVoiceDismissed} />}
    {session && <Modal visible={showExerciseList} animationType="slide" onRequestClose={() => setShowExerciseList(false)}>
      <View style={[s.screen, { paddingTop: insets.top }]}>
        <View style={s.header}><WorkoutButton title="Back to workout" primary onPress={() => setShowExerciseList(false)} /><Text style={s.title}>Workout summary</Text></View>
        <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
          <Text style={s.muted}>{completedCount} of {session.plan.exercises.length} exercises completed{skippedCount ? ` · ${skippedCount} skipped` : ''}. Choose any unfinished exercise to continue.</Text>
          {session.plan.exercises.filter(exercise => !isComplete(exercise)).map(exercise => {
            const progress = exerciseProgress(exercise);
            const cooldownLocked = !canStartSessionExercise(session, exercise);
            const count = exercise.stage === 'strength' ? `${progress.done} of ${exercise.sets.length} sets` : progress.status;
            return <TouchableOpacity key={exercise.id} accessibilityRole="button" accessibilityLabel={`${exercise.name}, ${cooldownLocked ? COOLDOWN_LOCK_MESSAGE : `${progress.status}, ${count}`}`}
              accessibilityState={{ disabled: busy || cooldownLocked }} disabled={busy || cooldownLocked}
              onPress={() => { setShowExerciseList(false); resumeAtExercise(exercise); }}
              style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }, (busy || cooldownLocked) && s.disabled]}>
              <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise} size={58} decorative />
              <View style={{ flex: 1, gap: 4 }}><Text style={s.heading}>{exercise.name}</Text><Text style={s.muted}>{cooldownLocked ? COOLDOWN_LOCK_MESSAGE : `${progress.status} · ${count}`}</Text></View>
              <Ionicons name={cooldownLocked ? 'lock-closed-outline' : 'chevron-forward'} size={20} color={color(Colors.primary)} />
            </TouchableOpacity>;
          })}
          {!!(completedCount + skippedCount) && <>
            <View style={{ height: 1, backgroundColor: Colors.border, marginTop: 8 }} />
            <Text style={s.heading}>{skippedCount ? 'Completed and skipped' : 'Completed'}</Text>
            {session.plan.exercises.filter(isComplete).map(exercise => <View key={exercise.id} style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 12, opacity: 0.78 }]}>
              <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise} size={48} decorative />
              <Text style={[s.heading, { flex: 1 }]}>{exercise.name}</Text>
              <Text style={s.label}>{isSkipped(exercise) ? 'Skipped' : 'Completed'}</Text>
              <Ionicons name={isSkipped(exercise) ? 'play-skip-forward-outline' : 'checkmark-circle'} size={20} color={isSkipped(exercise) ? color(Colors.textSecondary) : '#438A55'} />
            </View>)}
          </>}
          {renderTemplateChoices()}
          {session.plan.exercises.length > 0 && session.plan.exercises.every(isComplete) && <WorkoutButton title="Finish workout" primary disabled={busy} onPress={() => { setShowExerciseList(false); requestFinish(); }} />}
          {!session.plan.exercises.length && <Text style={s.muted}>No exercises in this workout yet.</Text>}
        </ScrollView>
      </View>
    </Modal>}
    {formGuideExercise && <WorkoutExerciseFormGuide key={`${session?.id}:${formGuideExercise.id}`} exercise={formGuideExercise}
      active={!!formGuideExercise} onClose={() => setFormGuideExerciseId(null)} />}
    {swapTarget && session?.id === swapTarget.sessionId && activeExercise?.id === swapTarget.exerciseId && <WorkoutSwapPicker
      key={`${swapTarget.sessionId}:${swapTarget.exerciseId}`} exercise={activeExercise} busy={busy}
      availableEquipment={session.plan.availableEquipment} healthRestrictions={session.plan.healthRestrictions}
      equipmentSelectionRequired={session.plan.customTemplate === true || session.plan.availableEquipment === undefined}
      onClose={() => { if (!locked.current) setSwapTarget(null); }} onSelect={applyLiveSwap} />}
    {addExerciseRequest && <WorkoutSessionExerciseEditor key={`${session?.id}:${addExerciseRequest.stage}:${addExerciseRequest.muscle ?? ''}`}
      owner={owner!} customOnly initialExercise={addExerciseRequest.exercise} stage={addExerciseRequest.stage} muscle={addExerciseRequest.muscle}
      availableEquipment={session?.plan.availableEquipment} healthRestrictions={session?.plan.healthRestrictions}
      onClose={() => setAddExerciseRequest(null)} onSave={addSessionExercise} />}
    {showLeaveConfirmation && <View accessibilityViewIsModal importantForAccessibility="yes"
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 100,
        backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center',
        paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12,
        paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }}>
      <ScrollView style={{ flexGrow: 0, width: '100%', maxWidth: 500, borderRadius: 18, backgroundColor: color(Colors.surface) }}
        contentContainerStyle={{ padding: 18, gap: 12 }}>
        <Text accessibilityRole="header" style={s.heading}>Leave session?</Text>
        <Text style={s.text}>Save and exit completes today's workout using only the work you logged. Discard and exit deletes this session and its logged sets. Your workout plan stays saved.</Text>
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        {busy && <ActivityIndicator accessibilityLabel="Saving workout" color={color(Colors.primary)} />}
        <WorkoutButton title="Save and exit" primary disabled={busy} onPress={() => { void exitSession(false); }} />
        <WorkoutButton title="Discard and exit" disabled={busy} onPress={() => { void exitSession(true); }} />
        <WorkoutButton title="Keep working" disabled={busy} onPress={() => {
          setShowLeaveConfirmation(false); resumeMoveKit(activeMoveKitKey);
        }} />
      </ScrollView>
    </View>}
  </View>;
}
