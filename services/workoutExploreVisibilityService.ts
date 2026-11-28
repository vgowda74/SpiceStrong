import { CURATED_WORKOUTS } from '@/src/data/curatedWorkouts';
import { assertAccount, listRecords, peekRecordList, readRecord, saveRecords, type AccountRecord } from './accountData';

const RECORD_KIND = 'workout_video_hidden';
type HiddenWorkoutVideo = { videoId: string; removedAt: string };

export function isExploreWorkoutVideoId(videoId: string): boolean {
  return /^library:[A-Za-z0-9_-]{1,112}$/.test(videoId) || CURATED_WORKOUTS.some(video => video.id === videoId);
}

function requireCatalogVideo(videoId: string) {
  if (!isExploreWorkoutVideoId(videoId)) {
    throw new Error('This workout video was not found.');
  }
}

/** Removal belongs to the signed-in account, never the shared catalog. */
export async function getHiddenWorkoutVideoIds(owner: string): Promise<Set<string>> {
  await assertAccount(owner);
  const rows = await listRecords<Partial<HiddenWorkoutVideo>>(owner, RECORD_KIND);
  return hiddenIdsFromRows(rows);
}

export function peekHiddenWorkoutVideoIds(owner: string): Set<string> | undefined {
  const rows = peekRecordList<Partial<HiddenWorkoutVideo>>(owner, RECORD_KIND);
  return rows ? hiddenIdsFromRows(rows) : undefined;
}

function hiddenIdsFromRows(rows: AccountRecord<Partial<HiddenWorkoutVideo>>[]): Set<string> {
  return new Set(rows.filter(row => row.value?.videoId === row.id
    && isExploreWorkoutVideoId(row.id)).map(row => row.id));
}

export async function isWorkoutVideoHidden(owner: string, videoId: string): Promise<boolean> {
  await assertAccount(owner);
  requireCatalogVideo(videoId);
  const value = await readRecord<Partial<HiddenWorkoutVideo>>(owner, RECORD_KIND, videoId);
  return value?.videoId === videoId;
}

export async function hideWorkoutVideo(owner: string, videoId: string): Promise<void> {
  await assertAccount(owner);
  requireCatalogVideo(videoId);
  await saveRecords(owner, [{ kind: RECORD_KIND, id: videoId,
    value: { videoId, removedAt: new Date().toISOString() } satisfies HiddenWorkoutVideo }]);
  await assertAccount(owner);
}
