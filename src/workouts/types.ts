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
  /** Editable plan suggestions, never a completed set or a physiological estimate. */
  startingLoad?: { source: 'light_default' | 'logged'; libraryId: string; weight: number; unit: WeightUnit; basis: 'per_hand' | 'total'; recordedAt?: string };
  id: string; libraryId?: string; addedDuringSession?: boolean; imageUri?: string; name: string; description: string;
  stage: WorkoutStage; muscle: string; equipment: string;
  video: { source: 'external' | 'spicestrong'; url: string } | null;
  sets: PlannedSet[]; restSeconds: number;
  warmupExerciseIds?: WarmupExerciseId[];
  /** Explicit opt-in for generated, automatically timed demonstration segments. */
  guidedRoutine?: { kind: 'warmup' | 'cooldown'; side?: 'left' | 'right' };
}
export interface WorkoutPlan {
  /** Civil-date recurrence for an alternating two-week program; weekdays stays empty. */
  repeatCycle?: { anchorDate: string; lengthDays: 14; dayOffsets: number[] };
  /** Last applied package guidance version; explicit user edits stay authoritative. */
  programSource?: { programId: string; routineId: string; guidedRevision: 1 | 2 };
  running?: { level: 'beginner' | 'intermediate' | 'advanced' | 'custom'; runSeconds: number; walkSeconds: number;
    autoProgress: boolean; revision: number; changedAt: string; progressionNote?: string };
  customTemplate?: boolean;
  id: string; version: 1; name: string; area: WorkoutArea;
  location?: WorkoutLocation; targetMinutes?: number;
  intensity?: WorkoutIntensity; availableEquipment?: string[]; workoutType?: 'strength' | 'running';
  targetMuscles?: MuscleFocusId[];
  cardioPreferences?: CardioPreferenceId[]; healthRestrictions?: HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
  weekdays: number[]; oneTimeDate?: string; excludedDates?: string[]; exercises: WorkoutExercise[]; updatedAt: string;
}
export interface LoggedSet extends SetValues {
  exerciseId: string; setId: string; completedAt: string; source: 'manual' | 'voice';
}
export interface WorkoutNote { exerciseId: string; transcript: string; recordedAt: string }
export interface RunningEvent { id: string; at: number; phase: 'run' | 'walk' | 'finish'; targetSeconds?: number }
export interface RunningFeedback { effort: 'easy' | 'manageable' | 'hard'; pain: boolean; extraRecovery: boolean; savedAt: string }
export interface WorkoutSession {
  /** Position in the blank template slideshow; advancing does not log work. */
  templateSlideIndex?: number;
  /** Explicit Next confirmations for blank activities without invented set results. */
  completedTemplateActivities?: string[];
  /** The user chose to finish for today before completing every planned exercise. */
  endedEarly?: true;
  runningEvents?: RunningEvent[];
  runningFeedback?: RunningFeedback;
  id: string; version: 1; plan: WorkoutPlan; startedAt: string;
  finishedAt: string | null; status: 'active' | 'completed' | 'incomplete';
  /** Navigation markers do not imply logged sets; skipped movements stay explicit. */
  completedExercises?: { exerciseId: string; completedAt: string; skipped?: true }[];
  completedSets?: { exerciseId: string; setId: string; completedAt: string }[];
  exerciseIndex: number; setIndex: number; results: LoggedSet[]; notes: WorkoutNote[];
  restUntil: number | null; restPausedSeconds: number | null;
  movementUntil: number | null; movementPausedSeconds: number | null;
  /** Associates a movement deadline with its exact exercise; absent in older sessions. */
  movementExerciseId?: string | null;
  healthMetrics?: { activeCalories?: number; averageHeartRate?: number; maxHeartRate?: number;
    estimatedMaxHeartRate?: number; heartRateZoneMinutes?: number[]; heartRateZonesEstimated?: true };
}
export interface WorkoutVoiceDraft { setNumber: number; reps: number | null; weight: number | null; seconds: number | null; unit: WeightUnit | null; basis: WeightBasis }
