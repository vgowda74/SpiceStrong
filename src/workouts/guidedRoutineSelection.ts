import { canonicalMoveKitMuscle, getMoveKitExercise, type MoveKitExercise } from './moveKitCatalog';
import type { MovementProfile, MovementTag } from './preferences';

export const GUIDED_ROUTINE_SLOT_SECONDS = 20;
export const GUIDED_ROUTINE_BOUNDARY_REST_SECONDS = 45;
export type GuidedRoutineKind = 'warmup' | 'cooldown';
export type GuidedRoutineSide = 'left' | 'right';
export interface GuidedRoutineSlot { exercise: MoveKitExercise; side?: GuidedRoutineSide }

interface ReviewedMovement {
  slug: string;
  kinds: readonly GuidedRoutineKind[];
  tags: readonly MovementTag[];
  focus: readonly string[];
  /** A separate timed slot for each side, not a timer inferred from the clip. */
  bothSides?: true;
  /** Supporting hardware mentioned in instructions but missing from vendor equipment. */
  additionalEquipment?: readonly string[];
  /** Exclude from strict bodyweight packages when the demo requires unlisted support. */
  requiresUnlistedSupport?: true;
}

const UPPER = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Trapezius'];
const LOWER = ['Quads', 'Hamstrings', 'Glutes', 'Calves', 'Adductors', 'Tibialis'];
const TRUNK = ['Core', 'Lower back', 'Back'];
const BOTH: readonly GuidedRoutineKind[] = ['warmup', 'cooldown'];

/**
 * Literal features reviewed against these exact vendor instructions. This small
 * allowlist is not a claim that every Mobility/Stretch demo is a suitable routine.
 * Gentle mobility may be reused after training; loaded/advanced drills, Turkish
 * get-ups, Jefferson curls and neck work are deliberately outside this list.
 */
const REVIEWED_MOVEMENTS: readonly ReviewedMovement[] = [
  { slug: 'arm-circles-front-back', kinds: ['warmup'], tags: ['overhead'], focus: UPPER },
  { slug: 'abdominals-stretch-variation-two', kinds: ['warmup'], tags: ['overhead'], focus: [...UPPER, ...TRUNK] },
  { slug: 'hip-circles', kinds: BOTH, tags: [], focus: [...LOWER, ...TRUNK] },
  { slug: 'heel-and-toe-walks', kinds: ['warmup'], tags: ['balance'], focus: LOWER },
  { slug: 'walking-knee-hugs', kinds: ['warmup'], tags: ['knee_bend', 'balance'], focus: LOWER },
  { slug: 'romanian-deadlift-hamstring-sweeps', kinds: ['warmup'], tags: ['hip_hinge', 'knee_bend', 'balance', 'overhead'], focus: LOWER },
  { slug: '90-90-hip-switches', kinds: BOTH, tags: ['floor', 'knee_bend', 'wrist_load'], focus: [...LOWER, 'Core'] },
  { slug: 'bodyweight-squat-to-stand', kinds: ['warmup'], tags: ['knee_bend', 'hip_hinge', 'wrist_load'], focus: [...LOWER, ...TRUNK] },
  { slug: 'cat-camel', kinds: BOTH, tags: ['floor', 'knee_bend', 'wrist_load'], focus: [...UPPER, ...TRUNK, 'Glutes'] },
  { slug: 'single-leg-balance', kinds: ['warmup'], tags: ['knee_bend', 'balance'], focus: LOWER, bothSides: true },
  { slug: 'single-leg-balance-reach', kinds: ['warmup'], tags: ['knee_bend', 'balance'], focus: LOWER, bothSides: true },
  { slug: 'leg-swings-front-to-back', kinds: ['warmup'], tags: ['knee_bend', 'balance', 'wrist_load'], focus: LOWER, bothSides: true },
  { slug: 'seated-ankle-circles', kinds: BOTH, tags: ['knee_bend'], focus: LOWER, bothSides: true },
  { slug: 'seated-pelvic-tilt-anterior-posterior', kinds: BOTH, tags: ['knee_bend'], focus: TRUNK },
  { slug: 'seated-shoulder-rolls-scapular-retraction', kinds: BOTH, tags: ['knee_bend'], focus: UPPER },
  { slug: 'seated-thoracic-extension-chest-opener', kinds: BOTH, tags: ['knee_bend', 'overhead'], focus: [...UPPER, ...TRUNK] },
  { slug: 'thoracic-extension-over-foam-roller', kinds: BOTH, tags: ['floor', 'knee_bend'], focus: [...UPPER, ...TRUNK] },
  { slug: 'open-book-rotations', kinds: BOTH, tags: ['floor', 'knee_bend'], focus: [...UPPER, ...TRUNK], bothSides: true },
  { slug: 'band-shoulder-dislocates', kinds: ['warmup'], tags: ['overhead', 'wrist_load'], focus: UPPER },
  { slug: 'broomstick-pass-throughs', kinds: ['warmup'], tags: ['overhead', 'wrist_load'], focus: UPPER },
  { slug: 'abdominals-stretch-variation-one', kinds: ['cooldown'], tags: ['floor', 'wrist_load'], focus: TRUNK },
  { slug: 'abdominals-stretch-variation-three', kinds: ['cooldown'], tags: ['overhead'], focus: [...UPPER, ...TRUNK], bothSides: true },
  { slug: 'adductor-groin-stretch', kinds: ['cooldown'], tags: ['floor', 'hip_hinge'], focus: LOWER },
  { slug: 'frog-rock-backs', kinds: ['cooldown'], tags: ['floor', 'knee_bend', 'wrist_load', 'hip_hinge'], focus: LOWER },
  // The instructions place the rear knee on a small pad; do not assume one is available.
  { slug: 'half-kneeling-hip-flexor-rock', kinds: ['cooldown'], tags: ['floor', 'knee_bend', 'balance'], focus: LOWER, bothSides: true, requiresUnlistedSupport: true },
  { slug: 'standing-wall-shoulder-opening-stretch', kinds: ['cooldown'], tags: ['wrist_load'], focus: UPPER, bothSides: true },
  { slug: 'seated-wrist-extensor-stretch', kinds: ['cooldown'], tags: ['knee_bend', 'wrist_load'], focus: UPPER, bothSides: true },
  { slug: 'seated-wrist-flexor-stretch', kinds: ['cooldown'], tags: ['knee_bend', 'wrist_load'], focus: UPPER, bothSides: true },
];

/** Shared with the regular movement filters; an absent entry remains unreviewed. */
export function getGuidedRoutineMovementProfile(libraryId: string | undefined): MovementProfile | undefined {
  if (!libraryId?.startsWith('movekit:')) return undefined;
  const reviewed = REVIEWED_MOVEMENTS.find(item => `movekit:${item.slug}` === libraryId);
  const exercise = reviewed && getMoveKitExercise(libraryId);
  return reviewed && exercise ? { tags: reviewed.tags,
    requiredEquipment: [...new Set([...exercise.requiredEquipment, ...(reviewed.additionalEquipment ?? [])])], reviewed: true } : undefined;
}

export function selectGuidedRoutine(options: {
  kind: GuidedRoutineKind;
  targetMuscles: readonly string[];
  availableEquipment: readonly string[];
  avoidedTags: ReadonlySet<MovementTag>;
  maxSlots: number;
  /** Package sections can use general mobility after prioritizing their target muscles. */
  includeGeneralBodyweight?: boolean;
  /** Keep every selected clip free of supporting equipment as well as weights. */
  bodyweightOnly?: boolean;
  /** Prescribed segment time for descriptive notes; independent of demo length. */
  slotSeconds?: number;
}): { slots: GuidedRoutineSlot[]; notes: string[] } {
  const limit = Number.isFinite(options.maxSlots) ? Math.min(12, Math.max(0, Math.floor(options.maxSlots))) : 0;
  const slotSeconds = typeof options.slotSeconds === 'number' && Number.isFinite(options.slotSeconds) && options.slotSeconds > 0
    ? options.slotSeconds : GUIDED_ROUTINE_SLOT_SECONDS;
  const targets = new Set(options.targetMuscles.map(canonicalMoveKitMuscle));
  const equipment = new Set(options.availableEquipment);
  const ranked = REVIEWED_MOVEMENTS.flatMap((reviewed, order) => {
    const exercise = getMoveKitExercise(reviewed.slug);
    const requiredEquipment = [...(exercise?.requiredEquipment ?? []), ...(reviewed.additionalEquipment ?? [])];
    const bodyweightOnly = !reviewed.requiresUnlistedSupport && requiredEquipment.every(item => item === 'Bodyweight');
    if (!reviewed.kinds.includes(options.kind) || !exercise || exercise.difficulty !== 'beginner'
      || reviewed.tags.some(tag => options.avoidedTags.has(tag))
      || (options.bodyweightOnly && !bodyweightOnly)
      || !requiredEquipment.every(item => item === 'Bodyweight' || equipment.has(item))) return [];
    const focusMatches = reviewed.focus.filter(muscle => targets.has(muscle)).length;
    if (!focusMatches && !(options.includeGeneralBodyweight && bodyweightOnly)) return [];
    const score = exercise.primaryMuscles.filter(muscle => targets.has(muscle)).length * 4
      + exercise.secondaryMuscles.filter(muscle => targets.has(muscle)).length * 2 + focusMatches;
    return [{ reviewed, exercise, score, order }];
  }).sort((left, right) => right.score - left.score || left.order - right.order);
  const chosen: typeof ranked = [];
  const covered = new Set<string>();
  let usedSlots = 0;
  while (ranked.length && usedSlots < limit) {
    // Prefer as-yet-uncovered target muscles before adding another drill for
    // the same group. Side pairs always remain together within the time budget.
    const coverageScore = (item: typeof ranked[number]) => item.score
      + item.exercise.primaryMuscles.filter(muscle => targets.has(muscle) && !covered.has(muscle)).length * 8
      + item.exercise.secondaryMuscles.filter(muscle => targets.has(muscle) && !covered.has(muscle)).length * 4;
    ranked.sort((left, right) => coverageScore(right) - coverageScore(left) || left.order - right.order);
    const index = ranked.findIndex(item => usedSlots + (item.reviewed.bothSides ? 2 : 1) <= limit);
    if (index < 0) break;
    const [item] = ranked.splice(index, 1);
    chosen.push(item); usedSlots += item.reviewed.bothSides ? 2 : 1;
    [...item.exercise.primaryMuscles, ...item.exercise.secondaryMuscles].forEach(muscle => covered.add(muscle));
  }
  // Avoid repeatedly asking people to get down and up during a continuous
  // sequence: standing, then chair-supported, then floor-supported movements.
  const position = (item: typeof ranked[number]) => item.reviewed.tags.includes('floor') ? 2
    : item.exercise.requiredEquipment.includes('Chair') ? 1 : 0;
  chosen.sort((left, right) => position(left) - position(right) || left.order - right.order);
  const slots: GuidedRoutineSlot[] = chosen.flatMap(({ reviewed, exercise }) => reviewed.bothSides
    ? [{ exercise, side: 'left' as const }, { exercise, side: 'right' as const }] : [{ exercise }]);
  const title = options.kind === 'warmup' ? 'Warm-up' : 'Cool-down';
  const notes: string[] = [];
  if (!slots.length) notes.push(`${title} was not added: no reviewed movements fit the available time, equipment, focus and movement filters.`);
  else if (slots.length < 10) notes.push(`${title} has ${slots.length} segments of ${slotSeconds} seconds, selected for your time, equipment, focus and movement filters.`);
  return { slots, notes };
}
