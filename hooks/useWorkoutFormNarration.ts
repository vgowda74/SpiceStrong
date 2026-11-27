import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { speakWorkoutFormSpeech, stopWorkoutFormSpeech } from '@/services/workoutFormSpeech';

/** A visible, ready exercise gets one short cue; video loops never retrigger it. */
export function useWorkoutFormNarration({ text, active, onceKey }: {
  text: string; active: boolean; onceKey: string | undefined;
}) {
  const owner = useRef(Symbol('workout-slideshow-coaching'));
  const latest = useRef({ text, active, onceKey }); latest.current = { text, active, onceKey };
  const [error, setError] = useState(false);
  const stop = useCallback(() => stopWorkoutFormSpeech(owner.current), []);
  useEffect(() => {
    let alive = true;
    setError(false);
    if (active && text && onceKey) {
      void speakWorkoutFormSpeech(owner.current, text, {
        onceKey,
        isCurrent: () => alive && latest.current.active && latest.current.onceKey === onceKey
          && latest.current.text === text && AppState.currentState === 'active',
        onError: () => { if (alive && latest.current.active && latest.current.onceKey === onceKey) setError(true); },
      });
    }
    return () => { alive = false; void stop(); };
  }, [text, active, onceKey, stop]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', value => { if (value !== 'active') void stop(); });
    return () => { listener.remove(); void stop(); };
  }, [stop]);
  return { error, stop };
}
