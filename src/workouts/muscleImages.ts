/** Original AI-generated category illustrations, bundled locally for offline use.
 * Each picture represents a muscle group, not every exercise/equipment variation.
 */
export const WORKOUT_MUSCLE_IMAGES = {
  shoulders: require('@/assets/images/workouts/shoulders.png'),
  biceps: require('@/assets/images/workouts/biceps.png'),
  triceps: require('@/assets/images/workouts/triceps.png'),
  back: require('@/assets/images/workouts/back.png'),
  chest: require('@/assets/images/workouts/chest.png'),
  abs: require('@/assets/images/workouts/abs.png'),
  lower_back: require('@/assets/images/workouts/lower_back.png'),
  glutes: require('@/assets/images/workouts/glutes.png'),
  quads: require('@/assets/images/workouts/quads.png'),
  hamstrings: require('@/assets/images/workouts/hamstrings.png'),
  calves: require('@/assets/images/workouts/calves.png'),
  forearms: require('@/assets/images/workouts/forearms.png'),
  obliques: require('@/assets/images/workouts/obliques.png'),
  hips: require('@/assets/images/workouts/hips.png'),
  full_body: require('@/assets/images/workouts/full_body.png'),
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
