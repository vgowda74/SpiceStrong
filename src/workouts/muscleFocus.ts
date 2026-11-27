import type { WorkoutArea } from './types';

/** UI focus choices and the exercise-library muscle names they match. */
export const MUSCLE_FOCUS_OPTIONS = [
  { id: 'shoulders', label: 'Shoulders', muscles: ['Shoulders'] },
  { id: 'biceps', label: 'Biceps', muscles: ['Biceps'] },
  { id: 'triceps', label: 'Triceps', muscles: ['Triceps'] },
  { id: 'back', label: 'Back', muscles: ['Back'] },
  { id: 'chest', label: 'Chest', muscles: ['Chest'] },
  { id: 'abs', label: 'Abs', muscles: ['Core', 'Abdominals', 'Obliques'] },
  { id: 'lower_back', label: 'Lower Back', muscles: ['Lower back'] },
  { id: 'glutes', label: 'Glutes', muscles: ['Glutes'] },
  { id: 'quads', label: 'Quads', muscles: ['Quads'] },
  { id: 'hamstrings', label: 'Hamstrings', muscles: ['Hamstrings'] },
  { id: 'calves', label: 'Calves', muscles: ['Calves'] },
  { id: 'forearms', label: 'Forearms', muscles: ['Forearms'] },
  { id: 'trapezius', label: 'Trapezius', muscles: ['Trapezius'] },
  { id: 'adductors', label: 'Inner thighs', muscles: ['Adductors'] },
  { id: 'tibialis', label: 'Shins', muscles: ['Tibialis'] },
  { id: 'neck', label: 'Neck', muscles: ['Neck'] },
] as const;

export type MuscleFocusId = typeof MUSCLE_FOCUS_OPTIONS[number]['id'];

interface WorkoutFocusPreset {
  area: WorkoutArea;
  label: string;
  muscleIds: readonly MuscleFocusId[];
}

export const WORKOUT_FOCUS_PRESETS: readonly WorkoutFocusPreset[] = [
  { area: 'full', label: 'Full Body', muscleIds: MUSCLE_FOCUS_OPTIONS.map(option => option.id) },
  { area: 'upper', label: 'Upper Body', muscleIds: ['shoulders', 'biceps', 'triceps', 'back', 'chest', 'forearms', 'trapezius', 'neck'] },
  { area: 'lower', label: 'Lower Body', muscleIds: ['glutes', 'quads', 'hamstrings', 'calves', 'adductors', 'tibialis'] },
  { area: 'back', label: 'Back', muscleIds: ['back', 'lower_back', 'trapezius'] },
  { area: 'core', label: 'Core', muscleIds: ['abs', 'lower_back'] },
];

/** Validate untrusted route CSV, keeping a nonempty selection within its preset. */
export function parseWorkoutFocus(area: unknown, muscles: unknown): { area: WorkoutArea; targetMuscles: MuscleFocusId[] } {
  const preset = WORKOUT_FOCUS_PRESETS.find(option => option.area === area) ?? WORKOUT_FOCUS_PRESETS[0];
  const requested = typeof muscles === 'string' ? muscles.slice(0, 400).split(',').map(value => value.trim()) : [];
  const targetMuscles = preset.muscleIds.filter(id => requested.includes(id));
  return { area: preset.area, targetMuscles: targetMuscles.length ? targetMuscles : [...preset.muscleIds] };
}
