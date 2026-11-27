import type { WorkoutExercise } from './types';

/** One-exercise visual pilot; the remaining catalog/media keeps its existing behavior. */
export const MOVEKIT_BENCH_PRESS_PILOT_ENABLED = true;

const DUMBBELL_BENCH_PRESS_PILOT = {
  slug: 'dumbbell-bench-press',
  name: 'Flat Dumbbell Bench Press',
  // Sampled from this clip's neutral edges so portrait space blends with the footage.
  backgroundColor: '#ECECE9',
  poster: require('@/assets/images/workouts/movekit/dumbbell-bench-press.jpg') as number,
  video: require('@/assets/videos/dumbbell-bench-press.mp4') as number,
} as const;

export function getMoveKitPilotMedia(exercise: Pick<WorkoutExercise, 'name' | 'equipment' | 'libraryId'>) {
  if (!MOVEKIT_BENCH_PRESS_PILOT_ENABLED || exercise.equipment.trim().toLowerCase() !== 'dumbbells') return undefined;
  // A barbell/machine bench press or an ambiguous generic name must not inherit this clip.
  const matchesId = exercise.libraryId === 'bench-press' || exercise.libraryId === 'movekit:dumbbell-bench-press';
  const matchesName = !exercise.libraryId && ['flat dumbbell bench press', 'dumbbell bench press'].includes(exercise.name.trim().toLowerCase());
  return matchesId || matchesName ? DUMBBELL_BENCH_PRESS_PILOT : undefined;
}
