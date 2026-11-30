import { useEffect, useRef, useState } from 'react';
import { useWorkoutFormNarration } from './useWorkoutFormNarration';
import { advanceGuidedMovement, getGuidedMovementSeconds, pauseGuidedMovement, skipGuidedMovement, startGuidedMovement } from '@/src/workouts/guidedRoutineSession';
import { isWorkoutExerciseComplete, secondsLeft } from '@/src/workouts/domain';
import { nextSessionExerciseIndex } from '@/src/workouts/sessionStages';
import type { WorkoutExercise, WorkoutSession } from '@/src/workouts/types';
import { getExerciseFormCoaching } from '@/src/workouts/formCoaching';
import shared from '@/src/workouts/coachingShared.json';

export interface GuidedMovementPosition {
  sessionId: string;
  exerciseId: string;
  movementExerciseId: string | null;
  until: number | null;
  paused: number | null;
  /** Reapply the explicit skip to the latest stored session after ownership checks. */
  action?: 'skip';
  isCurrent: () => boolean;
}

export function guidedMovementLabel(exercise: WorkoutExercise): string {
  const side = exercise.guidedRoutine?.side;
  const name = exercise.name.replace(/\s+\((left|right) side\)$/i, ', $1 side');
  return side && !name.toLowerCase().includes(`${side} side`) ? `${name}, ${side} side` : name;
}

/** Only a visible, actually playing demo consumes movement time. */
export function useGuidedRoutinePlayback({ owner, session, exercise, visible, playable, screenActive, disabled, voiceEnabled, persist }: {
  owner: string | undefined; session: WorkoutSession | null; exercise: WorkoutExercise | undefined;
  visible: boolean; playable: boolean; screenActive: boolean; disabled: boolean; voiceEnabled: boolean;
  persist: (next: WorkoutSession, expected: GuidedMovementPosition) => Promise<void>;
}) {
  const seconds = exercise ? getGuidedMovementSeconds(exercise) : null;
  const key = owner && session && exercise && seconds !== null ? `${owner}:${session.id}:${exercise.id}` : null;
  const [pausedKey, setPausedKey] = useState<string | null>(null);
  const [failure, setFailure] = useState('');
  const [skipping, setSkipping] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [cue, setCue] = useState<{ text: string; key: string; boundary: boolean } | null>(null);
  const [now, setNow] = useState(Date.now());
  const initialized = useRef<string | null>(null);
  const inFlight = useRef(false);
  const pendingDeadline = useRef<{ key: string; until: number } | null>(null);
  const suspension = useRef<{ key: string; until: number; at: number } | null>(null);
  const visit = useRef({ key, generation: 0 });
  if (visit.current.key !== key) visit.current = { key, generation: visit.current.generation + 1 };
  const started = useRef(new Set<string>());
  const announcedNext = useRef(new Set<string>());
  const previous = useRef<{ sessionId: string; exercise: WorkoutExercise } | null>(null);
  const wasPlaying = useRef(false);
  const mounted = useRef(true);
  const latest = useRef({ key, session, exercise, persist, screenActive, visible, disabled });
  latest.current = { key, session, exercise, persist, screenActive, visible, disabled };
  const paused = !!key && pausedKey === key;
  const initializing = initialized.current !== key;
  const bound = !!session && !!exercise && session.movementExerciseId === exercise.id;
  const remaining = seconds === null ? 0 : bound && session
    ? secondsLeft(session.movementUntil, session.movementPausedSeconds) : seconds;
  const runningUntil = (bound ? session?.movementUntil : null)
    ?? (pendingDeadline.current?.key === key ? pendingDeadline.current.until : null);
  if (key && runningUntil != null && (!visible || !playable || paused || disabled)
    && (suspension.current?.key !== key || suspension.current.until !== runningUntil)) {
    // Remember when playback stopped even if a previous write still owns the
    // save lock. That storage delay cannot consume unseen movement seconds.
    suspension.current = { key, until: runningUntil, at: Date.now() };
  }
  if (!key || bound && session?.movementUntil === null && pendingDeadline.current?.key !== key) suspension.current = null;
  useEffect(() => {
    mounted.current = true;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => { mounted.current = false; clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (initialized.current === key) return;
    initialized.current = key;
    setFailure(''); wasPlaying.current = false;
    setPausedKey(key && bound && session?.movementPausedSeconds !== null ? key : null);
  }, [key, bound, session?.movementPausedSeconds]);
  useEffect(() => {
    const before = previous.current;
    if (before && session && before.sessionId === session.id && before.exercise.id !== exercise?.id
      && before.exercise.guidedRoutine && isWorkoutExerciseComplete(session, before.exercise)
      && before.exercise.stage !== exercise?.stage) {
      const warmup = before.exercise.stage === 'warmup';
      setCue({ key: `${owner}:${session.id}:${before.exercise.id}:boundary`, boundary: true,
        text: warmup ? shared.warmupComplete : shared.cooldownComplete });
    }
    previous.current = session && exercise ? { sessionId: session.id, exercise } : null;
  }, [owner, session?.id, exercise?.id]);
  useEffect(() => {
    // Buffering may report not-playing before navigation/AppState updates.
    // Keep this latch until visibility ends so that ordering cannot silently
    // resume a movement after the user leaves the workout.
    if (!visible) {
      if (key && wasPlaying.current) setPausedKey(key);
      wasPlaying.current = false;
    } else if (key && playable && !paused) wasPlaying.current = true;
  }, [key, visible, playable, paused]);
  useEffect(() => {
    if (!key || !session || !exercise || seconds === null || initializing || disabled || inFlight.current
      || session.status !== 'active' || isWorkoutExerciseComplete(session, exercise)) return;
    let next = session;
    const transitionNow = Date.now();
    const stopped = suspension.current?.key === key && suspension.current.until === session.movementUntil ? suspension.current : null;
    if (!visible || !playable || paused || stopped) {
      if (bound && session.movementUntil !== null) next = pauseGuidedMovement(session, exercise.id, stopped?.at ?? transitionNow);
    } else if (bound && session.movementUntil !== null && remaining <= 0) {
      next = advanceGuidedMovement(session, exercise.id, transitionNow);
    } else {
      next = startGuidedMovement(session, exercise.id, transitionNow);
    }
    if (next === session) return;
    const generation = visit.current.generation;
    const expected: GuidedMovementPosition = { sessionId: session.id, exerciseId: exercise.id,
      movementExerciseId: session.movementExerciseId ?? null, until: session.movementUntil, paused: session.movementPausedSeconds,
      isCurrent: () => mounted.current && latest.current.key === key && visit.current.generation === generation };
    pendingDeadline.current = next.movementUntil !== null ? { key, until: next.movementUntil } : null;
    inFlight.current = true;
    setTransitioning(true);
    void persist(next, expected).catch(error => {
      if (!expected.isCurrent()) return;
      setPausedKey(key);
      setFailure(error instanceof Error ? error.message : 'Could not save movement progress. Resume to retry.');
    }).finally(() => {
      inFlight.current = false; pendingDeadline.current = null;
      if (mounted.current) { setTransitioning(false); setNow(Date.now()); }
    });
  }, [key, session, exercise, seconds, initializing, disabled, visible, playable, paused, bound, remaining, now]);
  useEffect(() => {
    if (!key || !session || !exercise || !visible || !playable || paused || !bound || session.movementUntil === null) return;
    if (!started.current.has(key)) {
      started.current.add(key);
      const formCue = getExerciseFormCoaching(exercise, { context: 'workout' }).cues[0] || shared.guidedFallback;
      setCue({ key: `${key}:start`, boundary: false, text: `${guidedMovementLabel(exercise)}. ${formCue}` });
    }
    if (remaining > 0 && remaining <= 5 && !announcedNext.current.has(key)) {
      announcedNext.current.add(key);
      const nextIndex = nextSessionExerciseIndex(session, session.exerciseIndex);
      const next = nextIndex >= 0 ? session.plan.exercises[nextIndex] : undefined;
      setCue({ key: `${key}:next`, boundary: false, text: next && next.guidedRoutine?.kind === exercise.guidedRoutine?.kind
        ? `Next, ${guidedMovementLabel(next)}.`
        : `${exercise.stage === 'warmup' ? 'Warm-up' : 'Cool-down'} finishes in ${remaining} ${remaining === 1 ? 'second' : 'seconds'}.` });
    }
  }, [key, session, exercise, visible, playable, paused, bound, remaining, seconds]);
  const narration = useWorkoutFormNarration({ text: cue?.text ?? '', onceKey: cue?.key,
    active: voiceEnabled && screenActive && !!cue && (cue.boundary || !!key && cue.key.startsWith(`${key}:`) && visible && playable && !paused) });
  const skipCurrent = () => {
    const current = latest.current;
    if (!key || current.key !== key || !current.session || !current.exercise || !current.screenActive || !current.visible
      || current.disabled || inFlight.current) return;
    const next = skipGuidedMovement(current.session, current.exercise.id);
    if (next === current.session) return;
    const generation = ++visit.current.generation;
    const expected: GuidedMovementPosition = { sessionId: current.session.id, exerciseId: current.exercise.id,
      movementExerciseId: current.session.movementExerciseId ?? null, until: current.session.movementUntil,
      paused: current.session.movementPausedSeconds, action: 'skip',
      isCurrent: () => mounted.current && latest.current.key === key && visit.current.generation === generation
        && latest.current.screenActive && latest.current.visible };
    inFlight.current = true;
    pendingDeadline.current = null; suspension.current = null;
    setPausedKey(key); setCue(null); setFailure(''); setSkipping(true);
    void narration.stop();
    void current.persist(next, expected).catch(error => {
      if (!expected.isCurrent()) return;
      setFailure(error instanceof Error ? error.message : 'Could not skip this movement. Try Skip again or resume.');
    }).finally(() => {
      inFlight.current = false; pendingDeadline.current = null;
      if (mounted.current) { setSkipping(false); setNow(Date.now()); }
    });
  };
  const controlFromWatch = async (action: 'pauseMovement' | 'resumeMovement' | 'skipMovement', exerciseId: string) => {
    const current = latest.current;
    if (!key || current.key !== key || !current.session || !current.exercise || current.exercise.id !== exerciseId
      || !current.screenActive || !current.visible || current.disabled || inFlight.current
      || isWorkoutExerciseComplete(current.session, current.exercise)) {
      throw new Error('Keep the current movement open on your iPhone and try again.');
    }
    const before = current.session;
    const next = action === 'skipMovement' ? skipGuidedMovement(before, exerciseId)
      : action === 'resumeMovement' ? startGuidedMovement(before, exerciseId)
      : before.movementExerciseId === exerciseId && before.movementUntil != null
        ? pauseGuidedMovement(before, exerciseId)
        : { ...before, movementExerciseId: exerciseId, movementUntil: null,
          movementPausedSeconds: before.movementExerciseId === exerciseId
            ? before.movementPausedSeconds ?? seconds : seconds };
    if (action === 'skipMovement' && next === before) throw new Error('This movement cannot be skipped right now. Try again.');
    const generation = ++visit.current.generation;
    const expected: GuidedMovementPosition = { sessionId: before.id, exerciseId,
      movementExerciseId: before.movementExerciseId ?? null, until: before.movementUntil,
      paused: before.movementPausedSeconds, ...(action === 'skipMovement' ? { action: 'skip' as const } : {}),
      isCurrent: () => mounted.current && latest.current.key === key && visit.current.generation === generation
        && latest.current.screenActive && latest.current.visible };
    inFlight.current = true;
    pendingDeadline.current = null; suspension.current = null;
    setPausedKey(action === 'resumeMovement' ? null : key);
    setFailure('');
    if (action !== 'resumeMovement') { setCue(null); void narration.stop(); }
    try {
      if (next !== before) await current.persist(next, expected);
    } catch (error) {
      setPausedKey(key);
      throw error;
    } finally {
      inFlight.current = false;
      if (mounted.current) setNow(Date.now());
    }
  };
  return { enabled: seconds !== null, paused, remaining, failure, narration, skipping, transitioning, skipCurrent, controlFromWatch,
    waitingForVideo: seconds !== null && !paused && !playable,
    togglePause: () => { if (!key) return; setFailure(''); setPausedKey(current => current === key ? null : key); },
  };
}
