/** Anatomical diagram keys; exercise artwork comes from MoveKit posters. */
const WORKOUT_MUSCLE_KEYS = ['shoulders', 'biceps', 'triceps', 'back', 'chest', 'abs',
  'lower_back', 'glutes', 'quads', 'hamstrings', 'calves', 'forearms', 'obliques', 'hips',
  'neck', 'trapezius', 'adductors', 'tibialis', 'full_body'] as const;
export type WorkoutMuscleImageKey = typeof WORKOUT_MUSCLE_KEYS[number];
const ALIASES: Readonly<Record<string, WorkoutMuscleImageKey>> = {
  shoulder: 'shoulders', deltoids: 'shoulders', bicep: 'biceps', tricep: 'triceps',
  forearm: 'forearms', quadriceps: 'quads', quadricep: 'quads', quad: 'quads',
  hamstring: 'hamstrings', calf: 'calves', glute: 'glutes',
  abdominals: 'abs', abdomen: 'abs', abdominal: 'abs', core: 'abs',
  'lower back': 'lower_back', 'hip muscles': 'hips', 'hip muscle': 'hips', hip: 'hips',
  traps: 'trapezius', 'inner thighs': 'adductors', shins: 'tibialis',
  'full body': 'full_body', fullbody: 'full_body', 'whole body': 'full_body',
};

export function workoutMuscleImageKey(muscle: string): WorkoutMuscleImageKey {
  const name = muscle.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  const alias = Object.prototype.hasOwnProperty.call(ALIASES, name) ? ALIASES[name] : undefined;
  if (alias) return alias;
  if ((WORKOUT_MUSCLE_KEYS as readonly string[]).includes(name)) return name as WorkoutMuscleImageKey;
  // A generic category image never implies an unrecognized custom muscle mapping.
  return 'full_body';
}
