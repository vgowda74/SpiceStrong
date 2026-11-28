import { canonicalMoveKitEquipment, getMoveKitExercise, type MoveKitExercise, type MoveKitExerciseId } from './moveKitCatalog';
import { ADVANCED_DUMBBELL_PROGRAMS } from './advancedDumbbellPrograms';
import { ADVANCED_GYM_PROGRAMS } from './advancedGymPrograms';
import { ADVANCED_PHUL_PROGRAM } from './advancedPhulProgram';
import { ADVANCED_EQUIPMENT_FREE_PROGRAM } from './advancedEquipmentFreeProgram';
import { ADVANCED_UPPER_LOWER_GYM_PROGRAM } from './advancedUpperLowerGymProgram';

export type WorkoutProgramLevel = 'beginner' | 'intermediate' | 'advanced';
export type WorkoutProgramLocation = 'home' | 'gym';

export type WorkoutProgramExercise = {
  /** Friendly program label remains separate from the exact demonstration name. */
  readonly sourceName: string;
  readonly libraryId: MoveKitExerciseId;
  readonly sets: number;
  readonly variantNote?: string;
} & ({ readonly reps: { readonly min: number; readonly max: number } | null; readonly seconds?: never }
  | { readonly reps?: never; readonly seconds: number | null });

export interface WorkoutProgramRoutine {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** The source supplies one warm-up entry, without a movement or duration. */
  readonly warmup: { readonly sets: 1; readonly durationSeconds: null };
  readonly exercises: readonly WorkoutProgramExercise[];
}

export interface WorkoutProgram {
  readonly schedule?: { readonly kind: 'alternating'; readonly trainingDays: 3 };
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly level: WorkoutProgramLevel;
  readonly location: WorkoutProgramLocation;
  readonly goal: string;
  readonly requiredEquipment: readonly string[];
  readonly equipmentNotes: readonly string[];
  readonly notes: readonly string[];
  readonly routines: readonly WorkoutProgramRoutine[];
}

/** Data-only program modules; the catalog validates demos and derives equipment. */
export type WorkoutProgramDefinition = Omit<WorkoutProgram, 'requiredEquipment'> & {
  readonly additionalEquipment?: readonly string[];
};

const ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'push', name: 'Push', description: 'Chest, shoulders and triceps.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      // Flat bench, barbell unrack and two-arm press are explicit in the instructions.
      { sourceName: 'Barbell bench press', libraryId: 'movekit:barbell-bench-press', sets: 5, reps: { min: 4, max: 15 } },
      // Back-supported seated bench variant; not the standing dumbbell press.
      { sourceName: 'Seated dumbbell shoulder press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 3, reps: { min: 12, max: 15 } },
      // Seated chest-height handles sweep together with a fixed slight elbow bend.
      { sourceName: 'Machine pec fly', libraryId: 'movekit:machine-pec-fly', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 3, reps: { min: 15, max: 20 } },
      // Instructions explicitly require the high pulley and rope attachment.
      { sourceName: 'Rope triceps pushdown', libraryId: 'movekit:cable-rope-pushdown', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'pull', name: 'Pull', description: 'Back, rear shoulders, traps and biceps.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      // Seated high-cable bar pulldown with a thigh pad, not a plate-loaded lever.
      { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 3, reps: { min: 10, max: 12 } },
      {
        sourceName: 'Seated cable V-grip row', libraryId: 'movekit:machine-seated-cable-row', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Use a V-grip handle at a seated cable row station with a foot platform.',
      },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell hammer curl', libraryId: 'movekit:dumbbell-hammer-curl', sets: 3, reps: { min: 12, max: 15 } },
      // Standing rope face pull, with the pulley just above eye level.
      { sourceName: 'Cable face pull', libraryId: 'movekit:machine-face-pulls', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'legs', name: 'Legs', description: 'Quads, hamstrings, glutes and calves.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 5, reps: { min: 5, max: 12 } },
      // Prone bilateral machine curl; never the seated or single-leg variants.
      { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
      // Shoulder-loaded standing platform machine, not the dumbbell seated calf raise.
      { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
];

const INTERMEDIATE_FULL_BODY_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'full-body-1', name: 'Full Body 1', description: 'Squats, incline presses and upper-body pulls.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Barbell squat', libraryId: 'movekit:barbell-squat', sets: 6, reps: { min: 5, max: 15 } },
      { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 4, reps: { min: 12, max: 15 } },
      { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Rope triceps pushdown', libraryId: 'movekit:cable-rope-pushdown', sets: 3, reps: { min: 12, max: 15 } },
    ],
  },
  {
    id: 'full-body-2', name: 'Full Body 2', description: 'Rows, machine presses and core.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Overhand barbell bent-over row', libraryId: 'movekit:barbell-bent-over-row-overhand', sets: 6, reps: { min: 5, max: 15 } },
      { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Machine chest press', libraryId: 'movekit:machine-chest-press', sets: 4, reps: { min: 10, max: 12 } },
      {
        sourceName: 'Barbell biceps curl', libraryId: 'movekit:barbell-curl', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Straight-bar demonstration, adapted from the reference EZ-bar curl.',
      },
      { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Plank', libraryId: 'movekit:front-plank', sets: 3, seconds: null },
    ],
  },
  {
    id: 'full-body-3', name: 'Full Body 3', description: 'Shoulders, hips and full-body accessories.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Seated dumbbell shoulder press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 5, reps: { min: 10, max: 12 } },
      { sourceName: 'Machine hip thrust', libraryId: 'movekit:machine-hip-thrust', sets: 5, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Chest-height cable fly', libraryId: 'movekit:cable-pec-fly', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Cable face pull', libraryId: 'movekit:machine-face-pulls', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
];

const INTERMEDIATE_PUSH_PULL_LEGS_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'push', name: 'Push', description: 'Chest, shoulders and triceps.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Barbell bench press', libraryId: 'movekit:barbell-bench-press', sets: 6, reps: { min: 5, max: 15 } },
      { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Seated machine shoulder press', libraryId: 'movekit:selectorized-overhead-press-machine', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Chest-height cable fly', libraryId: 'movekit:cable-pec-fly', sets: 4, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Rope triceps pushdown', libraryId: 'movekit:cable-rope-pushdown', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'pull', name: 'Pull', description: 'Back, rear shoulders, traps and biceps.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Overhand barbell bent-over row', libraryId: 'movekit:barbell-bent-over-row-overhand', sets: 6, reps: { min: 5, max: 15 } },
      { sourceName: 'Bodyweight inverted row', libraryId: 'movekit:inverted-row', sets: 4, reps: null },
      { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Barbell biceps curl', libraryId: 'movekit:barbell-curl', sets: 4, reps: { min: 12, max: 15 } },
      { sourceName: 'Cable face pull', libraryId: 'movekit:machine-face-pulls', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'legs', name: 'Legs', description: 'Quads, hamstrings, glutes and calves.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Barbell squat', libraryId: 'movekit:barbell-squat', sets: 6, reps: { min: 5, max: 15 } },
      { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 4, reps: { min: 10, max: 12 } },
      {
        sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 4, reps: null,
        variantNote: 'Romanian deadlift alternative to the reference Glute Ham Raise.',
      },
      { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 4, reps: { min: 12, max: 15 } },
      { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 4, reps: { min: 12, max: 15 } },
    ],
  },
];

const BEGINNER_FULL_BODY_HOME_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'full-body-1', name: 'Full Body 1', description: 'Squats, floor presses and core.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Bodyweight squat', libraryId: 'movekit:bodyweight-squat', sets: 3, reps: null },
      { sourceName: 'Knee push-up', libraryId: 'movekit:bodyweight-knee-push-ups', sets: 3, reps: null },
      { sourceName: 'Superman back raise', libraryId: 'movekit:supermans', sets: 3, reps: null },
      { sourceName: 'Glute bridge', libraryId: 'movekit:glute-bridge', sets: 3, reps: null },
      { sourceName: 'Mountain climber', libraryId: 'movekit:mountain-climber', sets: 3, seconds: null },
    ],
  },
  {
    id: 'full-body-2', name: 'Full Body 2', description: 'Lunges, core control and conditioning.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Forward lunge', libraryId: 'movekit:forward-lunge', sets: 3, reps: null,
        variantNote: 'Alternate legs and complete both sides within each set.' },
      { sourceName: 'Bird dog', libraryId: 'movekit:bird-dog', sets: 3, reps: null,
        variantNote: 'Complete the displayed repetitions on each side before logging the set.' },
      { sourceName: 'Plank', libraryId: 'movekit:front-plank', sets: 3, seconds: null },
      { sourceName: 'Jumping jack', libraryId: 'movekit:jumping-jack', sets: 3, seconds: null },
    ],
  },
  {
    id: 'full-body-3', name: 'Full Body 3', description: 'Floor-based back work, squats and hips.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Superman back raise', libraryId: 'movekit:supermans', sets: 3, reps: null,
        variantNote: 'Floor-based back exercise in place of the bar-supported inverted row.' },
      { sourceName: 'Bodyweight squat', libraryId: 'movekit:bodyweight-squat', sets: 3, reps: null },
      { sourceName: 'Knee push-up', libraryId: 'movekit:bodyweight-knee-push-ups', sets: 3, reps: null,
        variantNote: 'Floor-based alternative to the box-supported incline push-up.' },
      { sourceName: 'Fire hydrant', libraryId: 'movekit:fire-hydrants', sets: 3, reps: null,
        variantNote: 'Complete the displayed repetitions on each side before logging the set.' },
      { sourceName: 'Shadow boxing', libraryId: 'movekit:shadow-boxing', sets: 3, seconds: null,
        variantNote: 'Equipment-free conditioning alternative to the unavailable High Knees demonstration.' },
    ],
  },
];

const BEGINNER_FULL_BODY_DUMBBELLS_HOME_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'full-body-1', name: 'Full Body 1', description: 'Goblet squats, floor presses, rows and hinges.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Dumbbell goblet squat', libraryId: 'movekit:dumbbell-goblet-squat', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell floor press', libraryId: 'movekit:floor-press', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell neutral-grip bent-over row', libraryId: 'movekit:dumbbell-neutral-grip-bent-over-row', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Two-arm, bench-free alternative to the reference row.' },
      { sourceName: 'Dumbbell Romanian deadlift', libraryId: 'movekit:dumbbell-deadlift', sets: 3, reps: { min: 12, max: 15 } },
    ],
  },
  {
    id: 'full-body-2', name: 'Full Body 2', description: 'Rows, lunges, floor work and calves.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Two-arm dumbbell bent-over row', libraryId: 'movekit:dumbbell-row-bilateral', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell goblet forward lunge', libraryId: 'movekit:dumbbell-goblet-forward-lunge', sets: 3, reps: { min: 24, max: 30 },
        variantNote: 'Beginner single-dumbbell alternative. Complete 24–30 total repetitions across both legs (12–15 per side) before logging one set.' },
      { sourceName: 'Knee push-up', libraryId: 'movekit:bodyweight-knee-push-ups', sets: 3, reps: null },
      { sourceName: 'Plank', libraryId: 'movekit:front-plank', sets: 3, seconds: null },
      { sourceName: 'Single-leg standing calf raise', libraryId: 'movekit:single-leg-standing-calf-raise', sets: 3, reps: { min: 15, max: 20 },
        variantNote: 'Use a flat floor and complete 15–20 repetitions per side before logging one set.' },
    ],
  },
  {
    id: 'full-body-3', name: 'Full Body 3', description: 'Standing presses, squats, shrugs and bridges.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Standing dumbbell overhead press', libraryId: 'movekit:standing-dumbbell-overhead-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Bodyweight squat', libraryId: 'movekit:bodyweight-squat', sets: 3, reps: null },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Glute bridge', libraryId: 'movekit:glute-bridge', sets: 3, reps: null },
    ],
  },
];

const BEGINNER_UPPER_LOWER_DUMBBELLS_HOME_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'upper-body', name: 'Upper Body', description: 'Floor presses, standing rows, shoulders and rear delts.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Dumbbell floor press', libraryId: 'movekit:floor-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Two-arm dumbbell bent-over row', libraryId: 'movekit:dumbbell-row-bilateral', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Standing dumbbell overhead press', libraryId: 'movekit:standing-dumbbell-overhead-press', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell neutral-grip bent-over row', libraryId: 'movekit:dumbbell-neutral-grip-bent-over-row', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Two-arm, bench-free alternative to the reference row.' },
      { sourceName: 'Knee push-up', libraryId: 'movekit:bodyweight-knee-push-ups', sets: 3, reps: null },
      { sourceName: 'Standing bent-over dumbbell reverse fly', libraryId: 'movekit:dumbbell-rear-delt-fly', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'lower-body', name: 'Lower Body', description: 'Goblet squats, hinges, lunges, core and calves.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Dumbbell goblet squat', libraryId: 'movekit:dumbbell-goblet-squat', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell Romanian deadlift', libraryId: 'movekit:dumbbell-deadlift', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell goblet forward lunge', libraryId: 'movekit:dumbbell-goblet-forward-lunge', sets: 3, reps: { min: 24, max: 30 },
        variantNote: 'Beginner single-dumbbell alternative. Complete 24–30 total repetitions across both legs (12–15 per side) before logging one set.' },
      { sourceName: 'Plank', libraryId: 'movekit:front-plank', sets: 3, seconds: null },
      { sourceName: 'Single-leg standing calf raise', libraryId: 'movekit:single-leg-standing-calf-raise', sets: 3, reps: { min: 15, max: 20 },
        variantNote: 'Use a flat floor and complete 15–20 repetitions per side before logging one set.' },
    ],
  },
];

const BEGINNER_PUSH_PULL_LEGS_DUMBBELLS_HOME_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'push', name: 'Push', description: 'Floor presses, standing shoulder presses and lateral raises.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Dumbbell floor press', libraryId: 'movekit:floor-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Standing dumbbell overhead press', libraryId: 'movekit:standing-dumbbell-overhead-press', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Standing, bench-free alternative to the reference seated shoulder press.' },
      { sourceName: 'Knee push-up', libraryId: 'movekit:bodyweight-knee-push-ups', sets: 3, reps: null },
      { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'pull', name: 'Pull', description: 'Standing rows, shrugs and rear-delt flies.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Two-arm dumbbell bent-over row', libraryId: 'movekit:dumbbell-row-bilateral', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell neutral-grip bent-over row', libraryId: 'movekit:dumbbell-neutral-grip-bent-over-row', sets: 3, reps: { min: 10, max: 12 },
        variantNote: 'Two-arm, bench-free alternative to the reference row.' },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Standing bent-over dumbbell reverse fly', libraryId: 'movekit:dumbbell-rear-delt-fly', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'legs', name: 'Legs', description: 'Floor-based split squats, hinges, goblet squats and calves.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Dumbbell goblet split squat', libraryId: 'movekit:dumbbell-goblet-split-squat', sets: 3, reps: null,
        variantNote: 'Bench-free alternative to the reference Bulgarian split squat. Complete the displayed repetitions on each side before logging one set.' },
      { sourceName: 'Dumbbell Romanian deadlift', libraryId: 'movekit:dumbbell-deadlift', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell goblet squat', libraryId: 'movekit:dumbbell-goblet-squat', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Single-leg standing calf raise', libraryId: 'movekit:single-leg-standing-calf-raise', sets: 3, reps: { min: 15, max: 20 },
        variantNote: 'Use a flat floor and complete 15–20 repetitions per side before logging one set.' },
    ],
  },
];

const BEGINNER_FULL_BODY_GYM_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'full-body-1', name: 'Full Body 1', description: 'Machine presses, pulldowns and prone leg curls.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Machine chest press', libraryId: 'movekit:machine-chest-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 12, max: 15 } },
    ],
  },
  {
    id: 'full-body-2', name: 'Full Body 2', description: 'Seated rows, leg extensions, chest and core.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Seated cable V-grip row', libraryId: 'movekit:machine-seated-cable-row', sets: 3, reps: { min: 10, max: 12 },
        variantNote: 'Use a V-grip handle at a seated cable row station with a foot platform.' },
      { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Plank', libraryId: 'movekit:front-plank', sets: 3, seconds: null },
      { sourceName: 'Machine pec fly', libraryId: 'movekit:machine-pec-fly', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'full-body-3', name: 'Full Body 3', description: 'Seated shoulder presses, split squats, glutes and core.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Seated dumbbell shoulder press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Bodyweight Bulgarian split squat', libraryId: 'movekit:bulgarian-split-squat', sets: 3, reps: null,
        variantNote: 'Beginner bodyweight alternative to the reference dumbbell Bulgarian split squat. Complete the displayed repetitions on each side before logging one set. Source effort: RPE 7 (about three reps in reserve).' },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Kneeling machine glute kickback', libraryId: 'movekit:glute-kickback-machine', sets: 3, reps: { min: 15, max: 20 },
        variantNote: 'Complete 15–20 repetitions on each leg before logging one set.' },
      { sourceName: 'Plank', libraryId: 'movekit:front-plank', sets: 3, seconds: null },
    ],
  },
];

const BEGINNER_UPPER_LOWER_GYM_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'lower-body', name: 'Lower Body', description: 'Leg machines, kneeling glute kickbacks, calves and core.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Kneeling machine glute kickback', libraryId: 'movekit:glute-kickback-machine', sets: 3, reps: { min: 15, max: 20 },
        variantNote: 'Complete 15–20 repetitions on each leg before logging one set.' },
      { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Plank', libraryId: 'movekit:front-plank', sets: 3, seconds: null },
    ],
  },
  {
    id: 'upper-body', name: 'Upper Body', description: 'Bench presses, seated shoulder presses, cable pulls and chest flies.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      // Exact source variant, also used in beginner PPL; catalog difficulty is intermediate.
      { sourceName: 'Barbell bench press', libraryId: 'movekit:barbell-bench-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Seated dumbbell shoulder press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Seated cable V-grip row', libraryId: 'movekit:machine-seated-cable-row', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Use a V-grip handle at a seated cable row station with a foot platform.' },
      { sourceName: 'Machine pec fly', libraryId: 'movekit:machine-pec-fly', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Standing cable rope face pull', libraryId: 'movekit:machine-face-pulls', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
];

const INTERMEDIATE_FULL_BODY_DUMBBELLS_HOME_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'full-body-1', name: 'Full Body 1', description: 'Split squats, hinges, floor presses, rows and triceps.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Dumbbell goblet split squat', libraryId: 'movekit:dumbbell-goblet-split-squat', sets: 5, reps: { min: 12, max: 15 },
        variantNote: 'Floor-based alternative to the reference Bulgarian split squat. Complete 12–15 repetitions per side before logging one set.' },
      { sourceName: 'Dumbbell Romanian deadlift', libraryId: 'movekit:dumbbell-deadlift', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell floor press', libraryId: 'movekit:floor-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell neutral-grip bent-over row', libraryId: 'movekit:dumbbell-neutral-grip-bent-over-row', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Two-arm, bench-free alternative to the reference row.' },
      { sourceName: 'Dumbbell triceps kickback', libraryId: 'movekit:dumbbell-tricep-kickback', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Standing, bench-free triceps alternative to the reference overhead extension.' },
    ],
  },
  {
    id: 'full-body-2', name: 'Full Body 2', description: 'Bent-over rows, alternating lunges, push-ups, calves and core.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Two-arm dumbbell bent-over row', libraryId: 'movekit:dumbbell-row-bilateral', sets: 5, reps: { min: 10, max: 12 } },
      { sourceName: 'Alternating dumbbell forward lunge', libraryId: 'movekit:dumbbell-alternating-forward-lunge', sets: 4, reps: { min: 10, max: 12 },
        variantNote: 'Alternate legs and complete 10–12 repetitions per leg (20–24 total) before logging one set.' },
      { sourceName: 'Push-up', libraryId: 'movekit:push-up', sets: 3, reps: null,
        variantNote: 'Floor-based, bench-free alternative to the reference decline push-up.' },
      { sourceName: 'Single-leg standing calf raise', libraryId: 'movekit:single-leg-standing-calf-raise', sets: 3, reps: { min: 15, max: 20 },
        variantNote: 'Use a flat floor and complete 15–20 repetitions per side before logging one set.' },
      { sourceName: 'Dumbbell curl', libraryId: 'movekit:dumbbell-curl', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Plank', libraryId: 'movekit:front-plank', sets: 3, seconds: null },
    ],
  },
  {
    id: 'full-body-3', name: 'Full Body 3', description: 'Standing presses, reverse lunges, shrugs, bridges and rear delts.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Standing dumbbell overhead press', libraryId: 'movekit:standing-dumbbell-overhead-press', sets: 5, reps: { min: 10, max: 12 },
        variantNote: 'Standing, bench-free alternative to the reference seated shoulder press.' },
      { sourceName: 'Dumbbell reverse lunge', libraryId: 'movekit:dumbbell-reverse-lunge', sets: 4, reps: { min: 10, max: 12 },
        variantNote: 'Complete 10–12 repetitions per leg before logging one set.' },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Single-leg glute bridge', libraryId: 'movekit:single-leg-glute-bridge', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Floor-based bodyweight alternative to the reference dumbbell single-leg hip thrust. Complete 12–15 repetitions per side before logging one set.' },
      { sourceName: 'Standing bent-over dumbbell reverse fly', libraryId: 'movekit:dumbbell-rear-delt-fly', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Push-up', libraryId: 'movekit:push-up', sets: 3, reps: null },
    ],
  },
];

const INTERMEDIATE_PUSH_PULL_LEGS_HOME_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'push', name: 'Push', description: 'Floor push-ups, pike presses and close-grip push-ups.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Push-up', libraryId: 'movekit:push-up', sets: 5, reps: null,
        variantNote: 'Floor-based alternative to the reference decline push-up.' },
      { sourceName: 'Pike push-up', libraryId: 'movekit:pike-push-up', sets: 5, reps: null },
      { sourceName: 'Close-grip push-up', libraryId: 'movekit:diamond-push-ups', sets: 5, reps: null },
    ],
  },
  {
    id: 'pull', name: 'Pull', description: 'Floor-based scapular and back work, with reduced pulling coverage.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Prone Y-T raises', libraryId: 'movekit:prone-y-t-raises', sets: 5, reps: null,
        variantNote: 'Floor-based scapular/back alternative to the first inverted-row slot. This movement is not a loaded row. Count one Y-and-T cycle as one repetition.' },
      { sourceName: 'Superman back raise', libraryId: 'movekit:supermans', sets: 4, reps: null },
    ],
  },
  {
    id: 'legs', name: 'Legs', description: 'Reverse lunges, single-leg hinges, squats and bridges.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Bodyweight reverse lunge', libraryId: 'movekit:bodyweight-reverse-lunge', sets: 5, reps: null,
        variantNote: 'Floor-based alternative to the reference Bulgarian split squat. Complete the displayed repetitions per leg before logging one set.' },
      { sourceName: 'Single-leg bodyweight Romanian deadlift', libraryId: 'movekit:single-legged-romanian-deadlifts', sets: 5, reps: null,
        variantNote: 'Hip-hinge alternative to the reference Nordic hamstring curl; this is not a knee curl. Complete the displayed repetitions per leg before logging one set.' },
      { sourceName: 'Bodyweight squat', libraryId: 'movekit:bodyweight-squat', sets: 4, reps: null,
        variantNote: 'Two-leg floor squat alternative to the reference assisted pistol squat.' },
      { sourceName: 'Single-leg glute bridge', libraryId: 'movekit:single-leg-glute-bridge', sets: 4, reps: null,
        variantNote: 'Floor-based alternative to the reference bench-supported single-leg hip thrust. Complete the displayed repetitions per side before logging one set.' },
    ],
  },
];

const INTERMEDIATE_FULL_BODY_HOME_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'full-body-1', name: 'Full Body 1', description: 'Reverse lunges, push-ups, floor back work and single-leg hinges.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Bodyweight reverse lunge', libraryId: 'movekit:bodyweight-reverse-lunge', sets: 4, reps: null,
        variantNote: 'Floor-based bodyweight alternative to the reference dumbbell Bulgarian split squat. Complete the displayed repetitions per leg before logging one set.' },
      { sourceName: 'Push-up', libraryId: 'movekit:push-up', sets: 4, reps: null },
      { sourceName: 'Prone Y-T raises', libraryId: 'movekit:prone-y-t-raises', sets: 3, reps: null,
        variantNote: 'Floor-based scapular/back alternative to the reference inverted row. This movement is not a loaded row. Count one Y-and-T cycle as one repetition.' },
      { sourceName: 'Single-leg bodyweight Romanian deadlift', libraryId: 'movekit:single-legged-romanian-deadlifts', sets: 3, reps: null,
        variantNote: 'Hip-hinge alternative to the reference Nordic hamstring curl; this is not a knee curl. Complete the displayed repetitions per leg before logging one set.' },
      { sourceName: 'Single-leg glute bridge', libraryId: 'movekit:single-leg-glute-bridge', sets: 3, reps: null,
        variantNote: 'Complete the displayed repetitions per side before logging one set.' },
      { sourceName: 'Superman back raise', libraryId: 'movekit:supermans', sets: 3, reps: null },
    ],
  },
  {
    id: 'full-body-2', name: 'Full Body 2', description: 'Pike presses, two-leg squats and bird dogs.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Pike push-up', libraryId: 'movekit:pike-push-up', sets: 4, reps: null },
      { sourceName: 'Bodyweight squat', libraryId: 'movekit:bodyweight-squat', sets: 3, reps: null,
        variantNote: 'Two-leg floor squat alternative to the reference assisted pistol squat.' },
      { sourceName: 'Bird dog', libraryId: 'movekit:bird-dog', sets: 3, reps: null,
        variantNote: 'Complete the displayed repetitions per side before logging one set.' },
    ],
  },
  {
    id: 'full-body-3', name: 'Full Body 3', description: 'Floor back work, lunges, push-ups and mountain climbers.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Prone Y-T raises', libraryId: 'movekit:prone-y-t-raises', sets: 4, reps: null,
        variantNote: 'Floor-based scapular/back alternative to the reference inverted row. This movement is not a loaded row. Count one Y-and-T cycle as one repetition.' },
      { sourceName: 'Bodyweight reverse lunge', libraryId: 'movekit:bodyweight-reverse-lunge', sets: 3, reps: null,
        variantNote: 'Floor-based bodyweight alternative to the reference dumbbell Bulgarian split squat. Complete the displayed repetitions per leg before logging one set.' },
      { sourceName: 'Push-up', libraryId: 'movekit:push-up', sets: 4, reps: null,
        variantNote: 'Floor-based alternative to the reference decline push-up.' },
      { sourceName: 'Close-grip push-up', libraryId: 'movekit:diamond-push-ups', sets: 3, reps: null,
        variantNote: 'Floor-based triceps-focused alternative to the reference bench dip.' },
      { sourceName: 'Mountain climber', libraryId: 'movekit:mountain-climber', sets: 3, seconds: null },
    ],
  },
];

const INTERMEDIATE_PUSH_PULL_LEGS_DUMBBELLS_HOME_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'push', name: 'Push', description: 'Floor presses, standing shoulder presses, push-ups and triceps.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Dumbbell floor press', libraryId: 'movekit:floor-press', sets: 5, reps: { min: 10, max: 12 } },
      { sourceName: 'Standing dumbbell overhead press', libraryId: 'movekit:standing-dumbbell-overhead-press', sets: 4, reps: { min: 10, max: 12 },
        variantNote: 'Standing, bench-free alternative to the reference seated shoulder press.' },
      { sourceName: 'Push-up', libraryId: 'movekit:push-up', sets: 4, reps: null },
      { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 4, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell triceps kickback', libraryId: 'movekit:dumbbell-tricep-kickback', sets: 4, reps: { min: 12, max: 15 },
        variantNote: 'Standing, bench-free triceps alternative to the reference overhead extension, using a different upper-arm position.' },
    ],
  },
  {
    id: 'pull', name: 'Pull', description: 'Five dumbbell-row sets, shrugs, curls and standing rear-delt flies.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Two-arm dumbbell bent-over row', libraryId: 'movekit:dumbbell-row-bilateral', sets: 5, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 4, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell curl', libraryId: 'movekit:dumbbell-curl', sets: 4, reps: { min: 12, max: 15 } },
      { sourceName: 'Standing bent-over dumbbell reverse fly', libraryId: 'movekit:dumbbell-rear-delt-fly', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'legs', name: 'Legs', description: 'Floor split squats, hinges, hamstring curls, goblet squats and calves.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Dumbbell goblet split squat', libraryId: 'movekit:dumbbell-goblet-split-squat', sets: 4, reps: { min: 10, max: 12 },
        variantNote: 'Floor-based alternative to the reference Bulgarian split squat. Complete 10–12 repetitions per side before logging one set.' },
      { sourceName: 'Dumbbell Romanian deadlift', libraryId: 'movekit:dumbbell-deadlift', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Prone floor dumbbell hamstring curl', libraryId: 'movekit:hamstring-curl', sets: 3, reps: null,
        variantNote: 'Floor dumbbell curl alternative to the reference Nordic hamstring curl. Use a light dumbbell securely held between both feet, following the demonstration.' },
      { sourceName: 'Dumbbell goblet squat', libraryId: 'movekit:dumbbell-goblet-squat', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Single-leg standing calf raise', libraryId: 'movekit:single-leg-standing-calf-raise', sets: 4, reps: { min: 15, max: 20 },
        variantNote: 'Flat-floor alternative to the reference supported, raised-base calf raise. Complete 15–20 repetitions per side before logging one set.' },
    ],
  },
];

const INTERMEDIATE_PUSH_PULL_LEGS_DUMBBELLS_HOME_PROGRAM: WorkoutProgram = {
  id: 'intermediate-push-pull-legs-dumbbells-home', name: 'Intermediate Push / Pull / Legs · Dumbbells',
  description: 'Three intermediate home routines using dumbbells and floor-based bodyweight exercises.',
  level: 'intermediate', location: 'home', goal: 'Gain muscle',
  requiredEquipment: requiredEquipment(INTERMEDIATE_PUSH_PULL_LEGS_DUMBBELLS_HOME_ROUTINES),
  equipmentNotes: [
    'A single dumbbell for goblet split squats, goblet squats and prone hamstring curls; a pair for the other loaded exercises.',
    'The floor hamstring curl uses a light dumbbell secured between both feet, as shown. Use floor space with an optional exercise mat; no bench, rack, box or weight plate is needed.',
  ],
  notes: ['The reference four-set inverted row is omitted because it needs a secure bar. Pull retains five dumbbell-row sets, with reduced rowing volume.'],
  routines: INTERMEDIATE_PUSH_PULL_LEGS_DUMBBELLS_HOME_ROUTINES,
};

const INTERMEDIATE_UPPER_LOWER_GYM_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'upper-a', name: 'Upper A', description: 'Barbell presses and rows, seated shoulder presses and low cable flies.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Barbell bench press', libraryId: 'movekit:barbell-bench-press', sets: 5, reps: { min: 8, max: 10 } },
      { sourceName: 'Overhand barbell bent-over row', libraryId: 'movekit:barbell-bent-over-row-overhand', sets: 3, reps: { min: 8, max: 10 } },
      { sourceName: 'Seated dumbbell shoulder press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Low-to-high cable fly', libraryId: 'movekit:cable-low-to-high-fly', sets: 3, reps: { min: 15, max: 20 } },
      { sourceName: 'Dumbbell curl', libraryId: 'movekit:dumbbell-curl', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'lower-a', name: 'Lower A', description: 'Barbell squats, hip hinges, alternating lunges and leg machines.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Barbell squat', libraryId: 'movekit:barbell-squat', sets: 7, reps: { min: 3, max: 20 } },
      { sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 3, reps: null,
        variantNote: 'Hip-hinge alternative to the reference Glute Ham Raise.' },
      { sourceName: 'Alternating dumbbell forward lunge', libraryId: 'movekit:dumbbell-alternating-forward-lunge', sets: 3, reps: { min: 24, max: 30 },
        variantNote: 'Alternate legs for 24–30 total repetitions (12–15 per leg) before logging one set.' },
      { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 15, max: 20 } },
    ],
  },
  {
    id: 'upper-b', name: 'Upper B', description: 'Pull-ups, seated shoulder presses, shrugs and incline presses.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Pull-up', libraryId: 'movekit:pull-ups', sets: 4, reps: null },
      { sourceName: 'Seated dumbbell shoulder press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 3, reps: { min: 12, max: 15 } },
    ],
  },
  {
    id: 'lower-b', name: 'Lower B', description: 'Barbell hip thrusts, hinges, leg presses and supported knee curls.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Barbell hip thrust', libraryId: 'movekit:barbell-hip-thrust', sets: 6, reps: { min: 8, max: 10 } },
      { sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 3, reps: { min: 8, max: 10 } },
      { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: null,
        variantNote: 'Supported prone machine knee-curl alternative to the reference Nordic hamstring curl.' },
      { sourceName: 'Seated dumbbell calf raise', libraryId: 'movekit:seated-calf-raise', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Box-seated dumbbell alternative to the reference seated calf-raise machine. Complete 12–15 repetitions per side before logging one set.' },
    ],
  },
];

const INTERMEDIATE_UPPER_LOWER_GYM_PROGRAM: WorkoutProgram = {
  id: 'intermediate-upper-lower-gym', name: 'Intermediate Upper/Lower · Gym',
  description: 'Four intermediate gym routines in Upper A, Lower A, Upper B and Lower B order.',
  level: 'intermediate', location: 'gym', goal: 'Gain muscle',
  requiredEquipment: requiredEquipment(INTERMEDIATE_UPPER_LOWER_GYM_ROUTINES, ['Squat Rack']),
  equipmentNotes: [
    'Barbell and squat rack, a flat bench press station with uprights and supports, and an adjustable back-supported bench for seated and incline dumbbell presses.',
    'A fixed pull-up bar, a wide cable pulldown bar with thigh pad, and dual cable handles that can start at the lowest pulley position.',
    'Leg extension, leg press, prone leg curl and shoulder-loaded standing calf raise machines, plus a stable bench for barbell hip thrusts.',
    'A sturdy box seat and a dumbbell for the seated calf-raise alternative; perform both legs. Dumbbells are also used for presses, curls, shrugs and lunges.',
  ],
  notes: [], routines: INTERMEDIATE_UPPER_LOWER_GYM_ROUTINES,
};

const FOUR_DAY_PHUL_GYM_ROUTINES: readonly WorkoutProgramRoutine[] = [
  {
    id: 'upper-a', name: 'Upper A · Strength', description: 'Barbell and incline presses, rows, pulldowns and arm work.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Barbell bench press', libraryId: 'movekit:barbell-bench-press', sets: 7, reps: { min: 3, max: 20 } },
      { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 6, max: 8 } },
      { sourceName: 'Overhand barbell bent-over row', libraryId: 'movekit:barbell-bent-over-row-overhand', sets: 4, reps: { min: 6, max: 8 } },
      { sourceName: 'Standing barbell overhead press', libraryId: 'movekit:barbell-overhead-press', sets: 3, reps: { min: 6, max: 8 } },
      { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 3, reps: { min: 8, max: 10 } },
      { sourceName: 'Barbell curl', libraryId: 'movekit:barbell-curl', sets: 2, reps: { min: 8, max: 10 } },
      { sourceName: 'Barbell skullcrusher', libraryId: 'movekit:barbell-skullcrusher', sets: 2, reps: { min: 8, max: 10 } },
    ],
  },
  {
    id: 'lower-a', name: 'Lower A · Strength', description: 'Barbell squats and Romanian deadlifts, prone curls and standing calves.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Barbell squat', libraryId: 'movekit:barbell-squat', sets: 7, reps: { min: 3, max: 20 } },
      { sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 4, reps: { min: 6, max: 8 } },
      { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 10, max: 12 } },
      { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 10, max: 12 } },
    ],
  },
  {
    id: 'upper-b', name: 'Upper B · Hypertrophy', description: 'Supported rows, incline and machine presses, shoulder raises and arm work.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Bench-supported one-arm dumbbell row', libraryId: 'movekit:dumbbell-row-unilateral', sets: 5, reps: { min: 10, max: 12 },
        variantNote: 'Support one knee and hand on a flat bench. Complete 10–12 repetitions per side before logging one set.' },
      { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 10, max: 12 } },
      { sourceName: 'Seated cable V-grip row', libraryId: 'movekit:machine-seated-cable-row', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'Use a V-grip handle at a seated cable row station with a foot platform.' },
      { sourceName: 'Machine chest press', libraryId: 'movekit:machine-chest-press', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell curl', libraryId: 'movekit:dumbbell-curl', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'SpiceStrong suggested target.' },
      { sourceName: 'Rope triceps pushdown', libraryId: 'movekit:cable-rope-pushdown', sets: 3, reps: { min: 12, max: 15 },
        variantNote: 'SpiceStrong addition for triceps work.' },
    ],
  },
  {
    id: 'lower-b', name: 'Lower B · Hypertrophy', description: 'Leg presses, hip hinges, leg extensions, prone curls and seated calves.',
    warmup: { sets: 1, durationSeconds: null },
    exercises: [
      { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 5, reps: { min: 10, max: 12 } },
      { sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 3, reps: null,
        variantNote: 'Hip-hinge alternative to the Glute Ham Raise.' },
      { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 12, max: 15 } },
      { sourceName: 'Seated dumbbell calf raise', libraryId: 'movekit:seated-calf-raise', sets: 3, reps: { min: 15, max: 20 },
        variantNote: 'Box-seated dumbbell alternative to the seated calf-raise machine. Complete 15–20 repetitions per side before logging one set.' },
    ],
  },
];

const FOUR_DAY_PHUL_GYM_PROGRAM: WorkoutProgram = {
  id: 'four-day-phul-gym', name: '4-Day PHUL · Gym',
  description: 'Four intermediate gym routines combining upper/lower strength and hypertrophy days.',
  level: 'intermediate', location: 'gym', goal: 'Gain muscle',
  requiredEquipment: requiredEquipment(FOUR_DAY_PHUL_GYM_ROUTINES, ['Squat Rack']),
  equipmentNotes: [
    'A barbell and squat rack, a flat bench press station with uprights and supports, an adjustable incline bench, and dumbbells.',
    'A flat bench supports the one-arm dumbbell row and straight-bar skullcrusher. Use a sturdy box seat and one dumbbell for seated calf raises.',
    'Cable stations with a wide pulldown bar and thigh pad, a V-grip row handle and foot platform, and a high-pulley rope attachment.',
    'Leg press, chest press, prone leg curl, leg extension and shoulder-loaded standing calf raise machines.',
  ],
  notes: ['Barbell curls and skullcrushers are performed as separate exercises.'],
  routines: FOUR_DAY_PHUL_GYM_ROUTINES,
};

/** No alias fallback; target kind and bounds must match the exact main exercise demo. */
export function getWorkoutProgramExerciseTemplate(specification: WorkoutProgramExercise): MoveKitExercise {
  const exercise = getMoveKitExercise(specification.libraryId);
  if (!exercise || exercise.stage !== 'strength' && exercise.stage !== 'cardio') {
    throw new Error(`Program exercise is unavailable: ${specification.sourceName}.`);
  }
  if (!Number.isInteger(specification.sets) || specification.sets < 1 || specification.sets > 20) {
    throw new Error(`Use between 1 and 20 sets for ${specification.sourceName}.`);
  }
  if (specification.reps !== undefined) {
    const range = specification.reps;
    if (exercise.timed || specification.seconds !== undefined || range !== null
      && (!Number.isInteger(range.min) || !Number.isInteger(range.max)
        || range.min < 1 || range.max > 1000 || range.min > range.max)) {
      throw new Error(`Review the repetition range for ${specification.sourceName}.`);
    }
  } else if (!exercise.timed || specification.seconds !== null && (typeof specification.seconds !== 'number'
    || !Number.isInteger(specification.seconds) || specification.seconds < 1 || specification.seconds > 7200)) {
    throw new Error(`Review the set duration for ${specification.sourceName}.`);
  }
  return exercise;
}

function requiredEquipment(routines: readonly WorkoutProgramRoutine[], additionalEquipment: readonly string[] = []): readonly string[] {
  return [...new Set([...routines.flatMap(routine => routine.exercises.flatMap(specification =>
    [...getWorkoutProgramExerciseTemplate(specification).requiredEquipment])), ...additionalEquipment])].sort();
}

function completeProgram(definition: WorkoutProgramDefinition): WorkoutProgram {
  const { additionalEquipment = [], ...program } = definition;
  return { ...program,
    routines: program.routines.map(routine => ({ ...routine, exercises: routine.exercises.map(exercise => ({
      ...exercise, sourceName: getWorkoutProgramExerciseTemplate(exercise).name,
    })) })),
    requiredEquipment: requiredEquipment(program.routines, additionalEquipment),
  };
}

/** Only implemented, source-mapped packages appear here. */
export const WORKOUT_PROGRAMS: readonly WorkoutProgram[] = [
  {
    id: 'beginner-push-pull-legs-gym',
    name: 'Beginner Push / Pull / Legs',
    description: 'Three gym routines for gaining muscle: Push, Pull and Legs. Choose a separate day for each routine.',
    level: 'beginner', location: 'gym', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(ROUTINES),
    equipmentNotes: [
      'A bench press station with a barbell and rack, plus a back-supported bench and a pair of dumbbells.',
      'Cable stations with a rope, a wide pulldown bar and thigh pad, and a seated row station with a V-grip handle and foot platform.',
      'Pec fly, leg press, prone leg curl, leg extension and shoulder-loaded standing calf raise machines.',
    ],
    notes: [],
    routines: ROUTINES,
  },
  {
    id: 'intermediate-full-body-gym', name: 'Intermediate Full Body',
    description: 'Three full-body gym routines for gaining muscle. Choose a separate day for each routine.',
    level: 'intermediate', location: 'gym', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(INTERMEDIATE_FULL_BODY_ROUTINES, ['Squat Rack']),
    equipmentNotes: [
      'Barbell and squat rack, an adjustable back-supported bench, and dumbbells.',
      'Cable stations with a pulldown bar, rope and chest-height single handles.',
      'Leg press, lying leg curl, chest press, hip thrust, leg extension and standing calf machines.',
    ],
    notes: [], routines: INTERMEDIATE_FULL_BODY_ROUTINES,
  },
  {
    id: 'intermediate-push-pull-legs-gym', name: 'Intermediate Push / Pull / Legs',
    description: 'Three intermediate gym routines for gaining muscle: Push, Pull and Legs. Choose a separate day for each routine.',
    level: 'intermediate', location: 'gym', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(INTERMEDIATE_PUSH_PULL_LEGS_ROUTINES, ['Squat Rack']),
    equipmentNotes: [
      'Barbell and rack, an adjustable incline bench, dumbbells, and a pin-loaded seated shoulder press machine.',
      'Cable stations with dual chest-height handles, rope and a pulldown bar with thigh pad; a securely racked bar for inverted rows.',
      'Leg press, prone leg curl, leg extension and standing calf raise machines.',
    ],
    notes: [], routines: INTERMEDIATE_PUSH_PULL_LEGS_ROUTINES,
  },
  {
    id: 'beginner-full-body-home', name: 'Beginner Full Body',
    description: 'Three equipment-free home routines using standing and floor-based bodyweight exercises.',
    level: 'beginner', location: 'home', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(BEGINNER_FULL_BODY_HOME_ROUTINES),
    equipmentNotes: ['Floor space and an optional exercise mat. No weights, bars, benches or boxes.'],
    notes: ['The reference calf-raise slot is omitted because there is no matching equipment-free demonstration.'],
    routines: BEGINNER_FULL_BODY_HOME_ROUTINES,
  },
  {
    id: 'beginner-full-body-dumbbells-home', name: 'Beginner Full Body · Dumbbells',
    description: 'Three beginner home routines using dumbbells and floor-based bodyweight exercises.',
    level: 'beginner', location: 'home', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(BEGINNER_FULL_BODY_DUMBBELLS_HOME_ROUTINES),
    equipmentNotes: ['A single dumbbell for goblet work, a pair for the other loaded exercises, and floor space. No bench, rack, box or weight plate.'],
    notes: [], routines: BEGINNER_FULL_BODY_DUMBBELLS_HOME_ROUTINES,
  },
  {
    id: 'beginner-upper-lower-dumbbells-home', name: 'Beginner Upper/Lower · Dumbbells',
    description: 'Two beginner home routines using dumbbells and floor-based bodyweight exercises.',
    level: 'beginner', location: 'home', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(BEGINNER_UPPER_LOWER_DUMBBELLS_HOME_ROUTINES),
    equipmentNotes: ['A single dumbbell for goblet work, a pair for the other loaded exercises, and floor space. No bench, rack, box or weight plate.'],
    notes: [], routines: BEGINNER_UPPER_LOWER_DUMBBELLS_HOME_ROUTINES,
  },
  {
    id: 'beginner-push-pull-legs-dumbbells-home', name: 'Beginner Push / Pull / Legs · Dumbbells',
    description: 'Three beginner home routines for Push, Pull and Legs using dumbbells and floor-based bodyweight exercises.',
    level: 'beginner', location: 'home', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(BEGINNER_PUSH_PULL_LEGS_DUMBBELLS_HOME_ROUTINES),
    equipmentNotes: ['A single dumbbell for goblet work, a pair for the other loaded exercises, and floor space. No bench, rack, box or weight plate.'],
    notes: [], routines: BEGINNER_PUSH_PULL_LEGS_DUMBBELLS_HOME_ROUTINES,
  },
  {
    id: 'beginner-full-body-gym', name: 'Beginner Full Body · Gym',
    description: 'Three beginner gym routines combining machines, cables, dumbbells and bodyweight exercises.',
    level: 'beginner', location: 'gym', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(BEGINNER_FULL_BODY_GYM_ROUTINES),
    equipmentNotes: [
      'Cable stations with a wide pulldown bar and thigh pad, plus a seated row station with a V-grip handle and foot platform.',
      'Leg press, chest press, prone leg curl, leg extension, pec fly and shoulder-loaded standing calf raise machines.',
      'A kneeling glute kickback machine with a torso pad, support for the nonworking knee and a padded heel roller.',
      'Dumbbells, a back-supported bench for seated presses, and a stable bench for rear-foot-elevated bodyweight split squats.',
    ],
    notes: [], routines: BEGINNER_FULL_BODY_GYM_ROUTINES,
  },
  {
    id: 'beginner-upper-lower-gym', name: 'Beginner Upper/Lower · Gym',
    description: 'Two beginner gym routines, starting with Lower Body and then Upper Body.',
    level: 'beginner', location: 'gym', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(BEGINNER_UPPER_LOWER_GYM_ROUTINES),
    equipmentNotes: [
      'A flat barbell bench press station with uprights and supports, plus dumbbells and a back-supported bench for seated shoulder presses.',
      'Cable stations with a wide pulldown bar and thigh pad, a V-grip seated row handle and foot platform, and a rope for standing face pulls.',
      'Leg press, prone leg curl, leg extension, pec fly and shoulder-loaded standing calf raise machines.',
      'A kneeling glute kickback machine with a torso pad, support for the nonworking knee and a padded heel roller.',
    ],
    notes: [], routines: BEGINNER_UPPER_LOWER_GYM_ROUTINES,
  },
  {
    id: 'intermediate-full-body-dumbbells-home', name: 'Intermediate Full Body · Dumbbells',
    description: 'Three intermediate home routines using dumbbells and floor-based bodyweight exercises.',
    level: 'intermediate', location: 'home', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(INTERMEDIATE_FULL_BODY_DUMBBELLS_HOME_ROUTINES),
    equipmentNotes: ['A single dumbbell for goblet split squats, a pair for the other loaded exercises, and floor space. An exercise mat is optional. No bench, rack, box or weight plate.'],
    notes: ['Aim for a recovery day between sessions.'], routines: INTERMEDIATE_FULL_BODY_DUMBBELLS_HOME_ROUTINES,
  },
  {
    id: 'intermediate-push-pull-legs-home', name: 'Intermediate Push / Pull / Legs · Equipment Free',
    description: 'Three intermediate floor-only home routines adapted to the available bodyweight demonstrations.',
    level: 'intermediate', location: 'home', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(INTERMEDIATE_PUSH_PULL_LEGS_HOME_ROUTINES),
    equipmentNotes: ['Floor space; an exercise mat is optional. No weights, bench, bars or suspension straps.'],
    notes: [
      'This floor-only version omits bench dips, suspension front raises, the duplicate inverted-row slot, suspension biceps curls and calf raises.',
      'Prone Y-T raises and Supermans provide floor-based back work, not loaded rowing or direct biceps work. Pulling and biceps coverage is reduced.',
    ],
    routines: INTERMEDIATE_PUSH_PULL_LEGS_HOME_ROUTINES,
  },
  {
    id: 'intermediate-full-body-home', name: 'Intermediate Full Body · Equipment Free',
    description: 'Three intermediate floor-only home routines adapted to the available bodyweight demonstrations.',
    level: 'intermediate', location: 'home', goal: 'Gain muscle',
    requiredEquipment: requiredEquipment(INTERMEDIATE_FULL_BODY_HOME_ROUTINES),
    equipmentNotes: ['Floor space; an exercise mat is optional. No weights, bench, bars or suspension straps.'],
    notes: [
      'This floor-only version omits the reference suspension biceps curls and calf raises.',
      'Prone Y-T raises replace inverted rows with scapular/back work, reducing pulling coverage. This plan has no rowing or direct biceps exercise.',
    ],
    routines: INTERMEDIATE_FULL_BODY_HOME_ROUTINES,
  },
  INTERMEDIATE_PUSH_PULL_LEGS_DUMBBELLS_HOME_PROGRAM,
  INTERMEDIATE_UPPER_LOWER_GYM_PROGRAM,
  FOUR_DAY_PHUL_GYM_PROGRAM,
  ...ADVANCED_DUMBBELL_PROGRAMS.map(completeProgram),
  ...ADVANCED_GYM_PROGRAMS.map(completeProgram),
  completeProgram(ADVANCED_PHUL_PROGRAM),
  completeProgram(ADVANCED_EQUIPMENT_FREE_PROGRAM),
  completeProgram(ADVANCED_UPPER_LOWER_GYM_PROGRAM),
];

export function getWorkoutProgram(id: string | undefined | null): WorkoutProgram | undefined {
  return WORKOUT_PROGRAMS.find(program => program.id === id);
}

export function getWorkoutProgramTrainingDayCount(program: WorkoutProgram): number {
  return program.schedule?.kind === 'alternating' ? program.schedule.trainingDays : program.routines.length;
}

export interface WorkoutProgramFilters {
  location?: WorkoutProgramLocation;
  levels?: readonly WorkoutProgramLevel[];
  equipment?: readonly string[];
  query?: string;
}

export function filterWorkoutPrograms(programs: readonly WorkoutProgram[], filters: WorkoutProgramFilters = {}): WorkoutProgram[] {
  const equipment = new Set(filters.equipment?.map(canonicalMoveKitEquipment));
  const normalizeSearch = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const words = normalizeSearch(filters.query ?? '').split(/\s+/).filter(Boolean);
  return programs.filter(program => {
    if (filters.location && program.location !== filters.location) return false;
    if (filters.levels?.length && !filters.levels.includes(program.level)) return false;
    if (filters.equipment?.length && !program.requiredEquipment.every(item => item === 'Bodyweight' || equipment.has(item))) return false;
    const text = normalizeSearch([program.name, program.description, program.level, program.location, program.goal, ...program.requiredEquipment,
      ...program.routines.flatMap(routine => [routine.name, routine.description, ...routine.exercises.map(exercise => exercise.sourceName)])]
      .join(' '));
    return words.every(word => text.includes(word));
  });
}
