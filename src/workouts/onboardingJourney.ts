import { createRoutinePlan } from '@/services/workoutProgramService';
import { createRecommendedWorkout } from './recommendations';
import { WORKOUT_PROGRAMS, filterWorkoutPrograms } from './programs';
import { MUSCLE_FOCUS_OPTIONS } from './muscleFocus';
import { CARDIO_TRAINING_OPTIONS, avoidedMovementTags, getMovementProfile, movementProfileAllows, type HealthRestrictionId } from './preferences';
import { validatePlan } from './domain';
import type { WorkoutPlan } from './types';

export interface OnboardingWorkoutChoices {
  location: 'gym' | 'home' | 'bodyweight';
  equipment: string[];
  days: number;
  minutes: number;
  cardio: boolean;
  restrictions: HealthRestrictionId[];
  areas: string[];
  note: string;
}
export interface OnboardingRecommendation {
  id: string;
  name: string;
  kind: 'package' | 'custom';
  plans: WorkoutPlan[];
}
export const ONBOARDING_TRAINING_DAYS: Readonly<Record<number, readonly number[]>> = {
  1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6],
};

/** Read-only materialization: original package exercises, sets and repetitions stay intact. */
export function onboardingRecommendations(choices: OnboardingWorkoutChoices): OnboardingRecommendation[] {
  const weekdays = ONBOARDING_TRAINING_DAYS[choices.days];
  if (!weekdays || !choices.equipment.length) return [];
  const location = choices.location === 'gym' ? 'gym' : 'home';
  const cardioPreference = CARDIO_TRAINING_OPTIONS.find(item => {
    const profile = getMovementProfile(item.exerciseId);
    return movementProfileAllows(profile, avoidedMovementTags(choices.restrictions))
      && (profile?.requiredEquipment ?? []).every(value => value === 'Bodyweight' || choices.equipment.includes(value));
  });
  if (choices.cardio && !cardioPreference) return [];
  const custom = () => createRecommendedWorkout({ location, targetMinutes: choices.minutes,
    intensity: 'basic', availableEquipment: choices.equipment, area: 'full',
    targetMuscles: MUSCLE_FOCUS_OPTIONS.map(item => item.id),
    cardioPreferences: choices.cardio && cardioPreference ? [cardioPreference.id] : [], healthRestrictions: choices.restrictions }).plan;
  const programs = filterWorkoutPrograms(WORKOUT_PROGRAMS, { location, equipment: choices.equipment })
    .filter(program => program.level === 'beginner' && !program.schedule
      && program.routines.length <= choices.days && choices.days % program.routines.length === 0)
    .sort((a, b) => Number(b.name.toLowerCase().includes(choices.days >= 4 ? 'upper' : 'full body'))
      - Number(a.name.toLowerCase().includes(choices.days >= 4 ? 'upper' : 'full body')));
  const matches: OnboardingRecommendation[] = [];
  for (const program of programs) {
    try {
      const plans = weekdays.map((weekday, index) => {
        const routine = program.routines[index % program.routines.length];
        const plan = createRoutinePlan(program, routine.id, weekday, { healthRestrictions: choices.restrictions });
        const cardio = choices.cardio ? custom().exercises.filter(item => item.stage === 'cardio') : [];
        if (choices.cardio && !cardio.length) throw new Error('No matching cardio movement.');
        const coolDownStart = plan.exercises.findIndex(item => item.stage === 'cooldown');
        const exercises = [...plan.exercises];
        exercises.splice(coolDownStart < 0 ? exercises.length : coolDownStart, 0, ...cardio);
        return validatePlan({ ...plan, id: `onboarding:${program.id}:${index}`, name: routine.name,
          targetMinutes: choices.minutes, exercises, cardioPreferences: choices.cardio && cardioPreference ? [cardioPreference.id] : [] }, { requireWeights: false });
      });
      matches.push({ id: program.id, name: program.name, kind: 'package', plans });
    } catch { /* A package cannot bypass explicit movement filters or missing guided segments. */ }
  }
  if (matches.length) return matches.slice(0, 4);
  try {
    const plans = weekdays.map((weekday, index) => {
      const plan = custom();
      if (!plan.exercises.some(item => item.stage === 'strength')) throw new Error('No matching strength exercises.');
      if (choices.cardio && !plan.exercises.some(item => item.stage === 'cardio')) throw new Error('No matching cardio exercises.');
      return validatePlan({ ...plan, id: `onboarding:custom:${index}`, name: `Full body · Day ${index + 1}`, weekdays: [weekday] }, { requireWeights: false });
    });
    return [{ id: 'custom', name: 'Custom full-body week', kind: 'custom', plans }];
  } catch { return []; }
}
