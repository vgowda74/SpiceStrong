import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { isWorkoutFormSpeechBusy, speakWorkoutFormSpeech, stopWorkoutFormSpeech } from '@/services/workoutFormSpeech';
import shared from '@/src/workouts/coachingShared.json';

/** One reminder per unfinished set, after a minute of visible, unmuted workout time. */
export function useWorkoutSetReminder({ setKey, active }: { setKey: string | undefined; active: boolean }) {
  const owner = useRef(Symbol('workout-set-reminder'));
  const latest = useRef({ setKey, active }); latest.current = { setKey, active };
  const sets = useRef(new Map<string, { elapsed: number; reminded: boolean }>());
  useEffect(() => {
    if (!setKey || !active) return;
    const record = sets.current.get(setKey) ?? { elapsed: 0, reminded: false };
    sets.current.set(setKey, record);
    if (record.reminded) return;
    let previous = Date.now();
    let pending = false;
    let alive = true;
    const valid = () => alive && latest.current.active && latest.current.setKey === setKey
      && AppState.currentState === 'active';
    const timer = setInterval(() => {
      if (!valid()) { previous = Date.now(); return; }
      const now = Date.now();
      // Do not count an OS suspension as a minute of active workout time.
      record.elapsed += Math.min(Math.max(now - previous, 0), 1500); previous = now;
      if (record.elapsed < 60_000 || record.reminded || pending || isWorkoutFormSpeechBusy()) return;
      pending = true;
      void speakWorkoutFormSpeech(owner.current, shared.setReminder, {
        onceKey: `${setKey}:completion-reminder`, isCurrent: valid, onlyIfIdle: true,
        onStart: () => { if (valid()) record.reminded = true; },
        onDone: () => { record.reminded = true; pending = false; },
        onStopped: () => { pending = false; }, onError: () => { pending = false; },
      });
    }, 1000);
    return () => { alive = false; clearInterval(timer); void stopWorkoutFormSpeech(owner.current); };
  }, [setKey, active]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') void stopWorkoutFormSpeech(owner.current);
    });
    return () => { listener.remove(); void stopWorkoutFormSpeech(owner.current); };
  }, []);
}
