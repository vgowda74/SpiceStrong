import { CURATED_WORKOUTS, workoutUrl } from '@/src/data/curatedWorkouts';
import { validateWorkoutWeekdays, type ScheduledWorkoutVideo } from '@/src/workouts/calendar';
import { assertAccount, deleteRecord, listRecords, readRecord, saveRecords } from './accountData';
import { getHiddenWorkoutVideoIds, hideWorkoutVideo, isWorkoutVideoHidden } from './workoutExploreVisibilityService';

const RECORD_KIND = 'workout_video';
const RECORD_PREFIX = 'curated:';

function snapshot(videoId: string, weekdays: readonly number[], updatedAt = new Date().toISOString()): ScheduledWorkoutVideo {
  const video = CURATED_WORKOUTS.find(item => item.id === videoId);
  if (!video) throw new Error('Choose a workout video from Discover Workouts.');
  return {
    id: `${RECORD_PREFIX}${video.id}`, videoId: video.id, title: video.title, creator: video.creator,
    category: video.category, minutes: video.minutes, url: workoutUrl(video.id),
    weekdays: validateWorkoutWeekdays(weekdays), updatedAt,
  };
}

function videoIdForRecord(id: string): string {
  if (typeof id !== 'string' || !id.startsWith(RECORD_PREFIX)) throw new Error('This scheduled workout was not found.');
  const videoId = id.slice(RECORD_PREFIX.length);
  if (!CURATED_WORKOUTS.some(video => video.id === videoId)) throw new Error('This workout is no longer in the curated collection.');
  return videoId;
}

export async function getScheduledWorkoutVideos(owner: string): Promise<ScheduledWorkoutVideo[]> {
  await assertAccount(owner);
  const [rows, hidden] = await Promise.all([
    listRecords<Partial<ScheduledWorkoutVideo>>(owner, RECORD_KIND),
    getHiddenWorkoutVideoIds(owner),
  ]);
  const scheduled: ScheduledWorkoutVideo[] = [];
  for (const row of rows) {
    try {
      const videoId = videoIdForRecord(row.id);
      if (hidden.has(videoId)) continue;
      const saved = row.value;
      if (!saved || saved.videoId !== videoId || saved.id !== row.id) continue;
      // Use catalog names/links, never an arbitrary stored or caller-supplied URL.
      const updatedAt = typeof saved.updatedAt === 'string' && Number.isFinite(Date.parse(saved.updatedAt))
        ? saved.updatedAt : new Date(0).toISOString();
      scheduled.push(snapshot(videoId, validateWorkoutWeekdays(saved.weekdays), updatedAt));
    } catch { /* Leave malformed/removed-catalog records intact, but do not present an unverified link. */ }
  }
  await assertAccount(owner);
  return scheduled.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** The same curated video always updates one record with exactly these days. */
export async function scheduleCuratedWorkout(owner: string, videoId: string, weekdays: readonly number[]): Promise<ScheduledWorkoutVideo> {
  await assertAccount(owner);
  const entry = snapshot(videoId, weekdays);
  if (await isWorkoutVideoHidden(owner, videoId)) throw new Error('This video was removed from Explore Workouts.');
  await saveRecords(owner, [{ kind: RECORD_KIND, id: entry.id, value: entry }]);
  await assertAccount(owner);
  // A removal on another device wins over a stale day picker. The visibility
  // marker also keeps raced or older-client schedule writes out of the planner.
  if (await isWorkoutVideoHidden(owner, videoId)) {
    await deleteRecord(owner, RECORD_KIND, entry.id);
    throw new Error('This video was removed from Explore Workouts.');
  }
  return entry;
}

/** Remove all repeating days and the account's Explore entry, retaining history. */
export async function removeCuratedWorkoutFromExplore(owner: string, videoId: string): Promise<void> {
  await assertAccount(owner);
  const id = `${RECORD_PREFIX}${videoId}`;
  videoIdForRecord(id);
  // Both steps are safe to retry if the connection fails between them.
  await deleteRecord(owner, RECORD_KIND, id);
  await assertAccount(owner);
  await hideWorkoutVideo(owner, videoId);
}

export async function updateScheduledWorkoutVideoDays(owner: string, id: string, weekdays: readonly number[]): Promise<ScheduledWorkoutVideo> {
  await assertAccount(owner);
  const videoId = videoIdForRecord(id);
  const existing = await readRecord<Partial<ScheduledWorkoutVideo>>(owner, RECORD_KIND, id);
  if (!existing || existing.videoId !== videoId || existing.id !== id) throw new Error('This scheduled workout no longer exists.');
  return scheduleCuratedWorkout(owner, videoId, weekdays);
}

export async function removeScheduledWorkoutVideo(owner: string, id: string): Promise<void> {
  await assertAccount(owner);
  videoIdForRecord(id);
  await deleteRecord(owner, RECORD_KIND, id);
  await assertAccount(owner);
}

export type { ScheduledWorkoutVideo } from '@/src/workouts/calendar';
