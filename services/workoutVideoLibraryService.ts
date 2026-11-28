import { assertAccount, deleteRecord, listRecords, peekRecordList, readRecord, saveRecords, withRecordListInvalidation, type AccountRecord } from './accountData';
import { selectedWorkoutVideoUrl } from '@/src/workouts/videoSelection';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import { EXPLORE_WORKOUT_CATEGORIES, type ExploreWorkoutCategory, type WorkoutCategory } from '@/src/data/workouts';
import { supabase } from './supabase';

export const WORKOUT_VIDEO_BODY_AREAS = ['Full body', 'Upper body', 'Lower body', 'Core', 'Abs'] as const;
export const WORKOUT_VIDEO_TYPES = ['Strength Training', 'Warm-up', 'Cool-down', 'Meditation', 'Yoga', 'Stretch & Flex', 'Pilates', 'Zumba', 'Calisthenics', 'Cardio & HIIT'] as const;
export const IMPORTED_WORKOUT_VIDEO_CATEGORY = 'Imported workout' as const;
export const WORKOUT_VIDEO_CATEGORIES = [...WORKOUT_VIDEO_BODY_AREAS, ...WORKOUT_VIDEO_TYPES, IMPORTED_WORKOUT_VIDEO_CATEGORY] as const;
export type WorkoutVideoCategory = typeof WORKOUT_VIDEO_CATEGORIES[number];
export const WORKOUT_IMPORT_CATEGORIES: readonly {
  id: ExploreWorkoutCategory['id'];
  name: string;
  category: WorkoutVideoCategory;
}[] = EXPLORE_WORKOUT_CATEGORIES.map(({ id, name }) => ({ id, name, category: name }));
export type LegacyWorkoutVideoCategory = 'Core / Abs';
export const WORKOUT_VIDEO_COVERAGES = ['Full workout', 'Specific muscle group'] as const;
export type WorkoutVideoCoverage = typeof WORKOUT_VIDEO_COVERAGES[number];

export function isNonMuscleWorkoutVideoCategory(category: string): boolean {
  return !['Full body', 'Upper body', 'Lower body', 'Core', 'Abs', 'Core / Abs'].includes(category);
}

export function exploreCategoryForVideo(category: string): WorkoutCategory['id'] {
  if (category === IMPORTED_WORKOUT_VIDEO_CATEGORY) return 'imported';
  const group = WORKOUT_IMPORT_CATEGORIES.find(option => option.category === category);
  if (group) return group.id;
  if (['Warm-up', 'Cool-down', 'Stretch & Flex'].includes(category)) return 'stretching';
  return 'strength';
}

export interface SavedWorkoutVideo {
  id: string;
  title: string;
  url: string;
  platform: 'YouTube' | 'Instagram' | 'TikTok' | 'Facebook';
  durationMinutes?: number;
  category: WorkoutVideoCategory | LegacyWorkoutVideoCategory;
  coverage: WorkoutVideoCoverage;
  muscle?: string;
  createdAt: string;
}

// Imported video definitions remain separate from recurring calendar entries.
// Explore combines these private records with the shared catalog at read time.
const KIND = 'workout_library_video';

export function workoutVideoPlatform(raw: string): SavedWorkoutVideo['platform'] | null {
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')) return 'YouTube';
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) return 'Instagram';
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'TikTok';
    if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch') return 'Facebook';
  } catch {}
  return null;
}

export function isSupportedWorkoutVideoUrl(raw: string): boolean {
  const platform = workoutVideoPlatform(raw);
  return !!platform && !!selectedWorkoutVideoUrl(raw, platform);
}

export function musclesForWorkoutCategory(category: WorkoutVideoCategory): string[] {
  const all = [...new Set(MUSCLE_FOCUS_OPTIONS.flatMap(option => [...option.muscles]))];
  if (category === 'Full body') return all;
  if (category === 'Upper body') return ['Shoulders', 'Biceps', 'Triceps', 'Back', 'Chest', 'Forearms'];
  if (category === 'Lower body') return ['Glutes', 'Quads', 'Hamstrings', 'Calves'];
  if (category === 'Core') return ['Core', 'Lower back'];
  if (category === 'Abs') return ['Abdominals', 'Obliques', 'Core'];
  return [];
}

export async function getSavedWorkoutVideos(owner: string): Promise<SavedWorkoutVideo[]> {
  await assertAccount(owner);
  const rows = await listRecords<SavedWorkoutVideo>(owner, KIND);
  return savedVideosFromRows(rows);
}

/** Display-only warm snapshot; every selection or mutation still reads the server. */
export function peekSavedWorkoutVideos(owner: string): SavedWorkoutVideo[] | undefined {
  const rows = peekRecordList<SavedWorkoutVideo>(owner, KIND);
  return rows ? savedVideosFromRows(rows) : undefined;
}

function savedVideosFromRows(rows: AccountRecord<SavedWorkoutVideo>[]): SavedWorkoutVideo[] {
  return rows.map(row => parseSavedVideo(row.value, row.id)).filter((video): video is SavedWorkoutVideo => video !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function parseSavedVideo(value: unknown, id: string): SavedWorkoutVideo | null {
  if (!value || typeof value !== 'object') return null;
  const video = value as SavedWorkoutVideo;
  if (video.id !== id || !/^[A-Za-z0-9_-]{1,112}$/.test(id)
    || typeof video.title !== 'string' || !video.title.trim() || video.title.length > 1024
    || typeof video.url !== 'string' || !isSupportedWorkoutVideoUrl(video.url)
    || workoutVideoPlatform(video.url) !== video.platform
    || ![...WORKOUT_VIDEO_CATEGORIES, 'Core / Abs'].includes(video.category)) return null;
  return { ...video, createdAt: typeof video.createdAt === 'string' ? video.createdAt : '',
    coverage: video.category !== IMPORTED_WORKOUT_VIDEO_CATEGORY && video.coverage === 'Specific muscle group' ? video.coverage : 'Full workout',
    muscle: video.category !== IMPORTED_WORKOUT_VIDEO_CATEGORY && typeof video.muscle === 'string' ? video.muscle : undefined,
    durationMinutes: typeof video.durationMinutes === 'number' && Number.isFinite(video.durationMinutes) && video.durationMinutes > 0 ? video.durationMinutes : undefined };
}

export async function getSavedWorkoutVideo(owner: string, id: string): Promise<SavedWorkoutVideo | null> {
  await assertAccount(owner);
  return parseSavedVideo(await readRecord<unknown>(owner, KIND, id), id);
}

export async function saveWorkoutVideo(owner: string, video: Omit<SavedWorkoutVideo, 'createdAt'>): Promise<SavedWorkoutVideo> {
  const platform = workoutVideoPlatform(video.url);
  const validUrl = platform ? selectedWorkoutVideoUrl(video.url, platform) : null;
  if (!validUrl || platform !== video.platform) throw new Error('Use a direct video link from YouTube, Instagram, TikTok, or Facebook.');
  const saved = parseSavedVideo({ ...video, url: validUrl, createdAt: new Date().toISOString() }, video.id);
  if (!saved) throw new Error('Check the workout name and video link.');
  await saveRecords(owner, [{ kind: KIND, id: saved.id, value: saved }]);
  await assertAccount(owner);
  return saved;
}

export async function recategorizeSavedWorkoutVideo(owner: string, id: string, category: WorkoutVideoCategory): Promise<SavedWorkoutVideo> {
  if (!WORKOUT_IMPORT_CATEGORIES.some(option => option.category === category)) throw new Error('Choose a workout category.');
  await assertAccount(owner);
  for (let attempt = 0; attempt < 3; attempt++) {
    const raw = await readRecord<unknown>(owner, KIND, id);
    if (!parseSavedVideo(raw, id)) throw new Error('This saved workout is no longer available.');
    const updated: SavedWorkoutVideo = { ...(raw as SavedWorkoutVideo), category, coverage: 'Full workout' };
    delete updated.muscle;
    await assertAccount(owner);
    // Update the latest existing record only; a concurrent edit is reread and a
    // deleted video is never recreated. Calendar entries and history stay separate.
    const { data, error } = await withRecordListInvalidation(owner, KIND, () => supabase.from('account_records').update({ value: updated })
      .eq('user_id', owner).eq('kind', KIND).eq('id', id)
      .eq('value', JSON.stringify(raw)).select('value').maybeSingle());
    await assertAccount(owner);
    if (error) throw new Error(error.message);
    if (data) {
      const saved = parseSavedVideo(data.value, id);
      if (saved) return saved;
      throw new Error('This saved workout is no longer available.');
    }
  }
  throw new Error('This workout changed. Reopen it and choose its category again.');
}

export async function removeSavedWorkoutVideo(owner: string, id: string): Promise<void> {
  await assertAccount(owner);
  await deleteRecord(owner, KIND, id);
  await assertAccount(owner);
}
