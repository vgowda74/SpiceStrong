/** Exercise identities are stable so edited plans can share comparable history. */
export const EXERCISE_TEMPLATES = [
  { id: 'squat', name: 'Squat', muscle: 'Quads', equipment: 'Bodyweight' },
  { id: 'goblet-squat', name: 'Goblet squat', muscle: 'Quads', equipment: 'Dumbbells' },
  { id: 'lunge', name: 'Lunge', muscle: 'Quads', equipment: 'Bodyweight' },
  { id: 'romanian-deadlift', name: 'Romanian deadlift', muscle: 'Hamstrings', equipment: 'Dumbbells' },
  { id: 'glute-bridge', name: 'Glute bridge', muscle: 'Glutes', equipment: 'Bodyweight' },
  { id: 'calf-raise', name: 'Calf raise', muscle: 'Calves', equipment: 'Bodyweight' },
  { id: 'push-up', name: 'Push-up', muscle: 'Chest', equipment: 'Bodyweight' },
  { id: 'bench-press', name: 'Bench press', muscle: 'Chest', equipment: 'Dumbbells' },
  { id: 'shoulder-press', name: 'Shoulder press', muscle: 'Shoulders', equipment: 'Dumbbells' },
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
] as const;

export interface WorkoutDemo { id: string; exerciseId: string; title: string; url: string }
/** Only add reviewed, owned/licensed demonstration assets here. No generated placeholders. */
export const WORKOUT_DEMOS: readonly WorkoutDemo[] = [];
