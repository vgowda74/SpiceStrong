/** Picker choices only; choosing one does not prescribe volume or add it to a plan. */
export const WARMUP_EXERCISES = [
  { id: 'warmup-jumping-jacks', name: 'Jumping jacks', muscle: 'Full body', equipment: 'Bodyweight', description: 'Jumping jacks with an overhead arm reach.' },
  { id: 'warmup-burpees', name: 'Burpees', muscle: 'Full body', equipment: 'Bodyweight', description: 'A floor-supported burpee with a squat and an overhead jumping finish.' },
  { id: 'warmup-push-ups', name: 'Push-ups', muscle: 'Chest', equipment: 'Bodyweight', description: 'Floor push-ups supported through the hands.' },
  { id: 'warmup-sit-ups', name: 'Sit-ups', muscle: 'Core', equipment: 'Bodyweight', description: 'Bent-knee sit-ups on the floor.' },
  { id: 'warmup-arm-swings', name: 'Arm swings', muscle: 'Shoulders', equipment: 'Bodyweight', description: 'Standing arm swings across the body, below shoulder height.' },
  { id: 'warmup-arm-circles-forward', name: 'Forward arm circles', muscle: 'Shoulders', equipment: 'Bodyweight', description: 'Full standing arm circles moving forward, including an overhead reach.' },
  { id: 'warmup-arm-circles-backward', name: 'Backward arm circles', muscle: 'Shoulders', equipment: 'Bodyweight', description: 'Full standing arm circles moving backward, including an overhead reach.' },
  { id: 'warmup-shoulder-rolls', name: 'Shoulder rolls', muscle: 'Shoulders', equipment: 'Bodyweight', description: 'Standing shoulder rolls with arms resting by your sides.' },
  { id: 'warmup-standing-knee-raises', name: 'Standing knee raises', muscle: 'Hip muscles', equipment: 'Bodyweight', description: 'Alternating standing knee raises toward waist height.' },
  { id: 'warmup-march-in-place', name: 'March in place', muscle: 'Full body', equipment: 'Bodyweight', description: 'March in place without jumping.' },
  { id: 'warmup-torso-rotations', name: 'Torso rotations', muscle: 'Core', equipment: 'Bodyweight', description: 'Standing torso turns with both feet planted and arms below shoulder height.' },
  { id: 'warmup-butt-kicks', name: 'Heel / butt kicks', muscle: 'Hamstrings', equipment: 'Bodyweight', description: 'Jogging heel kicks in place, alternating heels toward the buttocks.' },
] as const;

export type WarmupExerciseId = typeof WARMUP_EXERCISES[number]['id'];

/** Validate the complete selection before normalizing; never drop unknown moves. */
export function normalizeWarmupExerciseIds(value: unknown): WarmupExerciseId[] {
  if (!Array.isArray(value) || !value.length || value.length > WARMUP_EXERCISES.length) {
    throw new Error(`Choose between 1 and ${WARMUP_EXERCISES.length} warm-up movements.`);
  }
  const ids = Array.from(value);
  if (ids.some(id => typeof id !== 'string' || !WARMUP_EXERCISES.some(option => option.id === id))) {
    throw new Error('Choose recognized warm-up movements.');
  }
  return [...new Set(ids)] as WarmupExerciseId[];
}
