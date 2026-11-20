import { deleteRecord, listRecords, saveRecords } from './accountData';
import { selectedWorkoutVideoUrl } from '@/src/workouts/videoSelection';

export const WORKOUT_VIDEO_GROUPS = ['Full body', 'Upper body', 'Lower body', 'One muscle group'] as const;
export type WorkoutVideoGroup = typeof WORKOUT_VIDEO_GROUPS[number];

export interface SavedWorkoutVideo {
  id: string;
  title: string;
  url: string;
  platform: 'YouTube' | 'Instagram' | 'TikTok' | 'Facebook';
  durationMinutes: number;
  group: WorkoutVideoGroup;
  muscle?: string;
  createdAt: string;
}

const KIND = 'workout_video';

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
