import type { WorkoutCategory } from '@/src/data/workouts';
import type { WorkoutPlan, WorkoutSession } from '@/src/workouts/types';

const CIVIL_DAY_MS = 86_400_000;
type RepeatCycle = NonNullable<WorkoutPlan['repeatCycle']>;
const civilDay = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / CIVIL_DAY_MS);
const civilDate = (day: number) => new Date(day * CIVIL_DAY_MS).toISOString().slice(0, 10);

export function isWorkoutRepeatCycle(value: unknown): value is RepeatCycle {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const cycle = value as Partial<RepeatCycle>;
  return isWorkoutDate(cycle.anchorDate) && new Date(`${cycle.anchorDate}T12:00:00Z`).getUTCDay() === 1
    && cycle.lengthDays === 14 && Array.isArray(cycle.dayOffsets) && cycle.dayOffsets.length > 0
    && cycle.dayOffsets.length <= 14 && cycle.dayOffsets.every(day => Number.isInteger(day) && day >= 0 && day < 14)
    && new Set(cycle.dayOffsets).size === cycle.dayOffsets.length;
}

/** Always start a clean future Monday; no pre-save occurrences in a partial week. */
export function nextAlternatingWeekAnchor(weekdays: readonly number[], today: string): string {
  if (validateWorkoutWeekdays([...weekdays]).length !== 3 || !isWorkoutDate(today)) {
    throw new Error('Choose three different training days and a valid start date.');
  }
  const day = new Date(`${today}T12:00:00Z`).getUTCDay();
  return civilDate(civilDay(today) + ((8 - day) % 7 || 7));
}

export function createAlternatingWorkoutCycles(weekdays: readonly number[], anchorDate: string): [RepeatCycle, RepeatCycle] {
  const days = validateWorkoutWeekdays([...weekdays]);
  if (days.length !== 3 || !isWorkoutRepeatCycle({ anchorDate, lengthDays: 14, dayOffsets: [0] })) {
    throw new Error('Choose three different training days and a Monday start date.');
  }
  const slots = [0, 1].flatMap(week => days.map(day => week * 7 + (day + 6) % 7));
  return [0, 1].map(index => ({ anchorDate, lengthDays: 14 as const,
    dayOffsets: slots.filter((_, slot) => slot % 2 === index) })) as [RepeatCycle, RepeatCycle];
}

export function getWorkoutRepeatWeekdays(plan: WorkoutPlan): number[] {
  if (!isWorkoutRepeatCycle(plan.repeatCycle)) return [];
  return validateWorkoutWeekdays(plan.repeatCycle.dayOffsets.map(offset => (offset + 1) % 7));
}

export function isWorkoutDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime()) && date.getFullYear() === Number(value.slice(0, 4))
    && date.getMonth() + 1 === Number(value.slice(5, 7)) && date.getDate() === Number(value.slice(8, 10));
}

/** A removed occurrence affects its calendar date, never every matching weekday. */
export function isWorkoutScheduledOn(plan: WorkoutPlan, date: string): boolean {
  if (!isWorkoutDate(date) || plan.excludedDates?.includes(date)) return false;
  if (plan.repeatCycle !== undefined) {
    if (plan.oneTimeDate || !isWorkoutRepeatCycle(plan.repeatCycle) || !Array.isArray(plan.weekdays) || plan.weekdays.length) return false;
    const offset = civilDay(date) - civilDay(plan.repeatCycle.anchorDate);
    return offset >= 0 && plan.repeatCycle.dayOffsets.includes(offset % plan.repeatCycle.lengthDays);
  }
  return plan.oneTimeDate ? plan.oneTimeDate === date : plan.weekdays.includes(new Date(`${date}T12:00:00`).getDay());
}

/** Next actual occurrence, including future cycle anchors and removed dates. */
export function nextWorkoutScheduledDate(plan: WorkoutPlan, fromDate: string): string | null {
  if (!isWorkoutDate(fromDate)) return null;
  if (plan.oneTimeDate) return plan.oneTimeDate >= fromDate && isWorkoutScheduledOn(plan, plan.oneTimeDate) ? plan.oneTimeDate : null;
  const cycle = plan.repeatCycle;
  if (cycle !== undefined && (!isWorkoutRepeatCycle(cycle) || !Array.isArray(plan.weekdays) || plan.weekdays.length)) return null;
  const period = cycle?.lengthDays ?? 7;
  const anchor = cycle ? civilDay(cycle.anchorDate) : civilDay('1970-01-05');
  const offsets = cycle?.dayOffsets ?? plan.weekdays.filter(day => Number.isInteger(day) && day >= 0 && day <= 6).map(day => (day + 6) % 7);
  const from = civilDay(fromDate), excluded = new Set(plan.excludedDates ?? []);
  let next: string | null = null;
  for (const offset of offsets) {
    const first = anchor + offset;
    let candidate = first + Math.max(0, Math.ceil((from - first) / period)) * period;
    for (let skipped = 0; skipped <= excluded.size; skipped++, candidate += period) {
      const date = civilDate(candidate);
      if (!isWorkoutDate(date)) break;
      if (!excluded.has(date)) { if (next === null || date < next) next = date; break; }
    }
  }
  return next;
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
