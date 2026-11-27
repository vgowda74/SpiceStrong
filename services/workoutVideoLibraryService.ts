import { assertAccount, deleteRecord, listRecords, readRecord, saveRecords } from './accountData';
import { selectedWorkoutVideoUrl } from '@/src/workouts/videoSelection';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';
import type { WorkoutCategory } from '@/src/data/workouts';

export const WORKOUT_VIDEO_BODY_AREAS = ['Full body', 'Upper body', 'Lower body', 'Core', 'Abs'] as const;
export const WORKOUT_VIDEO_TYPES = ['Strength Training', 'Warm-up', 'Cool-down', 'Meditation', 'Yoga', 'Stretch & Flex', 'Pilates', 'Zumba', 'Calisthenics', 'Cardio & HIIT'] as const;
export const IMPORTED_WORKOUT_VIDEO_CATEGORY = 'Imported workout' as const;
export const WORKOUT_VIDEO_CATEGORIES = [...WORKOUT_VIDEO_BODY_AREAS, 'Warm-up', 'Cool-down', 'Meditation', 'Yoga', 'Stretch & Flex', 'Pilates', 'Zumba', 'Calisthenics', 'Cardio & HIIT', IMPORTED_WORKOUT_VIDEO_CATEGORY] as const;
export type WorkoutVideoCategory = typeof WORKOUT_VIDEO_CATEGORIES[number];
export type LegacyWorkoutVideoCategory = 'Core / Abs';
export const WORKOUT_VIDEO_COVERAGES = ['Full workout', 'Specific muscle group'] as const;
export type WorkoutVideoCoverage = typeof WORKOUT_VIDEO_COVERAGES[number];

export function isNonMuscleWorkoutVideoCategory(category: string): boolean {
  return !['Full body', 'Upper body', 'Lower body', 'Core', 'Abs', 'Core / Abs'].includes(category);
}

export function exploreCategoryForVideo(category: string): WorkoutCategory['id'] {
  if (category === IMPORTED_WORKOUT_VIDEO_CATEGORY) return 'imported';
  if (category === 'Meditation') return 'meditation';
  if (category === 'Yoga') return 'yoga';
  if (['Warm-up', 'Cool-down', 'Stretch & Flex'].includes(category)) return 'stretching';
  if (category === 'Pilates') return 'pilates';
  if (category === 'Zumba') return 'zumba';
  if (category === 'Calisthenics') return 'calisthenics';
  if (category === 'Cardio & HIIT') return 'cardio';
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

export async function removeSavedWorkoutVideo(owner: string, id: string): Promise<void> {
  await assertAccount(owner);
  await deleteRecord(owner, KIND, id);
  await assertAccount(owner);
}
