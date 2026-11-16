export const WORKOUT_LOCATIONS = [
  { value: 'gym', label: 'Gym' },
  { value: 'home', label: 'Home' },
] as const;

export type WorkoutLocation = typeof WORKOUT_LOCATIONS[number]['value'];

export const WORKOUT_DURATIONS = [7, 10, 15, 25, 35, 45] as const;

/** Accept only supported setup values from route parameters or saved drafts. */
export function parseWorkoutSetup(location: unknown, minutes: unknown): { location: WorkoutLocation; targetMinutes: number } {
  const selectedLocation = WORKOUT_LOCATIONS.find(option => option.value === location)?.value ?? 'home';
  const selectedMinutes = typeof minutes === 'number' ? minutes
    : typeof minutes === 'string' && /^\d+$/.test(minutes.trim()) ? Number(minutes.trim()) : NaN;
  return {
    location: selectedLocation,
    targetMinutes: WORKOUT_DURATIONS.find(duration => duration === selectedMinutes) ?? 25,
  };
}
