import { deleteRecord, listRecords, saveRecords } from './accountData';
import { selectedWorkoutVideoUrl } from '@/src/workouts/videoSelection';
import { MUSCLE_FOCUS_OPTIONS } from '@/src/workouts/muscleFocus';

export const WORKOUT_VIDEO_CATEGORIES = ['Full body', 'Upper body', 'Lower body', 'Core', 'Abs', 'Warm-up', 'Cool-down', 'Meditation', 'Yoga'] as const;
export type WorkoutVideoCategory = typeof WORKOUT_VIDEO_CATEGORIES[number];
export type LegacyWorkoutVideoCategory = 'Core / Abs';
export const WORKOUT_VIDEO_COVERAGES = ['Full workout', 'Specific muscle group'] as const;
export type WorkoutVideoCoverage = typeof WORKOUT_VIDEO_COVERAGES[number];

export function isNonMuscleWorkoutVideoCategory(category: string): boolean {
  return category === 'Warm-up' || category === 'Cool-down' || category === 'Meditation' || category === 'Yoga';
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

// Keep user-imported library items separate from curated videos scheduled
// on the calendar, which use the legacy `workout_video` record kind.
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
  const rows = await listRecords<SavedWorkoutVideo>(owner, KIND);
  return rows.map(row => row.value).filter(video => video && typeof video.url === 'string')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveWorkoutVideo(owner: string, video: Omit<SavedWorkoutVideo, 'createdAt'>): Promise<SavedWorkoutVideo> {
  const platform = workoutVideoPlatform(video.url);
  const validUrl = platform ? selectedWorkoutVideoUrl(video.url, platform) : null;
  if (!validUrl || platform !== video.platform) throw new Error('Use a direct video link from YouTube, Instagram, TikTok, or Facebook.');
  const saved: SavedWorkoutVideo = { ...video, url: validUrl, createdAt: new Date().toISOString() };
  await saveRecords(owner, [{ kind: KIND, id: saved.id, value: saved }]);
  return saved;
}

export async function removeSavedWorkoutVideo(owner: string, id: string): Promise<void> {
  await deleteRecord(owner, KIND, id);
}
