import { MOVEKIT_EXERCISES, getMoveKitStageTemplates } from './moveKitCatalog';
import { LEGACY_EXERCISE_INSTRUCTIONS, LEGACY_TIMED_EXERCISE_IDS } from './legacyExercises';

/** All new strength choices come from the purchased MoveKit catalog. */
export const EXERCISE_TEMPLATES = getMoveKitStageTemplates('strength');
export { getMoveKitStageTemplates, exerciseTemplateMatchesMuscle } from './moveKitCatalog';
export interface WorkoutDemo { id: string; exerciseId: string; title: string; url: string }
/** Media is resolved by stable identity, never stored as a bundled asset URL. */
export const WORKOUT_DEMOS: readonly WorkoutDemo[] = [];
/** Legacy instructions are lookup-only for existing saved identities. */
export const EXERCISE_INSTRUCTIONS: Readonly<Record<string, string>> = {
  ...LEGACY_EXERCISE_INSTRUCTIONS,
  ...Object.fromEntries(MOVEKIT_EXERCISES.map(exercise => [exercise.id, exercise.instructions.join('\n')])),
};
/** Set type is unrelated to demonstration clip length. */
export const TIMED_EXERCISE_IDS: ReadonlySet<string> = new Set([
  ...LEGACY_TIMED_EXERCISE_IDS,
  ...MOVEKIT_EXERCISES.filter(exercise => exercise.timed).map(exercise => exercise.id),
]);
