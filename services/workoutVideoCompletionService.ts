import { CURATED_WORKOUTS } from '@/src/data/curatedWorkouts';
import { WORKOUTS, type WorkoutCategory } from '@/src/data/workouts';
import type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
import { assertAccount, listRecords, readRecord, saveRecords } from './accountData';

const RECORD_KIND = 'workout_video_completion';
const pendingCompletions = new Map<string, Promise<WorkoutVideoCompletion>>();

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
  // Keep the saved name/creator even if a catalog entry or schedule was removed.
  return {
    id, videoId: saved.videoId, title: saved.title, creator: saved.creator,
    category: saved.category as WorkoutCategory['id'],
    completedAt: new Date(timestamp).toISOString(), completedDate,
  };
}

export async function getWorkoutVideoCompletions(owner: string): Promise<WorkoutVideoCompletion[]> {
  await assertAccount(owner);
  const rows = await listRecords<unknown>(owner, RECORD_KIND);
  const completed = new Map<string, WorkoutVideoCompletion>();
  for (const row of rows) {
    const entry = parseCompletion(row.value, row.id, row.day);
    if (!entry) continue;
    const key = `${entry.videoId}:${entry.completedDate}`;
    const existing = completed.get(key);
    // Older duplicate records, if any, still represent a single completed day.
    if (!existing || entry.completedAt < existing.completedAt) completed.set(key, entry);
  }
  await assertAccount(owner);
  return [...completed.values()].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

async function saveCompletion(owner: string, videoId: string, now: Date, completedDate: string): Promise<WorkoutVideoCompletion> {
  await assertAccount(owner);
  const id = `curated:${videoId}:${completedDate}`;
  const existing = parseCompletion(await readRecord<unknown>(owner, RECORD_KIND, id), id);
  if (existing?.videoId === videoId && existing.completedDate === completedDate) return existing;

  const video = CURATED_WORKOUTS.find(item => item.id === videoId);
  if (!video) throw new Error('Choose a workout video from Discover Workouts.');
  const entry: WorkoutVideoCompletion = {
    id, videoId: video.id, title: video.title, creator: video.creator, category: video.category,
    completedAt: now.toISOString(), completedDate,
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

/** Call only after the user explicitly marks a video completed, never on open/play. */
export async function completeWorkoutVideo(owner: string, videoId: string): Promise<WorkoutVideoCompletion> {
  if (!savedText(videoId, 128)) throw new Error('Choose a workout video from Discover Workouts.');
  const now = new Date();
  const completedDate = localDate(now);
  const key = `${owner}:${videoId}:${completedDate}`;
  let request = pendingCompletions.get(key);
  if (!request) {
    request = saveCompletion(owner, videoId, now, completedDate);
    pendingCompletions.set(key, request);
  }
  try {
    const saved = await request;
    await assertAccount(owner);
    return saved;
  } finally {
    if (pendingCompletions.get(key) === request) pendingCompletions.delete(key);
  }
}

export type { WorkoutVideoCompletion } from '@/src/workouts/calendar';
