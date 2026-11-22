import type { WorkoutSession } from '@/src/workouts/types';

export type WorkoutHealthMetrics = NonNullable<WorkoutSession['healthMetrics']>;

function within(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;
}

/** Validate stored and incoming Watch measurements without inventing missing data. */
export function watchWorkoutHealthMetrics(value: unknown): WorkoutHealthMetrics | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const supplied = value as Record<string, unknown>;
  const metrics: WorkoutHealthMetrics = {};
  if (within(supplied.activeCalories, 0, 100_000)) metrics.activeCalories = supplied.activeCalories;
  if (within(supplied.averageHeartRate, 20, 300)) metrics.averageHeartRate = Math.round(supplied.averageHeartRate);
  if (within(supplied.maxHeartRate, 20, 300)
    && (metrics.averageHeartRate === undefined || supplied.maxHeartRate >= metrics.averageHeartRate)) {
    metrics.maxHeartRate = Math.round(supplied.maxHeartRate);
  }
  const zones = supplied.heartRateZoneMinutes;
  const validZones = Array.isArray(zones) && zones.length === 5
    && zones.every(minutes => within(minutes, 0, 1440))
    && zones.reduce((sum: number, minutes: number) => sum + minutes, 0) <= 1440;
  // Zones use the age-based maximum recorded with this session, never a newly
  // loaded profile. Partial zone payloads cannot stand in for measured zones.
  if (validZones && zones && within(supplied.estimatedMaxHeartRate, 100, 240)
    && (metrics.averageHeartRate !== undefined || metrics.maxHeartRate !== undefined || zones.some(minutes => minutes > 0))) {
    metrics.estimatedMaxHeartRate = Math.round(supplied.estimatedMaxHeartRate);
    metrics.heartRateZoneMinutes = [...zones];
    metrics.heartRateZonesEstimated = true;
  }
  return Object.keys(metrics).length ? metrics : null;
}
