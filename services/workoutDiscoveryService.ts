import { CURATED_WORKOUTS, workoutUrl, type CuratedWorkout } from '@/src/data/curatedWorkouts';
import { DURATION_OPTIONS, DURATION_RANGES, WORKOUTS, type WorkoutCategory, type WorkoutFilters } from '@/src/data/workouts';
import { assertAccount } from './accountData';
import { getHiddenWorkoutVideoIds, isWorkoutVideoHidden, peekHiddenWorkoutVideoIds } from './workoutExploreVisibilityService';
import { exploreCategoryForVideo, getSavedWorkoutVideo, getSavedWorkoutVideos, peekSavedWorkoutVideos, IMPORTED_WORKOUT_VIDEO_CATEGORY, type SavedWorkoutVideo } from './workoutVideoLibraryService';
import { describeWorkoutVideoReference } from './workoutVideoPreview';

export interface ExploreWorkoutVideo extends CuratedWorkout {
  url: string;
  platform: SavedWorkoutVideo['platform'];
  thumbnailUrl: string | null;
  libraryId?: string;
  needsCategory?: boolean;
}

export function curatedExploreVideos(): ExploreWorkoutVideo[] {
  return CURATED_WORKOUTS.map(video => ({ ...video, url: workoutUrl(video.id), platform: 'YouTube',
    thumbnailUrl: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg` }));
}

function importedVideo(video: SavedWorkoutVideo): ExploreWorkoutVideo {
  const titleOnly = video.category === IMPORTED_WORKOUT_VIDEO_CATEGORY;
  const area = video.category === 'Abs' || video.category === 'Core / Abs' ? 'Core' : video.category;
  const tags = titleOnly ? [] : [area, video.muscle, video.category === 'Warm-up' ? 'Warm up' : video.category === 'Cool-down' ? 'Cool down' : undefined]
    .filter((tag): tag is string => !!tag);
  return { id: `library:${video.id}`, libraryId: video.id, needsCategory: titleOnly, title: video.title, creator: video.platform,
    category: exploreCategoryForVideo(video.category), minutes: video.durationMinutes ?? null, tags,
    description: titleOnly ? 'Imported workout' : [video.category, video.muscle].filter(Boolean).join(' · '), url: video.url, platform: video.platform,
    thumbnailUrl: describeWorkoutVideoReference(video.url)?.thumbnailUrl ?? null };
}

export async function getExploreWorkoutVideos(owner: string): Promise<ExploreWorkoutVideo[]> {
  await assertAccount(owner);
  const [saved, hidden] = await Promise.all([getSavedWorkoutVideos(owner), getHiddenWorkoutVideoIds(owner)]);
  await assertAccount(owner);
  return visibleExploreVideos(saved, hidden);
}

export function peekExploreWorkoutVideos(owner: string): ExploreWorkoutVideo[] | undefined {
  const saved = peekSavedWorkoutVideos(owner);
  const hidden = peekHiddenWorkoutVideoIds(owner);
  // Both snapshots are required so removed or unvalidated links stay hidden.
  return saved && hidden ? visibleExploreVideos(saved, hidden) : undefined;
}

function visibleExploreVideos(saved: SavedWorkoutVideo[], hidden: Set<string>): ExploreWorkoutVideo[] {
  return [...saved.map(importedVideo), ...curatedExploreVideos()].filter(video => !hidden.has(video.id));
}

export async function getExploreWorkoutVideo(owner: string, videoId: string): Promise<ExploreWorkoutVideo | null> {
  await assertAccount(owner);
  if (/^library:[A-Za-z0-9_-]{1,112}$/.test(videoId)) {
    const video = await getSavedWorkoutVideo(owner, videoId.slice('library:'.length));
    return video && !await isWorkoutVideoHidden(owner, videoId) ? importedVideo(video) : null;
  }
  const video = curatedExploreVideos().find(item => item.id === videoId);
  return video && !await isWorkoutVideoHidden(owner, videoId) ? video : null;
}

export function filterExploreWorkoutVideos(videos: ExploreWorkoutVideo[], category: WorkoutCategory['id'] | null, search: string, filters: WorkoutFilters): ExploreWorkoutVideo[] {
  const words = search.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = videos.filter(video => {
    if (category && video.category !== category) return false;
    const categoryName = WORKOUTS.find(item => item.id === video.category)?.name ?? '';
    const text = [video.title, video.creator, video.description, categoryName, ...video.tags].join(' ').toLocaleLowerCase();
    if (!words.every(word => text.includes(word))) return false;
    return Object.entries(filters).every(([group, selected]) => !selected.length || (group === 'Duration'
      ? video.minutes !== null && selected.some(label => {
        const index = DURATION_OPTIONS.indexOf(label);
        return index >= 0 && video.minutes! * 60 >= DURATION_RANGES[index][0] && video.minutes! * 60 < DURATION_RANGES[index][1];
      }) : selected.some(tag => video.tags.includes(tag))));
  });
  return [...new Map(matches.map(video => [video.id, video])).values()]
    .sort((a, b) => (b.viewCount ?? -1) - (a.viewCount ?? -1));
}
