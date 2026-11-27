import { LEGACY_HOME_EXERCISES } from './homeExercises';

/** Exercise identities are stable so edited plans can share comparable history. */
export const LEGACY_EXERCISE_TEMPLATES = [
  { id: 'squat', name: 'Squat', muscle: 'Quads', equipment: 'Bodyweight' },
  { id: 'goblet-squat', name: 'Goblet squat', muscle: 'Quads', equipment: 'Dumbbells' },
  { id: 'lunge', name: 'Lunge', muscle: 'Quads', equipment: 'Bodyweight' },
  { id: 'romanian-deadlift', name: 'Romanian deadlift', muscle: 'Hamstrings', equipment: 'Dumbbells' },
  { id: 'glute-bridge', name: 'Glute bridge', muscle: 'Glutes', equipment: 'Bodyweight' },
  { id: 'calf-raise', name: 'Calf raise', muscle: 'Calves', equipment: 'Bodyweight' },
  { id: 'push-up', name: 'Push-up', muscle: 'Chest', equipment: 'Bodyweight' },
  { id: 'bench-press', name: 'Flat dumbbell bench press', muscle: 'Chest', equipment: 'Dumbbells' },
  { id: 'shoulder-press', name: 'Standing dumbbell shoulder press', muscle: 'Shoulders', equipment: 'Dumbbells' },
  { id: 'lateral-raise', name: 'Lateral raise', muscle: 'Shoulders', equipment: 'Dumbbells' },
  { id: 'row', name: 'Row', muscle: 'Back', equipment: 'Dumbbells' },
  { id: 'lat-pulldown', name: 'Lat pulldown', muscle: 'Back', equipment: 'Cable' },
  { id: 'biceps-curl', name: 'Biceps curl', muscle: 'Biceps', equipment: 'Dumbbells' },
  { id: 'triceps-extension', name: 'Triceps extension', muscle: 'Triceps', equipment: 'Dumbbells' },
  { id: 'wrist-curl', name: 'Wrist curl', muscle: 'Forearms', equipment: 'Dumbbells' },
  { id: 'plank', name: 'Plank', muscle: 'Core', equipment: 'Bodyweight' },
  { id: 'dead-bug', name: 'Dead bug', muscle: 'Core', equipment: 'Bodyweight' },
  { id: 'side-plank', name: 'Side plank', muscle: 'Obliques', equipment: 'Bodyweight' },
  { id: 'kettlebell-deadlift', name: 'Kettlebell deadlift', muscle: 'Glutes', equipment: 'Kettlebell' },
  { id: 'band-biceps-curl', name: 'Resistance-band biceps curl', muscle: 'Biceps', equipment: 'Resistance band' },
  { id: 'band-chest-press', name: 'Band-around-back chest press', muscle: 'Chest', equipment: 'Resistance band', description: 'This version places the band around the upper back, under the arms; it does not use an external anchor.' },
  { id: 'barbell-curl', name: 'Barbell biceps curl', muscle: 'Biceps', equipment: 'Barbell' },
  { id: 'barbell-row', name: 'Barbell bent-over row', muscle: 'Back', equipment: 'Barbell' },
  { id: 'chair-sit-to-stand', name: 'Chair sit-to-stand', muscle: 'Quads', equipment: 'Chair' },
  ...LEGACY_HOME_EXERCISES,
] as const;

export interface WorkoutDemo { id: string; exerciseId: string; title: string; url: string }
/** Only add reviewed, owned/licensed demonstration assets here. No generated placeholders. */
export const WORKOUT_DEMOS: readonly WorkoutDemo[] = [];

/** Short technique cues shown for both existing and newly created plans. */
export const LEGACY_EXERCISE_INSTRUCTIONS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(LEGACY_HOME_EXERCISES.map(exercise => [exercise.id, exercise.description])),
  squat: 'Sit your hips back and bend your knees, then stand tall with your feet planted.',
  'goblet-squat': 'Hold a weight at your chest, squat down with your chest lifted, then stand tall.',
  lunge: 'Step forward, bend both knees to lower your body, then push back to standing.',
  'romanian-deadlift': 'Keep your knees slightly bent, hinge your hips back with a flat back, then stand tall.',
  'glute-bridge': 'Lie with knees bent and feet flat, lift your hips, then lower with control.',
  'calf-raise': 'Rise onto the balls of your feet, pause briefly, then slowly lower your heels.',
  'push-up': 'Keep your body in a straight line, lower your chest toward the floor, then press up.',
  'bench-press': 'Lie on a bench, lower the weights beside your chest, then press them upward.',
  'shoulder-press': 'Start with weights at shoulder height and press overhead without arching your back.',
  'lateral-raise': 'With elbows slightly bent, raise your arms out to shoulder height, then lower slowly.',
  row: 'Hinge forward with a flat back, pull the weights toward your ribs, then lower slowly.',
  'lat-pulldown': 'Pull the bar toward your upper chest with elbows moving down, then return with control.',
  'biceps-curl': 'Keep elbows close to your sides, curl the weights up, then lower with control.',
  'triceps-extension': 'Hold a weight overhead, bend your elbows to lower it behind your head, then extend.',
  'wrist-curl': 'Support your forearms with palms up, curl your wrists upward, then lower slowly.',
  plank: 'Rest on your forearms and toes, brace your core, and keep your body straight.',
  'dead-bug': 'Lie on your back, extend opposite arm and leg while keeping your lower back steady.',
  'side-plank': 'Support yourself on one forearm and the side of your foot, keeping your hips lifted.',
  'kettlebell-deadlift': 'Hinge at your hips, grip the kettlebell between your feet, then stand with a flat back.',
  'band-biceps-curl': 'Stand on the band, keep elbows by your sides, and curl your hands toward your shoulders.',
  'band-chest-press': 'Place the band around your upper back under your arms, then press your hands forward.',
  'barbell-curl': 'Keep elbows close to your sides, curl the bar toward your shoulders, then lower slowly.',
  'barbell-row': 'Hinge forward with a flat back, pull the bar toward your lower ribs, then lower slowly.',
  'chair-sit-to-stand': 'Sit on a stable chair with feet flat, lean slightly forward, then stand and sit with control.',
};

export const LEGACY_TIMED_EXERCISE_IDS: ReadonlySet<string> = new Set([
  'plank', 'side-plank', ...LEGACY_HOME_EXERCISES.filter(exercise => exercise.timed).map(exercise => exercise.id),
]);
