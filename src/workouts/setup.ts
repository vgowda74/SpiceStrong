import { parseWorkoutPreferences, type CardioPreferenceId, type HealthRestrictionId } from './preferences';

export const WORKOUT_LOCATIONS = [
  { value: 'gym', label: 'Gym' },
  { value: 'home', label: 'Home' },
] as const;

export type WorkoutLocation = typeof WORKOUT_LOCATIONS[number]['value'];

export const WORKOUT_DURATIONS = [15, 30, 45, 60] as const;
export const DEFAULT_WORKOUT_DURATION = 30;
// Retain older plan lengths for saved workouts and existing setup links.
export const SUPPORTED_WORKOUT_DURATIONS = [...WORKOUT_DURATIONS, 10, 25, 35] as const;

export const WORKOUT_INTENSITIES = [
  { value: 'basic', label: 'Basic' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'high', label: 'High' },
] as const;
export type WorkoutIntensity = typeof WORKOUT_INTENSITIES[number]['value'];

// Match the exercise library's canonical equipment names.
export const HOME_WORKOUT_EQUIPMENT = ['Bodyweight', 'Dumbbells', 'Kettlebell', 'Resistance band', 'Barbell', 'Bench', 'Adjustable bench', 'Chair', 'Exercise mat'] as const;

export interface WorkoutSetup {
  location: WorkoutLocation;
  targetMinutes: number;
  intensity: WorkoutIntensity;
  availableEquipment: string[];
  cardioPreferences: CardioPreferenceId[];
  healthRestrictions: HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
}

/** Accept only supported setup values from route parameters or saved drafts. */
export function parseWorkoutSetup(location: unknown, minutes: unknown, intensity?: unknown, equipmentCSV?: unknown, cardioCSV?: unknown, restrictionsCSV?: unknown): WorkoutSetup {
  const selectedLocation = WORKOUT_LOCATIONS.find(option => option.value === location)?.value ?? 'home';
  const selectedMinutes = typeof minutes === 'number' ? minutes
    : typeof minutes === 'string' && /^\d+$/.test(minutes.trim()) ? Number(minutes.trim()) : NaN;
  const equipment = typeof equipmentCSV === 'string' ? equipmentCSV.slice(0, 250).split(',').map(value => value.trim())
    : Array.isArray(equipmentCSV) ? equipmentCSV : [];
  const availableEquipment = HOME_WORKOUT_EQUIPMENT.filter(value => equipment.includes(value));
  return {
    location: selectedLocation,
    targetMinutes: SUPPORTED_WORKOUT_DURATIONS.find(duration => duration === selectedMinutes) ?? DEFAULT_WORKOUT_DURATION,
    intensity: WORKOUT_INTENSITIES.find(option => option.value === intensity)?.value ?? 'basic',
    availableEquipment: availableEquipment.length ? availableEquipment : ['Bodyweight'],
    ...parseWorkoutPreferences(cardioCSV, restrictionsCSV),
  };
}
