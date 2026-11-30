import { useEffect, useRef } from 'react';
import { accountPreferences, assertAccount } from '@/services/accountData';
import { isWorkoutFormSpeechBusy, speakWorkoutFormSpeech, stopWorkoutFormSpeech } from '@/services/workoutFormSpeech';
import { progressionExerciseKey, progressionReviewSessions, PROGRESSION_VOICE_CUE } from '@/src/workouts/progression';
import type { WorkoutExercise, WorkoutSession } from '@/src/workouts/types';

export function useWorkoutProgressionNarration({ owner, exercise, history, sessionId, active }: {
  owner: string | undefined; exercise: WorkoutExercise | undefined; history: readonly WorkoutSession[];
  sessionId: string | undefined; active: boolean;
}) {
  const speaker = useRef(Symbol('progression-cue'));
  const ids = exercise ? progressionReviewSessions(exercise, history) : null;
  const identity = exercise ? progressionExerciseKey(exercise) : '';
  const window = ids?.join('|') ?? '';
  useEffect(() => {
    if (!owner || !sessionId || !active || !window) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const reviewed = window.split('|');
    const key = `strength_progression_reminder:${encodeURIComponent(identity)}`;
    const run = async () => {
      try {
        await assertAccount(owner);
        const last = await accountPreferences.getItem(key);
        // Wait for four further completed exposures after the previous reminder.
        if (cancelled || (last !== null && reviewed.includes(last))) return;
        if (isWorkoutFormSpeechBusy()) { retry = setTimeout(() => { void run(); }, 500); return; }
        await speakWorkoutFormSpeech(speaker.current, PROGRESSION_VOICE_CUE, {
          onceKey: JSON.stringify([owner, sessionId, identity, 'progression']), onlyIfIdle: true,
          isCurrent: () => !cancelled,
          onStart: () => {
            if (!cancelled) void assertAccount(owner).then(() => accountPreferences.setItem(key, reviewed[0])).catch(() => {});
          },
        });
      } catch { /* Optional guidance must never interrupt a workout. */ }
    };
    void run();
    return () => { cancelled = true; if (retry) clearTimeout(retry); void stopWorkoutFormSpeech(speaker.current); };
  }, [owner, sessionId, identity, window, active]);
}
