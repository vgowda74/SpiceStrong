import type { WorkoutCategory } from '@/src/data/workouts';
import type { WorkoutPlan, WorkoutSession } from '@/src/workouts/types';

export function isWorkoutDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime()) && date.getFullYear() === Number(value.slice(0, 4))
    && date.getMonth() + 1 === Number(value.slice(5, 7)) && date.getDate() === Number(value.slice(8, 10));
}

/** A removed occurrence affects its calendar date, never every matching weekday. */
export function isWorkoutScheduledOn(plan: WorkoutPlan, date: string): boolean {
  if (!isWorkoutDate(date) || plan.excludedDates?.includes(date)) return false;
  return plan.oneTimeDate ? plan.oneTimeDate === date : plan.weekdays.includes(new Date(`${date}T12:00:00`).getDay());
}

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
  /** Meditation time from opening the session screen to tapping Completed. */
  sessionStartedAt?: string;
  durationSeconds?: number;
  durationSource?: 'session_elapsed';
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
