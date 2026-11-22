/** Original AI-generated category illustrations, bundled locally for offline use.
 * Each picture represents a muscle group, not every exercise/equipment variation.
 */
export const WORKOUT_MUSCLE_IMAGES = {
  shoulders: require('@/assets/images/workouts/optimized/shoulders.jpg'),
  biceps: require('@/assets/images/workouts/optimized/biceps.jpg'),
  triceps: require('@/assets/images/workouts/optimized/triceps.jpg'),
  back: require('@/assets/images/workouts/optimized/back.jpg'),
  chest: require('@/assets/images/workouts/optimized/chest.jpg'),
  abs: require('@/assets/images/workouts/optimized/abs.jpg'),
  lower_back: require('@/assets/images/workouts/optimized/lower_back.jpg'),
  glutes: require('@/assets/images/workouts/optimized/glutes.jpg'),
  quads: require('@/assets/images/workouts/optimized/quads.jpg'),
  hamstrings: require('@/assets/images/workouts/optimized/hamstrings.jpg'),
  calves: require('@/assets/images/workouts/optimized/calves.jpg'),
  forearms: require('@/assets/images/workouts/optimized/forearms.jpg'),
  obliques: require('@/assets/images/workouts/optimized/obliques.jpg'),
  hips: require('@/assets/images/workouts/optimized/hips.jpg'),
  full_body: require('@/assets/images/workouts/optimized/full_body.jpg'),
} as const;

export type WorkoutMuscleImageKey = keyof typeof WORKOUT_MUSCLE_IMAGES;
const ALIASES: Readonly<Record<string, WorkoutMuscleImageKey>> = {
  shoulder: 'shoulders', deltoids: 'shoulders', bicep: 'biceps', tricep: 'triceps',
  forearm: 'forearms', quadriceps: 'quads', quadricep: 'quads', quad: 'quads',
  hamstring: 'hamstrings', calf: 'calves', glute: 'glutes',
  abdominals: 'abs', abdomen: 'abs', abdominal: 'abs', core: 'abs',
  'lower back': 'lower_back', 'hip muscles': 'hips', 'hip muscle': 'hips', hip: 'hips',
  'full body': 'full_body', fullbody: 'full_body', 'whole body': 'full_body',
};

export function workoutMuscleImageKey(muscle: string): WorkoutMuscleImageKey {
  const name = muscle.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  const alias = Object.prototype.hasOwnProperty.call(ALIASES, name) ? ALIASES[name] : undefined;
  if (alias) return alias;
  if (Object.prototype.hasOwnProperty.call(WORKOUT_MUSCLE_IMAGES, name)) return name as WorkoutMuscleImageKey;
  // A generic category image never implies an unrecognized custom muscle mapping.
  return 'full_body';
}
