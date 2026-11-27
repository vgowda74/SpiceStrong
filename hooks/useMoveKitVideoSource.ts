import { useCallback, useEffect, useRef, useState } from 'react';
import type { AVPlaybackSource } from 'expo-av';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useAuth } from '@/src/auth/AuthProvider';
import type { WorkoutExercise } from '@/src/workouts/types';
import { getMoveKitVideoSource, prepareMoveKitWorkoutVideos, retainMoveKitVideoSource,
  type MoveKitPreparationProgress } from '@/services/moveKitVideoService';

/** Loading one clip never retains the preceding exercise/account's source. */
export function useMoveKitVideoSource(slug: string | undefined, active = true) {
  const owner = useAuth().session?.user.id ?? 'guest';
  const key = `${owner}:${slug ?? ''}:${active}`;
  const [attempt, setAttempt] = useState(0);
  const refresh = useRef<string | null>(null);
  const [state, setState] = useState<{ key: string; source: AVPlaybackSource | null; loading: boolean; error: string | null }>({ key: '', source: null, loading: false, error: null });
  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    let release: (() => void) | undefined;
    setState({ key, source: null, loading: !!slug && active, error: null });
    if (slug && active) {
      const forceRefresh = refresh.current === key;
      refresh.current = null;
      void getMoveKitVideoSource(slug, { signal: controller.signal, forceRefresh }).then(source => {
        if (!alive || controller.signal.aborted) return;
        if (typeof source === 'object' && source !== null && 'uri' in source && typeof source.uri === 'string') {
          release = retainMoveKitVideoSource(source.uri);
        }
        setState({ key, source, loading: false, error: null });
      }).catch(error => {
        if (alive && !controller.signal.aborted) setState({ key, source: null, loading: false,
          error: error instanceof Error ? error.message : 'Could not load this exercise video.' });
      });
    }
    return () => { alive = false; controller.abort(); release?.(); };
  }, [key, slug, active, attempt]);
  const retry = useCallback(() => { refresh.current = key; setAttempt(value => value + 1); }, [key]);
  return { source: state.key === key ? state.source : null,
    loading: state.key === key ? state.loading : !!slug && active,
    error: state.key === key ? state.error : null, retry };
}

/** A preparation lifecycle with explicit cancellation and real per-clip progress. */
export function useMoveKitWorkoutPreparation(exercises: readonly WorkoutExercise[], enabled = false, autoStart = true) {
  const owner = useAuth().session?.user.id ?? 'guest';
  const key = JSON.stringify([owner, exercises.map(exercise => [exercise.id, exercise.libraryId, exercise.name, exercise.equipment, exercise.video?.url])]);
  const latest = useRef(exercises); latest.current = exercises;
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<MoveKitPreparationProgress | null>(null);
  const manualKey = useRef<string | null>(null);
  const cancelledKey = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    setProgress(null);
    if (!enabled) { manualKey.current = null; return; }
    if ((!autoStart && manualKey.current !== key) || cancelledKey.current === key) return;
    const current = new AbortController(); controller.current = current;
    let alive = true;
    void prepareMoveKitWorkoutVideos(latest.current, { signal: current.signal, onProgress: value => {
      if (alive && !current.signal.aborted) setProgress(value);
    } }).then(value => { if (alive && !current.signal.aborted) setProgress(value); }).catch(error => {
      if (alive && !current.signal.aborted) setProgress({ status: 'error', total: 0, completed: 0, failed: 0,
        unmatched: 0, downloadedBytes: 0, totalBytes: null,
        error: error instanceof Error ? error.message : 'Could not prepare workout videos.' });
    });
    return () => { alive = false; current.abort(); if (controller.current === current) controller.current = null; };
  }, [key, enabled, autoStart, attempt]);
  useEffect(() => {
    if (progress?.status !== 'preparing') return;
    const tag = `movekit-preparation-${Math.random().toString(36).slice(2)}`;
    let alive = true;
    void activateKeepAwakeAsync(tag).then(() => { if (!alive) void deactivateKeepAwake(tag).catch(() => {}); }).catch(() => {});
    return () => { alive = false; void deactivateKeepAwake(tag).catch(() => {}); };
  }, [progress?.status]);
  const start = useCallback(() => { manualKey.current = key; cancelledKey.current = null; setAttempt(value => value + 1); }, [key]);
  const cancel = useCallback(() => {
    cancelledKey.current = key; controller.current?.abort();
    setProgress(current => current ? { ...current, status: 'cancelled', currentName: undefined, error: undefined } : null);
  }, [key]);
  return { progress, start, retry: start, cancel };
}
