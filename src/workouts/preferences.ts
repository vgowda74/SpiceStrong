import { COOLDOWN_EXERCISE_TEMPLATES } from './cooldowns';
import { HOME_EXERCISES } from './homeExercises';
import type { WorkoutPlan } from './types';
import { normalizeWarmupExerciseIds } from './warmups';

export type MovementTag = 'impact' | 'floor' | 'knee_bend' | 'overhead' | 'wrist_load' | 'hip_hinge' | 'balance';

// Literal movement preferences, not diagnoses or medical-clearance rules.
export const HEALTH_RESTRICTION_OPTIONS = [
  { id: 'avoid_impact', label: 'Avoid jumping / impact', avoidTags: ['impact'] },
  { id: 'avoid_floor', label: 'Avoid floor exercises', avoidTags: ['floor'] },
  { id: 'avoid_knee_bend', label: 'Avoid deep knee bends', avoidTags: ['knee_bend'] },
  { id: 'avoid_overhead', label: 'Avoid overhead movements', avoidTags: ['overhead'] },
  { id: 'avoid_wrist_load', label: 'Avoid weight through hands / wrists', avoidTags: ['wrist_load'] },
  { id: 'avoid_hip_hinge', label: 'Avoid hip-hinge movements', avoidTags: ['hip_hinge'] },
  { id: 'avoid_balance', label: 'Avoid single-leg / balance-focused moves', avoidTags: ['balance'] },
] as const;
export type HealthRestrictionId = typeof HEALTH_RESTRICTION_OPTIONS[number]['id'];

export const CARDIO_TRAINING_OPTIONS = [
  { id: 'march_in_place', label: 'March in place', exerciseId: 'cardio-march-in-place', movementTags: ['balance'], description: 'March in place at your chosen pace.' },
  { id: 'step_touch', label: 'Step touch', exerciseId: 'cardio-step-touch', movementTags: ['balance'], description: 'Step from side to side, bringing the other foot to meet it.' },
  { id: 'shadow_boxing', label: 'Shadow boxing', exerciseId: 'cardio-shadow-boxing', movementTags: [], description: 'No-contact punches from a fixed standing stance, without jumps, squats or footwork.' },
  { id: 'jumping_jacks', label: 'Jumping jacks', exerciseId: 'cardio-jumping-jacks', movementTags: ['impact', 'knee_bend', 'overhead'], description: 'A timed block of jumping jacks; adjust the duration and pace.' },
  { id: 'high_knees', label: 'High knees', exerciseId: 'cardio-high-knees', movementTags: ['impact', 'knee_bend', 'balance'], description: 'A timed block of running high knees in place.' },
  { id: 'butt_kicks', label: 'Butt kicks', exerciseId: 'cardio-butt-kicks', movementTags: ['impact', 'knee_bend', 'balance'], description: 'A timed block of jogging heel kicks in place.' },
  { id: 'mountain_climbers', label: 'Mountain climbers', exerciseId: 'cardio-mountain-climbers', movementTags: ['floor', 'wrist_load', 'knee_bend', 'impact'], description: 'A timed floor-based mountain-climber block; choose your pace.' },
] as const;
export type CardioPreferenceId = typeof CARDIO_TRAINING_OPTIONS[number]['id'];

export interface CardioExerciseTemplate {
  id: string;
  name: string;
  muscle: string;
  equipment: string;
  description: string;
  stage: 'cardio';
  movementTags: readonly MovementTag[];
}

export const CARDIO_EXERCISE_TEMPLATES: readonly CardioExerciseTemplate[] = CARDIO_TRAINING_OPTIONS.map(option => ({
  id: option.exerciseId, name: option.label, muscle: 'Full body', equipment: 'Bodyweight',
  description: option.description, stage: 'cardio', movementTags: option.movementTags,
}));

export interface MovementProfile {
  tags: readonly MovementTag[];
  requiredEquipment?: readonly string[];
}

/**
 * Reviewed literal movement features; an absent ID is unreviewed. No clinical
 * suitability is inferred. Sources for catalog identities/prerequisites,
 * reviewed 2026-11-16 (these do not prescribe our timing/volume algorithm):
 * https://www.acefitness.org/resources/pros/expert-articles/5269/how-to-get-started-with-kettlebells/
 * https://www.acefitness.org/getfit/rubrbndwkout.pdf
 * https://www.acefitness.org/resources/pros/expert-articles/3802/ace-total-body-barbell-workout/
 * https://www.acefitness.org/continuing-education/certified/august-2024/8682/the-ace-workout-builder-for-circuit-training/
 * https://www.nhs.uk/live-well/exercise/strength-exercises/
 * https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/
 */
const STRENGTH_MOVEMENT_PROFILES: Partial<Record<string, MovementProfile>> = {
  squat: { tags: ['knee_bend'] },
  'goblet-squat': { tags: ['knee_bend', 'wrist_load'] },
  lunge: { tags: ['knee_bend', 'balance'] },
  'romanian-deadlift': { tags: ['hip_hinge', 'wrist_load'] },
  'glute-bridge': { tags: ['floor'] },
  'calf-raise': { tags: ['balance'] },
  'push-up': { tags: ['floor', 'wrist_load'] },
  'bench-press': { tags: ['wrist_load'], requiredEquipment: ['Bench'] },
  'shoulder-press': { tags: ['overhead', 'wrist_load'] },
  'lateral-raise': { tags: ['wrist_load'] },
  row: { tags: ['hip_hinge', 'wrist_load'] },
  'lat-pulldown': { tags: ['overhead', 'wrist_load'] },
  'biceps-curl': { tags: ['wrist_load'] },
  'triceps-extension': { tags: ['overhead', 'wrist_load'] },
  'wrist-curl': { tags: ['wrist_load'] },
  plank: { tags: ['floor', 'wrist_load'] },
  'dead-bug': { tags: ['floor', 'overhead'] },
  'side-plank': { tags: ['floor', 'wrist_load', 'balance'] },
  'kettlebell-deadlift': { tags: ['hip_hinge', 'wrist_load'] },
  'band-biceps-curl': { tags: ['wrist_load'] },
  'band-chest-press': { tags: ['wrist_load'] },
  'barbell-curl': { tags: ['wrist_load'] },
  'barbell-row': { tags: ['hip_hinge', 'wrist_load'] },
  'chair-sit-to-stand': { tags: ['knee_bend'], requiredEquipment: ['Chair'] },
};

// These describe the specific picker variants in warmups.ts, not every variation
// of each name. They are literal movement filters, not suitability guarantees.
// https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/
// https://hw.qld.gov.au/physical-activity/arm-circles/
const WARMUP_MOVEMENT_PROFILES: Partial<Record<string, MovementProfile>> = {
  'warmup-jumping-jacks': { tags: ['impact', 'knee_bend', 'overhead'] },
  'warmup-burpees': { tags: ['floor', 'wrist_load', 'knee_bend', 'impact', 'overhead'] },
  'warmup-push-ups': { tags: ['floor', 'wrist_load'] },
  'warmup-sit-ups': { tags: ['floor', 'knee_bend'] },
  'warmup-arm-swings': { tags: [] },
  'warmup-arm-circles-forward': { tags: ['overhead'] },
  'warmup-arm-circles-backward': { tags: ['overhead'] },
  'warmup-shoulder-rolls': { tags: [] },
  'warmup-standing-knee-raises': { tags: ['knee_bend', 'balance'] },
  'warmup-march-in-place': { tags: ['balance'] },
  'warmup-torso-rotations': { tags: [] },
  'warmup-butt-kicks': { tags: ['impact', 'knee_bend', 'balance'] },
};

export function getMovementProfile(libraryId: string | undefined): MovementProfile | undefined {
  if (!libraryId) return undefined;
  if (Object.prototype.hasOwnProperty.call(WARMUP_MOVEMENT_PROFILES, libraryId)) return WARMUP_MOVEMENT_PROFILES[libraryId];
  const home = HOME_EXERCISES.find(exercise => exercise.id === libraryId);
  if (home) return { tags: home.tags, requiredEquipment: home.requiredEquipment };
  const cooldown = COOLDOWN_EXERCISE_TEMPLATES.find(template => template.id === libraryId);
  if (cooldown) return { tags: cooldown.movementTags };
  const cardio = CARDIO_EXERCISE_TEMPLATES.find(template => template.id === libraryId);
  return cardio ? { tags: cardio.movementTags }
    : Object.prototype.hasOwnProperty.call(STRENGTH_MOVEMENT_PROFILES, libraryId) ? STRENGTH_MOVEMENT_PROFILES[libraryId] : undefined;
}

export function avoidedMovementTags(restrictions: readonly HealthRestrictionId[]): Set<MovementTag> {
  return new Set(HEALTH_RESTRICTION_OPTIONS.filter(option => restrictions.includes(option.id)).flatMap(option => [...option.avoidTags]));
}

function tokens(value: unknown): { values: string[]; malformed: boolean } {
  if (value === undefined || value === null || value === '') return { values: [], malformed: false };
  const raw = typeof value === 'string' ? value.split(',') : Array.isArray(value) ? value : [];
  return {
    values: raw.slice(0, 50).filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean),
    malformed: (typeof value !== 'string' && !Array.isArray(value)) || raw.length > 50
      || raw.some(item => typeof item !== 'string') || (typeof value === 'string' && value.length > 1000),
  };
}

export function parseWorkoutPreferences(cardio: unknown, restrictions: unknown): {
  cardioPreferences: CardioPreferenceId[];
  healthRestrictions: HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
} {
  const cardioTokens = tokens(cardio);
  const restrictionTokens = tokens(restrictions);
  const cardioPreferences = CARDIO_TRAINING_OPTIONS.filter(option => cardioTokens.values.includes(option.id)).map(option => option.id);
  const healthRestrictions = HEALTH_RESTRICTION_OPTIONS.filter(option => restrictionTokens.values.includes(option.id)).map(option => option.id);
  const hasUnknown = restrictionTokens.malformed
    || restrictionTokens.values.some(value => !HEALTH_RESTRICTION_OPTIONS.some(option => option.id === value));
  return { cardioPreferences, healthRestrictions, ...(hasUnknown ? { hasUnknownHealthRestrictions: true as const } : {}) };
}

/** Warn on edited plans; never delete the user's exercises or assert safety. */
export function getWorkoutPreferenceConflicts(plan: Pick<WorkoutPlan, 'exercises' | 'healthRestrictions' | 'availableEquipment' | 'hasUnknownHealthRestrictions'>): string[] {
  const preferences = parseWorkoutPreferences(undefined, plan.healthRestrictions);
  if (plan.hasUnknownHealthRestrictions || preferences.hasUnknownHealthRestrictions) return ['Some movement restrictions were not recognized. Return to workout setup and review them before continuing.'];
  const avoided = avoidedMovementTags(preferences.healthRestrictions);
  const messages: string[] = [];
  for (const exercise of plan.exercises) {
    let profile: MovementProfile | undefined;
    if (exercise.warmupExerciseIds !== undefined) {
      // A bundle has no single library ID. Check every selected movement, and
      // leave malformed or unreviewed selections unknown rather than dropping them.
      if (exercise.stage === 'warmup') {
        try {
          const selectedProfiles = normalizeWarmupExerciseIds(exercise.warmupExerciseIds).map(getMovementProfile);
          if (selectedProfiles.every((item): item is MovementProfile => item !== undefined)) {
            profile = { tags: [...new Set(selectedProfiles.flatMap(item => [...item.tags]))], requiredEquipment: ['Bodyweight'] };
          }
        } catch { /* Validation blocks saving; active movement filters warn below. */ }
      }
    } else {
      profile = getMovementProfile(exercise.libraryId);
    }
    if (avoided.size && !profile) {
      messages.push(`${exercise.name}: this custom or unreviewed movement has not been checked against your movement filters.`);
    } else if (profile?.tags.some(tag => avoided.has(tag))) {
      messages.push(`${exercise.name}: includes a movement feature you chose to avoid.`);
    }
    const required = [...new Set([exercise.equipment, ...(profile?.requiredEquipment ?? [])])];
    // Bodyweight requires no physical equipment, including for warm-ups.
    const missing = required.filter(item => item !== 'Bodyweight' && !plan.availableEquipment?.includes(item));
    if (plan.availableEquipment && missing.length) messages.push(`${exercise.name}: also needs ${missing.join(', ')}, which is not selected.`);
  }
  return messages;
}
