import type { WorkoutCategory } from '@/src/data/workouts';
import type { WorkoutSession } from '@/src/workouts/types';

/** A recurring Explore video, kept separate from editable strength plans. */
export interface ScheduledWorkoutVideo {
  id: string;
  videoId: string;
  title: string;
  creator: string;
  category: WorkoutCategory['id'];
  minutes: number | null;
  url: string;
  weekdays: number[];
  updatedAt: string;
}

/** An explicit completion, independent of the video's recurring schedule. */
export interface WorkoutVideoCompletion {
  id: string;
  videoId: string;
  title: string;
  creator: string;
  category: WorkoutCategory['id'];
  completedAt: string;
  /** Calendar date at the moment of completion, preserved across timezone changes. */
  completedDate: string;
  /** Present only when the user explicitly completes a tracked video run. */
  trackingSessionId?: string;
  healthMetrics?: WorkoutSession['healthMetrics'];
}

export const WORKOUT_CALENDAR_DAYS = [
  { value: 1, label: 'Mon' }, { value: 2, label: 'Tue' }, { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' }, { value: 5, label: 'Fri' }, { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
] as const;

/** Validate all supplied days before deduplicating; Sunday is JavaScript day 0. */
export function validateWorkoutWeekdays(value: unknown): number[] {
  if (!Array.isArray(value) || !value.length || Array.from(value).some(day => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('Choose at least one valid day, Monday through Sunday.');
  }
  return [...new Set(value as number[])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}
