import { LEGACY_COOLDOWN_EXERCISE_TEMPLATES } from './legacyCooldowns';
import { LEGACY_HOME_EXERCISES } from './homeExercises';
import { getMoveKitExercise, getMoveKitStageTemplates, type MoveKitExercise, type MoveKitExerciseId } from './moveKitCatalog';
import { getGuidedRoutineMovementProfile } from './guidedRoutineSelection';
import type { WorkoutPlan } from './types';
import { normalizeWarmupExerciseIds } from './warmups';
export type MovementTag = 'impact' | 'floor' | 'knee_bend' | 'overhead' | 'wrist_load' | 'hip_hinge' | 'balance';
export interface MovementProfile {
  tags: readonly MovementTag[];
  requiredEquipment?: readonly string[];
  /** false means vendor metadata has not been reviewed against every avoidance filter. */
  reviewed?: boolean;
}
/** Literal features for these exact variants only; not medical suitability decisions. */
const MOVEKIT_REVIEWED_FEATURES: Readonly<Record<string, readonly MovementTag[]>> = {
  'bodyweight-squat': ['knee_bend'],
  'dumbbell-goblet-squat': ['knee_bend', 'wrist_load'],
  'kettlebell-goblet-squat': ['knee_bend', 'wrist_load'],
  'forward-lunge': ['knee_bend', 'balance'],
  'bodyweight-reverse-lunge': ['knee_bend', 'balance'],
  'glute-bridge': ['floor', 'knee_bend'],
  'push-up': ['floor', 'wrist_load'],
  'dumbbell-bench-press': ['wrist_load'],
  'standing-dumbbell-overhead-press': ['overhead', 'wrist_load'],
  'dumbbell-lateral-raise': ['wrist_load'],
  'dumbbell-curl': ['wrist_load'],
  'barbell-curl': ['wrist_load'],
  'band-curl': ['wrist_load'],
  'barbell-bent-over-row': ['hip_hinge', 'wrist_load'],
  'front-plank': ['floor', 'wrist_load'],
  'elbow-side-plank': ['floor', 'wrist_load', 'balance'],
  'dead-bug': ['floor', 'overhead'],
  'lat-pulldown': ['overhead', 'wrist_load'],
  'jumping-jack': ['impact', 'knee_bend', 'overhead'],
  'mountain-climber': ['floor', 'wrist_load', 'knee_bend', 'impact'],
};
/** Unknown reviewed status cannot bypass any active avoidance preference. */
export function movementProfileAllows(profile: MovementProfile | undefined, avoided: ReadonlySet<MovementTag>): boolean {
  return !avoided.size || (!!profile && profile.reviewed !== false && !profile.tags.some(tag => avoided.has(tag)));
}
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

const LEGACY_CARDIO_TRAINING_OPTIONS = [
  { id: 'march_in_place', label: 'March in place', exerciseId: 'cardio-march-in-place', movementTags: ['balance'], description: 'March in place at your chosen pace.' },
  { id: 'step_touch', label: 'Step touch', exerciseId: 'cardio-step-touch', movementTags: ['balance'], description: 'Step from side to side, bringing the other foot to meet it.' },
  { id: 'shadow_boxing', label: 'Shadow boxing', exerciseId: 'cardio-shadow-boxing', movementTags: [], description: 'No-contact punches from a fixed standing stance, without jumps, squats or footwork.' },
  { id: 'jumping_jacks', label: 'Jumping jacks', exerciseId: 'cardio-jumping-jacks', movementTags: ['impact', 'knee_bend', 'overhead'], description: 'A timed block of jumping jacks; adjust the duration and pace.' },
  { id: 'high_knees', label: 'High knees', exerciseId: 'cardio-high-knees', movementTags: ['impact', 'knee_bend', 'balance'], description: 'A timed block of running high knees in place.' },
  { id: 'butt_kicks', label: 'Butt kicks', exerciseId: 'cardio-butt-kicks', movementTags: ['impact', 'knee_bend', 'balance'], description: 'A timed block of jogging heel kicks in place.' },
  { id: 'mountain_climbers', label: 'Mountain climbers', exerciseId: 'cardio-mountain-climbers', movementTags: ['floor', 'wrist_load', 'knee_bend', 'impact'], description: 'A timed floor-based mountain-climber block; choose your pace.' },
] as const;

export type CardioPreferenceId = MoveKitExerciseId | typeof LEGACY_CARDIO_TRAINING_OPTIONS[number]['id'];
export interface CardioExerciseTemplate extends MoveKitExercise {
  readonly movementTags: readonly MovementTag[];
  readonly movementReviewed: boolean;
}
/** Visible choices are exclusively vendor Cardio entries; legacy IDs are accepted only on read. */
export const CARDIO_EXERCISE_TEMPLATES: readonly CardioExerciseTemplate[] = getMoveKitStageTemplates('cardio').map(exercise => ({
  ...exercise, movementTags: MOVEKIT_REVIEWED_FEATURES[exercise.slug] ?? [],
  movementReviewed: Object.prototype.hasOwnProperty.call(MOVEKIT_REVIEWED_FEATURES, exercise.slug),
}));
export const CARDIO_TRAINING_OPTIONS = CARDIO_EXERCISE_TEMPLATES.map(exercise => ({
  id: exercise.id, label: exercise.name, exerciseId: exercise.id, description: exercise.description,
  movementTags: exercise.movementTags, movementReviewed: exercise.movementReviewed,
}));
export function isRecognizedCardioPreference(value: string): value is CardioPreferenceId {
  return CARDIO_TRAINING_OPTIONS.some(option => option.id === value) || LEGACY_CARDIO_TRAINING_OPTIONS.some(option => option.id === value);
}
const LEGACY_CARDIO_MEDIA: Readonly<Record<string, string>> = {
  shadow_boxing: 'shadow-boxing', jumping_jacks: 'jumping-jack', mountain_climbers: 'mountain-climber',
};
export function resolveCardioPreferenceExercise(value: CardioPreferenceId): CardioExerciseTemplate | undefined {
  const slug = Object.prototype.hasOwnProperty.call(LEGACY_CARDIO_MEDIA, value) ? LEGACY_CARDIO_MEDIA[value] : undefined;
  return CARDIO_EXERCISE_TEMPLATES.find(exercise => exercise.id === value || exercise.slug === slug);
}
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
  if (libraryId.startsWith('movekit:')) {
    const exercise = getMoveKitExercise(libraryId);
    if (!exercise) return undefined;
    const routineProfile = getGuidedRoutineMovementProfile(libraryId);
    if (routineProfile) return routineProfile;
    const reviewed = Object.prototype.hasOwnProperty.call(MOVEKIT_REVIEWED_FEATURES, exercise.slug);
    return { tags: reviewed ? MOVEKIT_REVIEWED_FEATURES[exercise.slug] : [], requiredEquipment: exercise.requiredEquipment, reviewed };
  }
  // Compatibility-only descriptions keep existing saved plans readable.
  if (Object.prototype.hasOwnProperty.call(WARMUP_MOVEMENT_PROFILES, libraryId)) return WARMUP_MOVEMENT_PROFILES[libraryId];
  const legacyHome = LEGACY_HOME_EXERCISES.find(exercise => exercise.id === libraryId);
  if (legacyHome) return { tags: legacyHome.tags, requiredEquipment: legacyHome.requiredEquipment };
  const cooldown = LEGACY_COOLDOWN_EXERCISE_TEMPLATES.find(template => template.id === libraryId);
  if (cooldown) return { tags: cooldown.movementTags };
  const cardio = LEGACY_CARDIO_TRAINING_OPTIONS.find(template => template.exerciseId === libraryId);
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
    values: raw.slice(0, 600).filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean),
    malformed: (typeof value !== 'string' && !Array.isArray(value)) || raw.length > 600
      || raw.some(item => typeof item !== 'string') || (typeof value === 'string' && value.length > 50000),
  };
}

export function parseWorkoutPreferences(cardio: unknown, restrictions: unknown): {
  cardioPreferences: CardioPreferenceId[];
  healthRestrictions: HealthRestrictionId[];
  hasUnknownHealthRestrictions?: true;
} {
  const cardioTokens = tokens(cardio);
  const restrictionTokens = tokens(restrictions);
  const cardioPreferences = [...new Set(cardioTokens.values.filter(isRecognizedCardioPreference))];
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
            profile = { tags: [...new Set(selectedProfiles.flatMap(item => [...item.tags]))], requiredEquipment: [...new Set(selectedProfiles.flatMap(item => [...(item.requiredEquipment ?? [])]))], reviewed: selectedProfiles.every(item => item.reviewed !== false) };
          }
        } catch { /* Validation blocks saving; active movement filters warn below. */ }
      }
    } else {
      profile = getMovementProfile(exercise.libraryId);
    }
    if (avoided.size && (!profile || profile.reviewed === false)) {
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
