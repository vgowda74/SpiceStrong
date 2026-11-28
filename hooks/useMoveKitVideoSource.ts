import { useCallback, useEffect, useRef, useState } from 'react';
import type { AVPlaybackSource } from 'expo-av';
import { AppState } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useAuth } from '@/src/auth/AuthProvider';
import type { WorkoutExercise } from '@/src/workouts/types';
import { getMoveKitPreviewVideoSource } from '@/services/moveKitPreviewService';
import { getMoveKitVideoSource, prepareMoveKitWorkoutVideos, retainMoveKitVideoSource,
  downloadMoveKitOfflineLibrary, getMoveKitOfflineLibraryStatus, MOVEKIT_LIBRARY_TOTAL_BYTES, MOVEKIT_LIBRARY_VIDEO_COUNT,
  type MoveKitPreparationProgress, type MoveKitOfflineLibraryProgress } from '@/services/moveKitVideoService';

function initialOfflineProgress(): MoveKitOfflineLibraryProgress {
  return { status: 'checking', total: MOVEKIT_LIBRARY_VIDEO_COUNT, completed: 0, storedBytes: 0,
    totalBytes: MOVEKIT_LIBRARY_TOTAL_BYTES, transferredBytes: 0, cachedBytes: 0, phase: 'checking' };
}

/** Loading one clip never retains the preceding exercise/account's source. */
export function useMoveKitVideoSource(slug: string | undefined, active = true, guestPreview = false) {
  const owner = useAuth().session?.user.id ?? 'guest';
  const key = `${owner}:${slug ?? ''}:${active}:${guestPreview}`;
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
      const request = owner === 'guest' && guestPreview
        ? getMoveKitPreviewVideoSource(slug, controller.signal, forceRefresh)
        : getMoveKitVideoSource(slug, { signal: controller.signal, forceRefresh, accountId: owner === 'guest' ? undefined : owner });
      void request.then(source => {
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
  }, [key, owner, slug, active, attempt, guestPreview]);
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

/** Optional library download. Focus/account/background changes cancel it; nothing auto-resumes. */
export function useMoveKitOfflineLibrary(active: boolean) {
  const owner = useAuth().session?.user.id ?? null;
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const allowed = active && foreground && !!owner;
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const [state, setState] = useState<{ owner: string | null; running: boolean; progress: MoveKitOfflineLibraryProgress | null }>({ owner: null, running: false, progress: null });
  useEffect(() => {
    const listener = AppState.addEventListener('change', value => {
      if (value !== 'active') {
        generation.current += 1; controller.current?.abort(); controller.current = null;
        setState(previous => ({ ...previous, running: false, progress: previous.progress?.status === 'downloading'
          || previous.running ? { ...(previous.progress ?? initialOfflineProgress()), status: 'cancelled', currentName: undefined, phase: undefined, error: undefined } : previous.progress }));
      }
      setForeground(value === 'active');
    });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    const currentGeneration = ++generation.current;
    controller.current?.abort(); controller.current = null;
    if (!allowed || !owner) {
      setState({ owner, running: false, progress: null });
      return;
    }
    const current = new AbortController(); controller.current = current;
    setState({ owner, running: false, progress: initialOfflineProgress() });
    const valid = () => generation.current === currentGeneration && !current.signal.aborted;
    void getMoveKitOfflineLibraryStatus({ accountId: owner, signal: current.signal, onProgress: progress => {
      if (valid()) setState({ owner, running: false, progress });
    } }).then(progress => { if (valid()) setState({ owner, running: false, progress }); }).catch(error => {
      if (valid()) setState(previous => ({ owner, running: false, progress: { ...(previous.progress ?? initialOfflineProgress()), status: 'error', phase: undefined,
        error: error instanceof Error ? error.message : 'Could not check the offline library.' } }));
    });
    return () => { generation.current += 1; controller.current?.abort(); controller.current = null; };
  }, [owner, allowed]);
  const start = useCallback(() => {
    if (!allowed || !owner) return;
    const currentGeneration = ++generation.current;
    controller.current?.abort();
    const current = new AbortController(); controller.current = current;
    setState(previous => ({ owner, running: true, progress: previous.owner === owner && previous.progress
      ? { ...previous.progress, status: 'checking', phase: 'checking', error: undefined } : initialOfflineProgress() }));
    const valid = () => generation.current === currentGeneration && !current.signal.aborted;
    void downloadMoveKitOfflineLibrary({ accountId: owner, signal: current.signal, onProgress: progress => {
      if (valid()) setState({ owner, running: true, progress });
    } }).then(progress => { if (valid()) setState({ owner, running: false, progress }); }).catch(error => {
      if (valid()) setState(previous => ({ owner, running: false, progress: { ...(previous.progress ?? initialOfflineProgress()), status: 'error', phase: undefined,
        error: error instanceof Error ? error.message : 'Could not download the offline library.' } }));
    });
  }, [owner, allowed]);
  const cancel = useCallback(() => {
    generation.current += 1; controller.current?.abort(); controller.current = null;
    setState(previous => ({ ...previous, running: false, progress: previous.progress
      ? { ...previous.progress, status: 'cancelled', phase: undefined, currentName: undefined, error: undefined } : null }));
  }, []);
  const running = allowed && state.owner === owner && state.running;
  useEffect(() => {
    if (!running) return;
    const tag = `movekit-offline-${Math.random().toString(36).slice(2)}`;
    let alive = true;
    void activateKeepAwakeAsync(tag).then(() => { if (!alive) void deactivateKeepAwake(tag).catch(() => {}); }).catch(() => {});
    return () => { alive = false; void deactivateKeepAwake(tag).catch(() => {}); };
  }, [running]);
  return { progress: allowed && state.owner === owner ? state.progress : null, running, start, cancel };
}
