import { CURATED_WORKOUTS } from '@/src/data/curatedWorkouts';
import { WORKOUTS, type WorkoutCategory } from '@/src/data/workouts';
import { localDay, newId } from '@/src/workouts/domain';
import type { WorkoutSession } from '@/src/workouts/types';
import { assertAccount, readRecord } from './accountData';
import { supabase } from './supabase';
import { watchWorkoutHealthMetrics, type WorkoutHealthMetrics } from './workoutHealthMetrics';
import { getActiveWorkout } from './workoutPlannerService';

export interface VideoTrackingSession {
  id: string;
  videoId: string;
  title: string;
  creator: string;
  category: WorkoutCategory['id'];
  activityType: 'yoga' | 'mindAndBody' | 'other';
  startedAt: string;
  endedAt?: string;
  status: 'active' | 'ended';
  healthMetrics?: WorkoutSession['healthMetrics'];
}

const SESSION_KIND = 'workout_video_session';
const ACTIVE_KIND = 'workout_video_active';
const pendingStarts = new Map<string, Promise<VideoTrackingSession>>();

export function isVideoTrackingSessionId(value: unknown): value is string {
  return typeof value === 'string' && /^video:[A-Za-z0-9_-]{1,128}$/.test(value);
}

function text(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
}

function timestamp(value: unknown): number | null {
  if (typeof value !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseSession(value: unknown, id: string): VideoTrackingSession | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !isVideoTrackingSessionId(id)) return null;
  const saved = value as Record<string, unknown>;
  const startedAt = timestamp(saved.startedAt);
  const endedAt = timestamp(saved.endedAt);
  if (saved.id !== id || !text(saved.videoId, 128) || !text(saved.title, 1024) || !text(saved.creator, 240)
    || !WORKOUTS.some(category => category.id === saved.category) || startedAt === null
    || (saved.status !== 'active' && saved.status !== 'ended')
    || (saved.status === 'ended' && (endedAt === null || endedAt < startedAt))) return null;
  const activityType = saved.category === 'yoga' ? 'yoga' : saved.category === 'meditation' ? 'mindAndBody' : 'other';
  if (saved.activityType !== activityType) return null;
  const healthMetrics = watchWorkoutHealthMetrics(saved.healthMetrics);
  return {
    id, videoId: saved.videoId, title: saved.title, creator: saved.creator,
    category: saved.category as WorkoutCategory['id'], activityType,
    startedAt: new Date(startedAt).toISOString(), status: saved.status,
    ...(saved.status === 'ended' && endedAt !== null ? { endedAt: new Date(endedAt).toISOString() } : {}),
    ...(healthMetrics ? { healthMetrics } : {}),
  };
}

async function clearActivePointer(owner: string, id: string) {
  await assertAccount(owner);
  // A delayed stop for an older run must not clear a newer video's pointer.
  const { error } = await supabase.from('account_records').delete()
    .eq('user_id', owner).eq('kind', ACTIVE_KIND).eq('id', 'current').eq('value->>sessionId', id);
  if (error) throw new Error(error.message);
  await assertAccount(owner);
}

export async function getVideoTrackingSession(owner: string, id: string): Promise<VideoTrackingSession | null> {
  return (await getVideoTrackingSessionSnapshot(owner, id))?.session ?? null;
}

/** Revision accompanies health copying so an older replay cannot replace newer metrics. */
export async function getVideoTrackingSessionSnapshot(owner: string, id: string): Promise<{ session: VideoTrackingSession; revision: number } | null> {
  await assertAccount(owner);
  if (!isVideoTrackingSessionId(id)) return null;
  const value = await readRecord<unknown>(owner, SESSION_KIND, id);
  const session = parseSession(value, id);
  if (!session) return null;
  const revision = (value as Record<string, unknown>).trackingRevision;
  if (revision !== undefined && (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)) return null;
  return { session, revision: (revision as number | undefined) ?? 0 };
}

export async function getActiveVideoTracking(owner: string): Promise<VideoTrackingSession | null> {
  await assertAccount(owner);
  const pointer = await readRecord<{ sessionId?: unknown }>(owner, ACTIVE_KIND, 'current');
  if (!isVideoTrackingSessionId(pointer?.sessionId)) return null;
  const session = await getVideoTrackingSession(owner, pointer.sessionId);
  if (session?.status === 'active') return session;
  await clearActivePointer(owner, pointer.sessionId);
  return null;
}

async function createVideoTracking(owner: string, videoId: string): Promise<VideoTrackingSession> {
  await assertAccount(owner);
  if (await getActiveWorkout(owner)) throw new Error('Finish your current workout before tracking a workout video.');
  const active = await getActiveVideoTracking(owner);
  if (active) {
    if (active.videoId === videoId) return active;
    throw new Error('End your current video tracking before starting another video.');
  }
  const video = CURATED_WORKOUTS.find(item => item.id === videoId);
  if (!video) throw new Error('Choose a workout video from Discover Workouts.');
  const session: VideoTrackingSession = {
    id: `video:${newId()}`, videoId, title: video.title, creator: video.creator, category: video.category,
    activityType: video.category === 'yoga' ? 'yoga' : video.category === 'meditation' ? 'mindAndBody' : 'other',
    startedAt: new Date().toISOString(), status: 'active',
  };
  await assertAccount(owner);
  // One insert transaction claims the unique pointer and creates its run. A
  // competing start cannot overwrite an existing active pointer or leave a run.
  const { error } = await supabase.from('account_records').insert([
    { user_id: owner, kind: SESSION_KIND, id: session.id, day: localDay(session.startedAt), value: { ...session, trackingRevision: 1 } },
    { user_id: owner, kind: ACTIVE_KIND, id: 'current', value: { sessionId: session.id } },
  ]);
  if (error) {
    if (error.code === '23505') {
      const winner = await getActiveVideoTracking(owner);
      if (winner?.videoId === videoId) return winner;
      if (winner) throw new Error('End your current video tracking before starting another video.');
    }
    throw new Error(error.message);
  }
  await assertAccount(owner);
  return session;
}

/** Track sensors only. Opening/ending a run never completes the video. */
export async function startVideoTracking(owner: string, videoId: string): Promise<VideoTrackingSession> {
  if (!text(videoId, 128)) throw new Error('Choose a workout video from Discover Workouts.');
  // Serialize this account's concurrent starts without returning another video's
  // in-flight run to a caller that selected a different video.
  const pending = pendingStarts.get(owner);
  if (pending) {
    await pending;
    await assertAccount(owner);
    return startVideoTracking(owner, videoId);
  }
  const request = createVideoTracking(owner, videoId);
  pendingStarts.set(owner, request);
  try { return await request; }
  finally { if (pendingStarts.get(owner) === request) pendingStarts.delete(owner); }
}

async function endExistingRun(owner: string, id: string, incoming?: WorkoutHealthMetrics | null, watchEndedAt?: number): Promise<VideoTrackingSession | null> {
  await assertAccount(owner);
  if (!isVideoTrackingSessionId(id)) return null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const value = await readRecord<unknown>(owner, SESSION_KIND, id);
    const session = parseSession(value, id);
    if (!session) return null;
    const raw = value as Record<string, unknown>;
    const revision = raw.trackingRevision;
    if (revision !== undefined && (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)) {
      throw new Error('Could not update this video tracking record. Please reopen the video.');
    }
    const now = Date.now();
    const validWatchEnd = typeof watchEndedAt === 'number' && Number.isFinite(watchEndedAt)
      && watchEndedAt >= Date.parse(session.startedAt) && watchEndedAt <= now + 60_000;
    const endedAt = validWatchEnd ? new Date(watchEndedAt).toISOString() : session.endedAt ?? new Date(Math.max(now, Date.parse(session.startedAt))).toISOString();
    const healthMetrics = watchWorkoutHealthMetrics({ ...session.healthMetrics, ...incoming });
    const next: VideoTrackingSession = { ...session, status: 'ended', endedAt, ...(healthMetrics ? { healthMetrics } : {}) };
    await assertAccount(owner);
    let query = supabase.from('account_records').update({ value: { ...raw, ...next, trackingRevision: ((revision as number | undefined) ?? 0) + 1 } })
      .eq('user_id', owner).eq('kind', SESSION_KIND).eq('id', id);
    query = revision === undefined ? query.is('value->>trackingRevision', null) : query.eq('value->>trackingRevision', String(revision));
    const { data, error } = await query.select('value').maybeSingle();
    if (error) throw new Error(error.message);
    await assertAccount(owner);
    const saved = parseSession(data?.value, id);
    if (!saved) continue; // A simultaneous stop/summary won; merge its new value.
    await clearActivePointer(owner, id);
    return saved;
  }
  throw new Error('Video tracking changed while saving. Please try again.');
}

export async function stopVideoTracking(owner: string, id: string): Promise<VideoTrackingSession> {
  const saved = await endExistingRun(owner, id);
  if (!saved) throw new Error('This video tracking session is no longer available.');
  return saved;
}

/** Late summaries enrich existing runs only; they cannot recreate deleted data. */
export async function saveVideoTrackingHealthSummary(owner: string, id: string, metrics: WorkoutHealthMetrics | null, endedAt?: number): Promise<VideoTrackingSession | null> {
  return endExistingRun(owner, id, metrics, endedAt);
}
