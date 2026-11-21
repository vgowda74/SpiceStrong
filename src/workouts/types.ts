import type { WorkoutIntensity, WorkoutLocation } from './setup';
import type { MuscleFocusId } from './muscleFocus';
import type { CardioPreferenceId, HealthRestrictionId } from './preferences';
import type { WarmupExerciseId } from './warmups';

export type WorkoutStage = 'warmup' | 'strength' | 'cardio' | 'cooldown';
export type WorkoutArea = 'full' | 'upper' | 'lower' | 'back' | 'core';
export type WeightUnit = 'lb' | 'kg';
export type WeightBasis = 'per_hand' | 'total' | 'bodyweight' | 'unspecified';
export type SetValues = { reps: number | null; weight: number | null; seconds: number | null; unit: WeightUnit; basis: WeightBasis };
export type PlannedSet = SetValues & { id: string; addedDuringSession?: boolean; restSeconds?: number };
export interface WorkoutExercise {
  id: string; libraryId?: string; addedDuringSession?: boolean; imageUri?: string; name: string; description: string;
  stage: WorkoutStage; muscle: string; equipment: string;
  video: { source: 'external' | 'spicestrong'; url: string } | null;
  sets: PlannedSet[]; restSeconds: number;
  warmupExerciseIds?: WarmupExerciseId[];
}
export interface WorkoutPlan {
  customTemplate?: boolean;
  id: string; version: 1; name: string; area: WorkoutArea;
  location?: WorkoutLocation; targetMinutes?: number;
  intensity?: WorkoutIntensity; availableEquipment?: string[]; workoutType?: 'strength';
  targetMuscles?: MuscleFocusId[];
  cardioPreferences?: CardioPreferenceId[]; healthRestrictions?: HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
  weekdays: number[]; oneTimeDate?: string; exercises: WorkoutExercise[]; updatedAt: string;
}
export interface LoggedSet extends SetValues {
  exerciseId: string; setId: string; completedAt: string; source: 'manual' | 'voice';
}
export interface WorkoutNote { exerciseId: string; transcript: string; recordedAt: string }
export interface WorkoutSession {
  id: string; version: 1; plan: WorkoutPlan; startedAt: string;
  finishedAt: string | null; status: 'active' | 'completed' | 'incomplete';
  completedExercises?: { exerciseId: string; completedAt: string }[];
  completedSets?: { exerciseId: string; setId: string; completedAt: string }[];
  exerciseIndex: number; setIndex: number; results: LoggedSet[]; notes: WorkoutNote[];
  restUntil: number | null; restPausedSeconds: number | null;
  movementUntil: number | null; movementPausedSeconds: number | null;
  healthMetrics?: { activeCalories?: number; averageHeartRate?: number; maxHeartRate?: number;
    estimatedMaxHeartRate?: number; heartRateZoneMinutes?: number[]; heartRateZonesEstimated?: true };
}
export interface WorkoutVoiceDraft { setNumber: number; reps: number | null; weight: number | null; seconds: number | null; unit: WeightUnit | null; basis: WeightBasis }
