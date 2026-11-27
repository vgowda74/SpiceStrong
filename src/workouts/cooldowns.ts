import { getMoveKitStageTemplates, type MoveKitExercise } from './moveKitCatalog';
import type { MovementTag } from './preferences';
export interface CooldownExerciseTemplate extends MoveKitExercise {
  readonly movementTags: readonly MovementTag[];
  readonly movementReviewed: false;
}
/** Visible cooldown choices use vendor Stretch metadata; unknown movement tags stay unreviewed. */
export const COOLDOWN_EXERCISE_TEMPLATES: readonly CooldownExerciseTemplate[] =
  getMoveKitStageTemplates('cooldown').map(exercise => ({ ...exercise, movementTags: [], movementReviewed: false }));
