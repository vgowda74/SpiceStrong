import { EXERCISE_TEMPLATES } from './exercises';
import { WORKOUT_MUSCLE_IMAGES, type WorkoutMuscleImageKey } from './muscleImages';
import type { WorkoutExercise } from './types';
import { GENERATED_EXERCISE_IMAGES } from './generatedExerciseImages';

// Only reuse a generated picture for the movement it actually depicts.
const EXACT_IMAGES: Readonly<Record<string, WorkoutMuscleImageKey>> = {
  'goblet-squat': 'quads', 'biceps-curl': 'biceps',
  'triceps-kickback': 'triceps', row: 'back',
  'dumbbell-floor-press': 'chest', plank: 'abs',
  'bird-dog': 'lower_back', 'glute-bridge': 'glutes',
  'romanian-deadlift': 'hamstrings', 'calf-raise': 'calves',
  'wrist-curl': 'forearms', 'side-plank': 'obliques',
  'standing-hip-abduction': 'hips', 'lateral-raise': 'shoulders',
};

export function workoutExerciseImage(exercise: Pick<WorkoutExercise, 'name' | 'equipment' | 'libraryId'>) {
  const template = exercise.libraryId
    ? EXERCISE_TEMPLATES.find(item => item.id === exercise.libraryId)
    : EXERCISE_TEMPLATES.find(item => item.name.trim().toLowerCase() === exercise.name.trim().toLowerCase());
  if (!template || template.equipment !== exercise.equipment) return undefined;
  if (GENERATED_EXERCISE_IMAGES[template.id]) return GENERATED_EXERCISE_IMAGES[template.id];
  const key = EXACT_IMAGES[template.id];
  return key ? WORKOUT_MUSCLE_IMAGES[key] : undefined;
}
