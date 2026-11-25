import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { assertAccount } from '@/services/accountData';
import { getFitnessProfile } from '@/services/fitnessProfileService';
import { drainCompletedWatchWorkoutHealthSummaries } from '@/services/watchWorkoutHealthService';
import { acknowledgeWatchWorkoutCommand, pendingWatchWorkoutCommands, publishWatchWorkoutSnapshot,
  requestWatchWorkoutStart, watchWorkoutAvailable } from '@/services/watchWorkoutService';
import { getActiveVideoTracking, getVideoTrackingSession, startVideoTracking, stopVideoTracking,
  type VideoTrackingSession } from '@/services/workoutVideoTrackingService';
import type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
import { localDay } from '@/src/workouts/domain';

function snapshot(run: VideoTrackingSession, age?: number) {
  return { mode: 'video', sessionId: run.id, status: run.status, videoTitle: run.title,
    activityType: run.activityType, startedAt: Date.parse(run.startedAt), age };
}

/** Sensor tracking is independent of the player's explicit Completed action. */
export function useVideoWatchTracking(owner: string | undefined, videoId: string | undefined,
  completion: WorkoutVideoCompletion | null, onCompletion: (value: WorkoutVideoCompletion) => void, enabled = true) {
  const focused = useIsFocused();
  const [run, setRun] = useState<VideoTrackingSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [heartRate, setHeartRate] = useState<{ bpm: number; capturedAt: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const alive = useRef(true); const focus = useRef(focused); focus.current = focused;
  const currentRun = useRef(run); const epoch = useRef(0); const lock = useRef(false);
  const age = useRef<number | undefined>(undefined);
  const ending = useRef(new Set<string>());
  const stops = useRef(new Map<string, Promise<VideoTrackingSession>>());
  const completed = useRef(onCompletion); completed.current = onCompletion;
  const linkedRun = completion?.trackingSessionId;

  const accept = useCallback((value: VideoTrackingSession) => {
    if (!alive.current || value.videoId !== videoId) return;
    // A slow restore must not reactivate a run whose stop already arrived.
    if (currentRun.current?.id === value.id && currentRun.current.status === 'ended' && value.status === 'active') return;
    currentRun.current = value; setRun(value);
    if (value.status === 'ended') setHeartRate(null);
  }, [videoId]);

  const endRun = useCallback((value: VideoTrackingSession): Promise<VideoTrackingSession> => {
    if (!owner || value.status === 'ended') return Promise.resolve(value);
    const pending = stops.current.get(value.id);
    if (pending) return pending;
    ending.current.add(value.id);
    // Stop sensors even if saving encounters a network error. The durable Watch
    // finish command can retry its account-scoped save after reconnection.
    const request = (async () => {
      await publishWatchWorkoutSnapshot({ ...snapshot(value, age.current), status: 'ended' });
      const saved = await stopVideoTracking(owner, value.id);
      if (currentRun.current?.id === value.id) accept(saved);
      return saved;
    })();
    stops.current.set(value.id, request);
    const release = () => { if (stops.current.get(value.id) === request) stops.current.delete(value.id); };
    void request.then(release, release);
    return request;
  }, [owner, accept]);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; epoch.current += 1; };
  }, []);

  useEffect(() => {
    if (!focused || !owner || !videoId) return;
    let current = true; const revision = epoch.current;
    void getActiveVideoTracking(owner).then(async active => {
      const saved = active?.videoId === videoId ? active : enabled && linkedRun ? await getVideoTrackingSession(owner, linkedRun) : null;
      if (!current || !alive.current || revision !== epoch.current) {
        // Leaving before the initial lookup resolves must still retire a run
        // discovered after the route's ordinary cleanup already happened.
        if (active?.videoId === videoId && (!focus.current || !alive.current)) void endRun(active).catch(() => {});
        return;
      }
      if (!enabled) {
        // A meditation opened from an older build may still have a sensor run.
        // Retire it without starting tracking or attaching health to the timer.
        if (active?.videoId === videoId) await endRun(active);
        return;
      }
      if (saved && (active?.id === saved.id || !currentRun.current || currentRun.current.id === saved.id)) accept(saved);
      if (active && active.videoId !== videoId) setNotice('End the other video’s Watch tracking before starting this one.');
    }).catch(() => { /* Video playback never waits for Watch records. */ });
    return () => { current = false; };
  }, [focused, owner, videoId, linkedRun, enabled, accept, endRun]);

  useEffect(() => {
    if (!focused) return;
    return () => {
      epoch.current += 1;
      const active = currentRun.current;
      if (active?.status === 'active') void endRun(active).catch(() => {});
    };
  }, [focused, endRun]);

  useEffect(() => {
    if (!enabled || !focused || !owner) return;
    let current = true; let polling = false;
    const poll = async () => {
      if (polling || !current || !focus.current) return;
      polling = true;
      try {
        await drainCompletedWatchWorkoutHealthSummaries(owner, { onVideoTracking: (updated, savedCompletion) => {
          if (!current || !alive.current || !focus.current) return;
          if (currentRun.current?.id === updated.id) {
            accept(updated);
            if (updated.status === 'ended') {
              ending.current.add(updated.id);
              void publishWatchWorkoutSnapshot(snapshot(updated, age.current));
            }
          }
          if (savedCompletion?.videoId === videoId
            && savedCompletion.completedDate === localDay(new Date().toISOString())) completed.current(savedCompletion);
        } });
        if (!current || !focus.current) return;
        for (const command of await pendingWatchWorkoutCommands()) {
          if (!current || !focus.current) return;
          const active = currentRun.current;
          if (command.type !== 'heartRate' || !active || command.sessionId !== active.id) continue;
          await assertAccount(owner);
          if (!current || !focus.current) return;
          const time = Date.now();
          if (active.status === 'active' && !ending.current.has(active.id)
            && typeof command.heartRate === 'number' && Number.isFinite(command.heartRate)
            && command.heartRate >= 20 && command.heartRate <= 300
            && typeof command.capturedAt === 'number' && Number.isFinite(command.capturedAt)
            && command.capturedAt >= time - 30_000 && command.capturedAt <= time + 5_000) {
            const next = { bpm: Math.round(command.heartRate), capturedAt: command.capturedAt };
            setHeartRate(previous => !previous || next.capturedAt >= previous.capturedAt ? next : previous);
          }
          // Foreign sessions belong to their own screens. Only this exact run's
          // transient readings may be removed by the video player.
          await acknowledgeWatchWorkoutCommand(command.id);
        }
      } catch { /* Durable summaries remain queued until a later successful save. */ }
      finally { polling = false; }
    };
    void poll(); const timer = setInterval(() => { setNow(Date.now()); void poll(); }, 1800);
    return () => { current = false; clearInterval(timer); };
  }, [enabled, focused, owner, videoId, accept]);

  const start = async () => {
    if (!enabled || !owner || !videoId || lock.current || !focus.current) return;
    lock.current = true; const revision = ++epoch.current; setBusy(true); setNotice('');
    const valid = () => alive.current && focus.current && revision === epoch.current;
    let started: VideoTrackingSession | null = null;
    try {
      const available = await watchWorkoutAvailable();
      if (!valid()) return;
      if (!available.supported) {
        setNotice('Watch tracking isn’t available in this phone build. You can continue the video without tracking.'); return;
      }
      if (!available.paired) {
        setNotice('No paired Apple Watch was detected. You can continue the video without tracking.'); return;
      }
      if (!available.installed) {
        setNotice('SpiceStrong wasn’t detected on your paired Watch. If it’s already installed, open it on the Watch and try again.'); return;
      }
      if (available.videoTrackingSupported !== true) {
        setNotice('Video tracking support hasn’t been confirmed. Open the updated SpiceStrong app on your Watch, then try again.'); return;
      }
      const profile = await getFitnessProfile().catch(() => null);
      if (!valid()) return;
      age.current = profile && Number.isFinite(profile.age) && profile.age >= 13 && profile.age <= 120 ? profile.age : undefined;
      started = await startVideoTracking(owner, videoId);
      if (!valid()) { await endRun(started); return; }
      ending.current.delete(started.id); accept(started); setHeartRate(null);
      const accepted = await publishWatchWorkoutSnapshot(snapshot(started, age.current));
      if (!valid()) { await endRun(started); return; }
      if (!accepted) {
        await endRun(started);
        setNotice('The Watch could not accept video tracking. Open the updated Watch app and try again.'); return;
      }
      const opened = await requestWatchWorkoutStart();
      if (valid()) setNotice(opened ? 'Watch tracking requested. Allow Health access on your Watch.' : 'Open SpiceStrong on your Watch to begin tracking.');
    } catch (failure) {
      if (valid()) setNotice(failure instanceof Error ? failure.message : 'Could not start Watch tracking. Please try again.');
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  };

  const stop = async (): Promise<VideoTrackingSession | null> => {
    if (!owner || !videoId) return null;
    const known = currentRun.current;
    if (known?.status === 'ended') return known;
    if (lock.current) throw new Error('Please wait for Watch tracking to finish starting.');
    lock.current = true; epoch.current += 1; setBusy(true); setNotice('');
    try {
      // Completed may be tapped before the background restore finishes. Resolve
      // the exact video first so it cannot leave sensors running or lose its link.
      const active = known ?? await getActiveVideoTracking(owner);
      if (!active || active.videoId !== videoId) return null;
      accept(active);
      const saved = await endRun(active);
      if (alive.current) setNotice('Watch tracking ended. Tap Completed when you finish the video.');
      return saved;
    } catch (failure) {
      if (alive.current) setNotice('Watch stop requested. Could not save tracking yet; tap End tracking to retry.');
      throw failure;
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  };

  const elapsed = run ? Math.max(0, Math.floor(((run.endedAt ? Date.parse(run.endedAt) : now) - Date.parse(run.startedAt)) / 1000)) : 0;
  return { run, busy, notice, start, stop,
    elapsed: `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`,
    heartRate: run?.status === 'active' && !ending.current.has(run.id) && heartRate && now - heartRate.capturedAt <= 30_000 ? heartRate.bpm : null };
}
