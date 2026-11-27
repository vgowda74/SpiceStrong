import catalogData from './moveKitCatalogData.json';

/** Canonical metadata subset of the purchased MoveKit download. */
interface MoveKitMetadataRecord {
  slug: string;
  name: string;
  aliases: string[];
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  implementsNeeded: number | null;
  movementPattern: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  instructions: string[];
  commonMistakes: string[];
  shortDescription: string;
  tags: string[];
  /** Demonstration clip length, not an exercise's prescribed set duration. */
  durationSeconds: number;
  videoFile: string;
  posterFile: string;
}

export type MoveKitExerciseId = `movekit:${string}`;
export type MoveKitDifficulty = MoveKitMetadataRecord['difficulty'];
export type MoveKitStage = 'strength' | 'warmup' | 'cardio' | 'cooldown';

export interface MoveKitExercise {
  readonly source: 'movekit';
  readonly id: MoveKitExerciseId;
  readonly slug: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly primaryMuscles: readonly string[];
  readonly secondaryMuscles: readonly string[];
  /** First primary group for consumers that display a single group. */
  readonly muscle: string;
  /** First vendor implement after canonical naming; supporting kit is retained below. */
  readonly equipment: string;
  readonly requiredEquipment: readonly string[];
  readonly vendorEquipment: readonly string[];
  /** Quantity of the primary implement, where specified by MoveKit. */
  readonly implementsNeeded: number | null;
  readonly movementPatterns: readonly string[];
  readonly difficulty: MoveKitDifficulty;
  readonly stage: MoveKitStage;
  readonly timed: boolean;
  readonly manualSelectionOnly: boolean;
  readonly instructions: readonly string[];
  readonly commonMistakes: readonly string[];
  readonly shortDescription: string;
  readonly description: string;
  /** Search keywords from the vendor, not the app's reviewed movement filters. */
  readonly tags: readonly string[];
  readonly videoFile: string;
  readonly posterFile: string;
  /** Playback metadata only. Never use this value to create timed workout sets. */
  readonly previewDurationSeconds: number;
}

const EQUIPMENT_ALIASES: Readonly<Record<string, string>> = {
  Dumbbell: 'Dumbbells',
  Band: 'Resistance band',
  'Cable Machine': 'Cable',
};
const MUSCLE_ALIASES: Readonly<Record<string, string>> = {
  Quadriceps: 'Quads',
  'Lower Back': 'Lower back',
};

/** Preserve unfamiliar equipment rather than pretending it is interchangeable. */
export function canonicalMoveKitEquipment(value: string): string {
  const name = value.trim();
  const alias = Object.keys(EQUIPMENT_ALIASES).find(key => key.toLowerCase() === name.toLowerCase());
  return alias ? EQUIPMENT_ALIASES[alias] : name;
}

export function canonicalMoveKitMuscle(value: string): string {
  const name = value.trim();
  return Object.prototype.hasOwnProperty.call(MUSCLE_ALIASES, name) ? MUSCLE_ALIASES[name] : name;
}

const strings = (values: readonly string[]) => Object.freeze([...values]);
const uniqueStrings = (values: readonly string[]) => strings([...new Set(values)]);

/** Categorization comes from vendor movement patterns, not clip length or a dose prescription. */
function movementStage(record: MoveKitMetadataRecord): MoveKitStage {
  if (record.movementPattern.includes('Cardio')) return 'cardio';
  if (record.movementPattern.includes('Stretch')) return 'cooldown';
  if (record.movementPattern.includes('Mobility')) return 'warmup';
  return 'strength';
}

export const MOVEKIT_EXERCISES: readonly MoveKitExercise[] = Object.freeze(
  (catalogData as MoveKitMetadataRecord[]).map(record => {
    const primaryMuscles = uniqueStrings(record.primaryMuscles.map(canonicalMoveKitMuscle));
    const secondaryMuscles = uniqueStrings(record.secondaryMuscles.map(canonicalMoveKitMuscle));
    const requiredEquipment = uniqueStrings(record.equipment.map(canonicalMoveKitEquipment));
    const stage = movementStage(record);
    // This variant repeats a lateral raise while the trunk holds a plank; the
    // arm repetitions are the target, unlike the static side-plank variants.
    const repeatedPlankMovement = record.slug === 'side-plank-lateral-raise';
    const holdOrCarry = !repeatedPlankMovement && /\b(plank|hold|carry|isometric)\b|\bwall sit\b|\bdead hang\b/i.test(record.name);
    return Object.freeze({
      source: 'movekit' as const,
      id: `movekit:${record.slug}` as MoveKitExerciseId,
      slug: record.slug,
      name: record.name,
      aliases: strings(record.aliases),
      primaryMuscles,
      secondaryMuscles,
      muscle: primaryMuscles[0] ?? '',
      equipment: requiredEquipment[0] ?? '',
      requiredEquipment,
      vendorEquipment: strings(record.equipment),
      implementsNeeded: record.implementsNeeded,
      movementPatterns: strings(record.movementPattern),
      difficulty: record.difficulty,
      stage,
      timed: stage !== 'strength' || holdOrCarry,
      // Difficulty is not an intensity setting; advanced entries remain available
      // for deliberate selection instead of being generated from a harder target.
      manualSelectionOnly: record.difficulty === 'advanced',
      instructions: strings(record.instructions),
      commonMistakes: strings(record.commonMistakes),
      shortDescription: record.shortDescription,
      description: record.shortDescription,
      tags: strings(record.tags),
      videoFile: record.videoFile,
      posterFile: record.posterFile,
      previewDurationSeconds: record.durationSeconds,
    });
  }),
);

/** Every vendor equipment type, including secondary/supporting implements. */
export const MOVEKIT_EQUIPMENT: readonly string[] = Object.freeze(
  [...new Set(MOVEKIT_EXERCISES.flatMap(exercise => [...exercise.requiredEquipment]))].sort(),
);
export const MOVEKIT_MUSCLE_GROUPS: readonly string[] = Object.freeze(
  [...new Set(MOVEKIT_EXERCISES.flatMap(exercise => [...exercise.primaryMuscles]))].sort(),
);

export function getMoveKitStageTemplates(stage: MoveKitStage): readonly MoveKitExercise[] {
  return MOVEKIT_EXERCISES.filter(exercise => exercise.stage === stage);
}

export function exerciseTemplateMatchesMuscle(template: Pick<MoveKitExercise, 'primaryMuscles'>, muscles: readonly string[]): boolean {
  return template.primaryMuscles.some(muscle => muscles.includes(muscle));
}

export const MOVEKIT_EXERCISES_BY_ID: Readonly<Record<string, MoveKitExercise>> = Object.freeze(
  Object.fromEntries(MOVEKIT_EXERCISES.map(exercise => [exercise.id, exercise])),
);
export const MOVEKIT_EXERCISES_BY_SLUG: Readonly<Record<string, MoveKitExercise>> = Object.freeze(
  Object.fromEntries(MOVEKIT_EXERCISES.map(exercise => [exercise.slug, exercise])),
);

/** Search normalization only: punctuation is ignored, exercise variants are not merged. */
export function normalizeMoveKitName(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function createNameIndex(): Readonly<Record<string, readonly MoveKitExercise[]>> {
  const index: Record<string, MoveKitExercise[]> = Object.create(null);
  for (const exercise of MOVEKIT_EXERCISES) {
    const keys = new Set([exercise.name, exercise.slug, ...exercise.aliases].map(normalizeMoveKitName));
    for (const key of keys) {
      if (!key) continue;
      (index[key] ??= []).push(exercise);
    }
  }
  // Aliases can overlap across equipment variants. Keep every candidate, never
  // select the first match and silently attach the wrong demonstration.
  return Object.freeze(Object.fromEntries(Object.entries(index).map(([key, values]) => [key, Object.freeze(values)])));
}

export const MOVEKIT_EXERCISES_BY_NAME = createNameIndex();
const NO_EXERCISES: readonly MoveKitExercise[] = Object.freeze([]);

/** Resolve stable vendor identity, with bare slugs accepted at import boundaries. */
export function getMoveKitExercise(idOrSlug: string | undefined | null): MoveKitExercise | undefined {
  if (!idOrSlug) return undefined;
  const index = idOrSlug.startsWith('movekit:') ? MOVEKIT_EXERCISES_BY_ID : MOVEKIT_EXERCISES_BY_SLUG;
  return Object.prototype.hasOwnProperty.call(index, idOrSlug) ? index[idOrSlug] : undefined;
}

/** Callers must disambiguate equipment and variant when this returns several rows. */
export function findMoveKitExercisesByName(name: string): readonly MoveKitExercise[] {
  const key = normalizeMoveKitName(name);
  return Object.prototype.hasOwnProperty.call(MOVEKIT_EXERCISES_BY_NAME, key) ? MOVEKIT_EXERCISES_BY_NAME[key] : NO_EXERCISES;
}
