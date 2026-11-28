import { getExploreWorkoutVideo, getExploreWorkoutVideos, peekExploreWorkoutVideos, type ExploreWorkoutVideo } from './workoutDiscoveryService';
import { validateWorkoutWeekdays, type ScheduledWorkoutVideo } from '@/src/workouts/calendar';
import { assertAccount, deleteRecord, listRecords, peekRecordList, readRecord, saveRecords, type AccountRecord } from './accountData';
import { hideWorkoutVideo, isExploreWorkoutVideoId } from './workoutExploreVisibilityService';
import { removeSavedWorkoutVideo } from './workoutVideoLibraryService';

const RECORD_KIND = 'workout_video';
const RECORD_PREFIX = 'curated:';

function recordId(videoId: string): string {
  if (!isExploreWorkoutVideoId(videoId)) throw new Error('This workout video was not found.');
  return videoId.startsWith('library:') ? videoId : `${RECORD_PREFIX}${videoId}`;
}

function snapshot(video: ExploreWorkoutVideo, weekdays: readonly number[], updatedAt = new Date().toISOString()): ScheduledWorkoutVideo {
  return {
    id: recordId(video.id), videoId: video.id, title: video.title, creator: video.creator,
    category: video.category, minutes: video.minutes, url: video.url,
    weekdays: validateWorkoutWeekdays(weekdays), updatedAt,
  };
}

function videoIdForRecord(id: string): string {
  if (typeof id !== 'string') throw new Error('This scheduled workout was not found.');
  const videoId = id.startsWith(RECORD_PREFIX) ? id.slice(RECORD_PREFIX.length) : id;
  if (recordId(videoId) !== id) throw new Error('This scheduled workout was not found.');
  return videoId;
}

export async function getScheduledWorkoutVideos(owner: string, collectionRequest?: Promise<ExploreWorkoutVideo[]>): Promise<ScheduledWorkoutVideo[]> {
  await assertAccount(owner);
  const [rows, videos] = await Promise.all([
    listRecords<Partial<ScheduledWorkoutVideo>>(owner, RECORD_KIND),
    // Discovery already loads this same account's collection for its cards.
    collectionRequest ?? getExploreWorkoutVideos(owner),
  ]);
  const scheduled = scheduledVideosFromRows(rows, videos);
  await assertAccount(owner);
  return scheduled;
}

export function peekScheduledWorkoutVideos(owner: string): ScheduledWorkoutVideo[] | undefined {
  const rows = peekRecordList<Partial<ScheduledWorkoutVideo>>(owner, RECORD_KIND);
  const videos = peekExploreWorkoutVideos(owner);
  return rows && videos ? scheduledVideosFromRows(rows, videos) : undefined;
}

function scheduledVideosFromRows(rows: AccountRecord<Partial<ScheduledWorkoutVideo>>[], videos: ExploreWorkoutVideo[]): ScheduledWorkoutVideo[] {
  const collection = new Map(videos.map(video => [video.id, video]));
  const scheduled: ScheduledWorkoutVideo[] = [];
  for (const row of rows) {
    try {
      const videoId = videoIdForRecord(row.id);
      const video = collection.get(videoId);
      const saved = row.value;
      if (!video || !saved || saved.videoId !== videoId || saved.id !== row.id) continue;
      // Resolve links from the catalog or this account's validated saved video.
      const updatedAt = typeof saved.updatedAt === 'string' && Number.isFinite(Date.parse(saved.updatedAt))
        ? saved.updatedAt : new Date(0).toISOString();
      scheduled.push(snapshot(video, validateWorkoutWeekdays(saved.weekdays), updatedAt));
    } catch { /* Leave malformed/removed-catalog records intact, but do not present an unverified link. */ }
  }
  return scheduled.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** The same Explore video always updates one record with exactly these days. */
export async function scheduleWorkoutVideo(owner: string, videoId: string, weekdays: readonly number[]): Promise<ScheduledWorkoutVideo> {
  await assertAccount(owner);
  const video = await getExploreWorkoutVideo(owner, videoId);
  if (!video) throw new Error('This video is no longer in Explore Workouts.');
  const entry = snapshot(video, weekdays);
  await saveRecords(owner, [{ kind: RECORD_KIND, id: entry.id, value: entry }]);
  await assertAccount(owner);
  // A removal on another device wins over a stale day picker. The visibility
  // marker also keeps raced or older-client schedule writes out of the planner.
  if (!await getExploreWorkoutVideo(owner, videoId)) {
    await deleteRecord(owner, RECORD_KIND, entry.id);
    throw new Error('This video was removed from Explore Workouts.');
  }
  return entry;
}

/** Remove all repeating days and the account's Explore entry, retaining history. */
export async function removeWorkoutVideoFromExplore(owner: string, videoId: string): Promise<void> {
  await assertAccount(owner);
  const id = recordId(videoId);
  videoIdForRecord(id);
  // Each step is safe to retry if the connection fails between writes.
  await deleteRecord(owner, RECORD_KIND, id);
  await assertAccount(owner);
  if (videoId.startsWith('library:')) await removeSavedWorkoutVideo(owner, videoId.slice('library:'.length));
  await hideWorkoutVideo(owner, videoId);
}

export async function updateScheduledWorkoutVideoDays(owner: string, id: string, weekdays: readonly number[]): Promise<ScheduledWorkoutVideo> {
  await assertAccount(owner);
  const videoId = videoIdForRecord(id);
  const existing = await readRecord<Partial<ScheduledWorkoutVideo>>(owner, RECORD_KIND, id);
  if (!existing || existing.videoId !== videoId || existing.id !== id) throw new Error('This scheduled workout no longer exists.');
  return scheduleWorkoutVideo(owner, videoId, weekdays);
}

export async function removeScheduledWorkoutVideo(owner: string, id: string): Promise<void> {
  await assertAccount(owner);
  videoIdForRecord(id);
  await deleteRecord(owner, RECORD_KIND, id);
  await assertAccount(owner);
}

export type { ScheduledWorkoutVideo } from '@/src/workouts/calendar';
