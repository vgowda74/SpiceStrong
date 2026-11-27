import { getMoveKitStageTemplates, type MoveKitExerciseId } from './moveKitCatalog';
import { LEGACY_WARMUP_EXERCISES } from './legacyWarmups';
/** New choices use MoveKit mobility entries; old IDs remain valid for saved bundles only. */
export const WARMUP_EXERCISES = getMoveKitStageTemplates('warmup');
export type WarmupExerciseId = MoveKitExerciseId | typeof LEGACY_WARMUP_EXERCISES[number]['id'];
const RECOGNIZED_IDS: ReadonlySet<string> = new Set([
  ...WARMUP_EXERCISES.map(exercise => exercise.id), ...LEGACY_WARMUP_EXERCISES.map(exercise => exercise.id),
]);
export function normalizeWarmupExerciseIds(value: unknown): WarmupExerciseId[] {
  if (!Array.isArray(value) || !value.length || value.length > RECOGNIZED_IDS.size
    || value.some(id => typeof id !== 'string' || !RECOGNIZED_IDS.has(id))) {
    throw new Error('Choose recognized warm-up movements.');
  }
  return [...new Set(value)] as WarmupExerciseId[];
}
