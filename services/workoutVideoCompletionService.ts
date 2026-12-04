import { getExploreWorkoutVideo } from './workoutDiscoveryService';
import { WORKOUTS, type WorkoutCategory } from '@/src/data/workouts';
import type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
import { assertAccount, listRecords, peekRecordList, readRecord, saveRecords, withRecordListInvalidation, type AccountRecord } from './accountData';
import { supabase } from './supabase';
import { watchWorkoutHealthMetrics } from './workoutHealthMetrics';
import { getVideoTrackingSession, getVideoTrackingSessionSnapshot, isVideoTrackingSessionId, type VideoTrackingSession } from './workoutVideoTrackingService';

const RECORD_KIND = 'workout_video_completion';
const pendingCompletions = new Map<string, Promise<WorkoutVideoCompletion>>();
type MeditationTiming = { startedAt: string; completedAt: string };

function isoTimestamp(value: unknown): number {
  return typeof value === 'string' && /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? Date.parse(value) : NaN;
}

function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function savedText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
}

function parseCompletion(value: unknown, id: string, day?: string | null): WorkoutVideoCompletion | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const saved = value as Partial<Record<keyof WorkoutVideoCompletion, unknown>>;
  if (saved.id !== id || !savedText(saved.videoId, 128) || !savedText(saved.title, 1024)
    || !savedText(saved.creator, 240) || !WORKOUTS.some(category => category.id === saved.category)
    || typeof saved.completedAt !== 'string'
    || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(saved.completedAt)) return null;
  const timestamp = Date.parse(saved.completedAt);
  const completedDate = validDate(saved.completedDate) ? saved.completedDate : validDate(day) ? day : null;
  if (!Number.isFinite(timestamp) || !completedDate) return null;
  const trackingSessionId = isVideoTrackingSessionId(saved.trackingSessionId) ? saved.trackingSessionId : undefined;
  const healthMetrics = trackingSessionId ? watchWorkoutHealthMetrics(saved.healthMetrics) : null;
  const started = isoTimestamp(saved.sessionStartedAt);
  const hasDuration = saved.category === 'meditation' && saved.durationSource === 'session_elapsed'
    && Number.isFinite(started) && started <= timestamp
    && typeof saved.durationSeconds === 'number' && Number.isSafeInteger(saved.durationSeconds)
    && saved.durationSeconds >= 0 && saved.durationSeconds === Math.floor((timestamp - started) / 1000);
  // Keep the saved name/creator even if a catalog entry or schedule was removed.
  return {
    id, videoId: saved.videoId, title: saved.title, creator: saved.creator,
    category: saved.category as WorkoutCategory['id'],
    completedAt: new Date(timestamp).toISOString(), completedDate,
    ...(hasDuration ? { sessionStartedAt: new Date(started).toISOString(),
      durationSeconds: saved.durationSeconds as number, durationSource: 'session_elapsed' as const } : {}),
    ...(trackingSessionId ? { trackingSessionId } : {}),
    ...(healthMetrics ? { healthMetrics } : {}),
  };
}

export async function getWorkoutVideoCompletions(owner: string): Promise<WorkoutVideoCompletion[]> {
  await assertAccount(owner);
  const rows = await listRecords<unknown>(owner, RECORD_KIND);
  const completed = completionsFromRows(rows);
  await assertAccount(owner);
  return completed;
}

export function peekWorkoutVideoCompletions(owner: string): WorkoutVideoCompletion[] | undefined {
  const rows = peekRecordList<unknown>(owner, RECORD_KIND);
  return rows ? completionsFromRows(rows) : undefined;
}

export function completionsFromRows(rows: AccountRecord<unknown>[]): WorkoutVideoCompletion[] {
  const completed = new Map<string, WorkoutVideoCompletion>();
  for (const row of rows) {
    const entry = parseCompletion(row.value, row.id, row.day);
    if (!entry) continue;
    const key = `${entry.videoId}:${entry.completedDate}`;
    const existing = completed.get(key);
    // Older duplicate records, if any, still represent a single completed day.
    if (!existing || entry.completedAt < existing.completedAt) completed.set(key, entry);
  }
  return [...completed.values()].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

async function saveCompletion(owner: string, videoId: string, now: Date, completedDate: string, meditationTiming?: MeditationTiming): Promise<WorkoutVideoCompletion> {
  await assertAccount(owner);
  const id = `${videoId.startsWith('library:') ? videoId : `curated:${videoId}`}:${completedDate}`;
  const existing = parseCompletion(await readRecord<unknown>(owner, RECORD_KIND, id), id);
  if (existing?.videoId === videoId && existing.completedDate === completedDate) return existing;

  const video = await getExploreWorkoutVideo(owner, videoId);
  if (!video) throw new Error('Choose a workout video from Discover Workouts.');
  if (meditationTiming && video.category !== 'meditation') throw new Error('Session timing is only available for meditation.');
  const entry: WorkoutVideoCompletion = {
    id, videoId: video.id, title: video.title, creator: video.creator, category: video.category,
    completedAt: now.toISOString(), completedDate,
    ...(meditationTiming ? { sessionStartedAt: meditationTiming.startedAt,
      durationSeconds: Math.floor((now.getTime() - Date.parse(meditationTiming.startedAt)) / 1000),
      durationSource: 'session_elapsed' as const } : {}),
  };
  // A stable ID plus ignoreDuplicates preserves the first actual completion,
  // including when two devices mark the same video complete on the same date.
  await saveRecords(owner, [{ kind: RECORD_KIND, id, day: completedDate, value: entry }], true);
  const saved = parseCompletion(await readRecord<unknown>(owner, RECORD_KIND, id), id);
  if (!saved || saved.videoId !== videoId || saved.completedDate !== completedDate) {
    throw new Error('Could not confirm that this workout was saved. Please try again.');
  }
  await assertAccount(owner);
  return saved;
}

/** Link a real run to an existing explicit completion; never create one here. */
async function attachTrackingRun(owner: string, completionId: string, session: VideoTrackingSession, allowFirstLink: boolean): Promise<WorkoutVideoCompletion | null> {
  await assertAccount(owner);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const run = await getVideoTrackingSessionSnapshot(owner, session.id);
    if (!run || run.session.videoId !== session.videoId) return null;
    const value = await readRecord<unknown>(owner, RECORD_KIND, completionId);
    const completion = parseCompletion(value, completionId);
    if (!completion || completion.videoId !== session.videoId) return null;
    // Once-per-day counts stay unchanged. A later run or replay must not take
    // ownership of the health summary already linked to another actual run.
    if (completion.trackingSessionId && completion.trackingSessionId !== session.id) return completion;
    if (!completion.trackingSessionId && !allowFirstLink) return null;
    const raw = value as Record<string, unknown>;
    if (raw.trackingSessionId !== undefined && raw.trackingSessionId !== null && raw.trackingSessionId !== session.id) return completion;
    const revision = raw.trackingRevision;
    if (revision !== undefined && (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)) {
      throw new Error('Could not update this completed workout. Please try again.');
    }
    const savedHealthRevision = typeof raw.trackingHealthRevision === 'number' && Number.isSafeInteger(raw.trackingHealthRevision) ? raw.trackingHealthRevision : -1;
    const applyHealth = !completion.trackingSessionId || run.revision >= savedHealthRevision;
    const healthMetrics = watchWorkoutHealthMetrics({ ...completion.healthMetrics, ...(applyHealth ? run.session.healthMetrics : {}) });
    const next: WorkoutVideoCompletion = { ...completion, trackingSessionId: session.id, ...(healthMetrics ? { healthMetrics } : {}) };
    await assertAccount(owner);
    let query = supabase.from('account_records').update({ value: { ...raw, ...next, trackingRevision: (revision ?? 0) + 1,
      trackingHealthRevision: applyHealth ? run.revision : savedHealthRevision } })
      .eq('user_id', owner).eq('kind', RECORD_KIND).eq('id', completionId).eq('value->>videoId', session.videoId);
    query = completion.trackingSessionId
      ? query.eq('value->>trackingSessionId', session.id)
      : query.is('value->>trackingSessionId', null);
    query = revision === undefined ? query.is('value->>trackingRevision', null) : query.eq('value->>trackingRevision', String(revision));
    const { data, error } = await withRecordListInvalidation(owner, RECORD_KIND, () => query.select('value').maybeSingle());
    if (error) throw new Error(error.message);
    await assertAccount(owner);
    const saved = parseCompletion(data?.value, completionId);
    if (saved) return saved;
  }
  throw new Error('This workout changed while saving. Please try again.');
}

/** Mirror late health only into an explicit completion linked to this exact run. */
export async function mirrorVideoTrackingCompletionHealth(owner: string, session: VideoTrackingSession): Promise<WorkoutVideoCompletion | undefined> {
  await assertAccount(owner);
  const { data, error } = await supabase.from('account_records').select('id,value,day')
    .eq('user_id', owner).eq('kind', RECORD_KIND).eq('value->>trackingSessionId', session.id)
    .eq('value->>videoId', session.videoId);
  if (error) throw new Error(error.message);
  await assertAccount(owner);
  let mirrored: WorkoutVideoCompletion | undefined;
  for (const row of data ?? []) {
    const completion = parseCompletion(row.value, row.id, row.day);
    if (!completion || completion.trackingSessionId !== session.id) continue;
    const saved = await attachTrackingRun(owner, completion.id, session, false);
    if (saved?.trackingSessionId === session.id) mirrored = saved;
  }
  await assertAccount(owner);
  return mirrored;
}

/** Call only after the user explicitly marks a video completed, never on open/play. */
export async function completeWorkoutVideo(owner: string, videoId: string, options: { trackingSessionId?: string; meditationTiming?: MeditationTiming } = {}): Promise<WorkoutVideoCompletion> {
  if (!savedText(videoId, 128)) throw new Error('Choose a workout video from Discover Workouts.');
  const timing = options.meditationTiming;
  if (timing && (!Number.isFinite(isoTimestamp(timing.startedAt)) || !Number.isFinite(isoTimestamp(timing.completedAt))
    || isoTimestamp(timing.startedAt) > isoTimestamp(timing.completedAt) || isoTimestamp(timing.completedAt) > Date.now()
    || options.trackingSessionId !== undefined)) throw new Error('Could not save meditation time. Please reopen this session and try again.');
  let trackingSession: VideoTrackingSession | null = null;
  if (options.trackingSessionId !== undefined) {
    trackingSession = await getVideoTrackingSession(owner, options.trackingSessionId);
    if (!trackingSession || trackingSession.videoId !== videoId) throw new Error('This video tracking session is no longer available.');
  }
  // Freeze the completion time at the tap, including on a retry after midnight.
  const now = timing ? new Date(timing.completedAt) : new Date();
  const completedDate = localDate(now);
  const key = `${owner}:${videoId}:${completedDate}`;
  let request = pendingCompletions.get(key);
  if (!request) {
    request = saveCompletion(owner, videoId, now, completedDate, timing);
    pendingCompletions.set(key, request);
  }
  try {
    const saved = await request;
    await assertAccount(owner);
    if (trackingSession) {
      // Re-read after completion creation in case a final Watch summary arrived
      // while the explicit completion was being saved.
      const latest = await getVideoTrackingSession(owner, trackingSession.id);
      if (!latest || latest.videoId !== videoId) throw new Error('This video tracking session is no longer available.');
      const linked = await attachTrackingRun(owner, saved.id, latest, true);
      if (!linked) throw new Error('Could not link this workout’s tracking summary. Please try again.');
      // A summary may have been saved just before the first link existed. Once
      // linked, read its current revision again; future summaries see the link.
      return (await attachTrackingRun(owner, saved.id, latest, false)) ?? linked;
    }
    return saved;
  } finally {
    if (pendingCompletions.get(key) === request) pendingCompletions.delete(key);
  }
}

export type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
