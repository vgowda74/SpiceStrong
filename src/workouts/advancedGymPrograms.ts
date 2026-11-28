import type { WorkoutProgramDefinition } from './programs';

/** Uploaded advanced gym routines; catalog completion derives actual demo equipment. */
export const ADVANCED_GYM_PROGRAMS: readonly WorkoutProgramDefinition[] = [
  {
    id: 'advanced-full-body-gym', name: 'Advanced Full Body · Gym',
    description: 'Five advanced full-body routines combining barbell, dumbbell, cable and machine exercises.',
    level: 'advanced', location: 'gym', goal: 'Gain muscle', additionalEquipment: ['Squat Rack'],
    equipmentNotes: [
      'Barbell and squat rack; a bench press station with uprights/supports, a flat bench, an adjustable back-supported bench and dumbbells.',
      'A fixed pull-up bar and parallel dip bars; leg press, seated dip, hip thrust, prone leg curl, leg extension and standing calf machines.',
      'Cable stations with a pulldown bar and thigh pad, V-grip row handle and foot platform, rope, chest-height handles and a low-pulley curl bar.',
      'A preacher pad supports dumbbell curls. Seated calf raises use a dumbbell and sturdy box; reverse hyperextensions use a stable flat bench.',
    ],
    notes: [],
    routines: [
      {
        id: 'full-body-1', name: 'Full Body 1', description: 'Bench presses, rows, leg presses, seated shoulder presses and arm work.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Barbell bench press', libraryId: 'movekit:barbell-bench-press', sets: 6, reps: { min: 5, max: 20 } },
          { sourceName: 'Overhand barbell bent-over row', libraryId: 'movekit:barbell-bent-over-row-overhand', sets: 4, reps: { min: 8, max: 10 } },
          { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Seated dumbbell shoulder press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Barbell curl', libraryId: 'movekit:barbell-curl', sets: 4, reps: { min: 12, max: 15 } },
          { sourceName: 'Seated dip machine', libraryId: 'movekit:machine-dips', sets: 3, reps: { min: 12, max: 15 } },
        ],
      },
      {
        id: 'full-body-2', name: 'Full Body 2', description: 'Pull-ups, incline presses, machine hip thrusts, upright rows and calves.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Pull-up', libraryId: 'movekit:pull-ups', sets: 4, reps: null },
          { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Machine hip thrust', libraryId: 'movekit:machine-hip-thrust', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Barbell upright row', libraryId: 'movekit:barbell-upright-row', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 4, reps: { min: 12, max: 15 } },
        ],
      },
      {
        id: 'full-body-3', name: 'Full Body 3', description: 'Squats, chest dips, seated cable rows, arm work and prone leg curls.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Barbell squat', libraryId: 'movekit:barbell-squat', sets: 6, reps: { min: 5, max: 20 } },
          { sourceName: 'Chest dip', libraryId: 'movekit:parralel-bar-dips', sets: 4, reps: null,
            variantNote: 'Use parallel dip bars and a slight forward torso lean for the chest-focused variation.' },
          { sourceName: 'Seated cable V-grip row', libraryId: 'movekit:machine-seated-cable-row', sets: 4, reps: { min: 12, max: 15 },
            variantNote: 'Use a V-grip handle at a seated cable row station with a foot platform.' },
          { sourceName: 'Cable bar curl', libraryId: 'movekit:cable-bar-curl', sets: 4, reps: { min: 15, max: 20 },
            variantNote: 'Use a low-pulley bar attachment and keep the upper arms beside the torso.' },
          { sourceName: 'Rope triceps pushdown', libraryId: 'movekit:cable-rope-pushdown', sets: 4, reps: { min: 15, max: 20 } },
          { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 15, max: 20 } },
        ],
      },
      {
        id: 'full-body-4', name: 'Full Body 4', description: 'Romanian deadlifts, alternating lunges, pulldowns, skullcrushers, lateral raises and calves.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 4, reps: { min: 8, max: 10 } },
          { sourceName: 'Alternating dumbbell forward lunge', libraryId: 'movekit:dumbbell-alternating-forward-lunge', sets: 3, reps: { min: 24, max: 30 },
            variantNote: 'The range is total alternating repetitions: 12–15 per leg before logging one set.' },
          { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 3, reps: { min: 12, max: 15 } },
          { sourceName: 'Barbell skullcrusher', libraryId: 'movekit:barbell-skullcrusher', sets: 4, reps: { min: 12, max: 15 } },
          { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 4, reps: { min: 15, max: 20 } },
          { sourceName: 'Seated dumbbell calf raise', libraryId: 'movekit:seated-calf-raise', sets: 4, reps: { min: 15, max: 20 },
            variantNote: 'Sit on a sturdy box with a dumbbell on the working thigh. Complete 15–20 repetitions per side before logging one set.' },
        ],
      },
      {
        id: 'full-body-5', name: 'Full Body 5', description: 'Shrugs, bench-supported reverse hyperextensions, leg extensions, chest flies, preacher curls and face pulls.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Barbell shrug', libraryId: 'movekit:barbell-shrug', sets: 5, reps: { min: 10, max: 12 } },
          { sourceName: 'Bench reverse hyperextension', libraryId: 'movekit:reverse-hyperextension', sets: 3, reps: { min: 12, max: 15 },
            variantNote: 'Grip the stable bench frame and lift only to a straight torso-and-thigh line.' },
          { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
          { sourceName: 'Chest-height cable fly', libraryId: 'movekit:cable-pec-fly', sets: 4, reps: { min: 15, max: 20 } },
          { sourceName: 'Dumbbell preacher curl', libraryId: 'movekit:dumbbell-preacher-curl', sets: 3, reps: { min: 15, max: 20 },
            variantNote: 'Use the preacher pad and curl both dumbbells together for 15–20 repetitions.' },
          { sourceName: 'Cable rope face pull', libraryId: 'movekit:machine-face-pulls', sets: 3, reps: { min: 15, max: 20 } },
        ],
      },
    ],
  },
  {
    id: 'advanced-push-pull-legs-gym', name: 'Advanced Push / Pull / Legs · Gym',
    description: 'Six advanced gym routines with two push, two pull and two leg sessions.',
    level: 'advanced', location: 'gym', goal: 'Gain muscle', additionalEquipment: ['Squat Rack', 'Weight Plate'],
    equipmentNotes: [
      'Barbell and squat rack; a bench press station with uprights/supports, an adjustable back-supported bench and dumbbells.',
      'A fixed pull-up bar, cable pulldown station with thigh pad, low and high cable pulleys with bar, rope and single handles.',
      'Leg press, chest press, prone leg curl, leg extension and standing calf machines. Hip thrusts use a stable bench and barbell.',
      'Nordic curls use a loaded barbell ankle anchor. Seated calf raises use a dumbbell and sturdy box.',
    ],
    notes: [
      'Routine order: Push 1, Pull 1, Legs 2, Legs 1, Pull 2, Push 2. Choose a separate training day for each routine.',
    ],
    routines: [
      {
        id: 'push-1', name: 'Push 1', description: 'Flat and incline presses, rope pushdowns and lateral raises.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Barbell bench press', libraryId: 'movekit:barbell-bench-press', sets: 6, reps: { min: 5, max: 20 } },
          { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Rope triceps pushdown', libraryId: 'movekit:cable-rope-pushdown', sets: 3, reps: { min: 12, max: 15 } },
          { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 3, reps: { min: 15, max: 20 } },
        ],
      },
      {
        id: 'pull-1', name: 'Pull 1', description: 'Pull-ups, upright rows, cable curls and face pulls.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Pull-up', libraryId: 'movekit:pull-ups', sets: 4, reps: null },
          { sourceName: 'Barbell upright row', libraryId: 'movekit:barbell-upright-row', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Cable bar curl', libraryId: 'movekit:cable-bar-curl', sets: 3, reps: { min: 15, max: 20 },
            variantNote: 'Use a low-pulley bar attachment and keep the upper arms beside the torso.' },
          { sourceName: 'Cable rope face pull', libraryId: 'movekit:machine-face-pulls', sets: 3, reps: { min: 15, max: 20 } },
        ],
      },
      {
        id: 'legs-2', name: 'Legs 2', description: 'Hip thrusts, anchored Nordic curls, reverse lunges, prone leg curls and seated calves.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Barbell hip thrust', libraryId: 'movekit:barbell-hip-thrust', sets: 5, reps: { min: 8, max: 10 } },
          { sourceName: 'Nordic hamstring curl', libraryId: 'movekit:nordic-hamstring-curl', sets: 4, reps: null,
            variantNote: 'Anchor the ankles under a secured, loaded barbell.' },
          { sourceName: 'Dumbbell reverse lunge', libraryId: 'movekit:dumbbell-reverse-lunge', sets: 3, reps: { min: 24, max: 30 },
            variantNote: 'Complete 12–15 repetitions per leg (24–30 total) before logging one set. The demo completes one side before switching.' },
          { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 12, max: 15 } },
          { sourceName: 'Seated dumbbell calf raise', libraryId: 'movekit:seated-calf-raise', sets: 3, reps: { min: 15, max: 20 },
            variantNote: 'Sit on a sturdy box with a dumbbell on the working thigh. Complete 15–20 repetitions per side before logging one set.' },
        ],
      },
      {
        id: 'legs-1', name: 'Legs 1', description: 'Squats, Romanian deadlifts, leg presses, leg extensions and standing calves.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Barbell squat', libraryId: 'movekit:barbell-squat', sets: 6, reps: { min: 5, max: 20 } },
          { sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 3, reps: { min: 10, max: 12 } },
          { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
          { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 12, max: 15 } },
        ],
      },
      {
        id: 'pull-2', name: 'Pull 2', description: 'Barbell rows, shrugs, pulldowns and curls.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Overhand barbell bent-over row', libraryId: 'movekit:barbell-bent-over-row-overhand', sets: 5, reps: { min: 8, max: 10 } },
          { sourceName: 'Dumbbell shrug', libraryId: 'movekit:dumbbell-shrug', sets: 4, reps: { min: 10, max: 12 } },
          { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 4, reps: { min: 12, max: 15 } },
          { sourceName: 'Barbell curl', libraryId: 'movekit:barbell-curl', sets: 3, reps: { min: 12, max: 15 },
            variantNote: 'Use a straight barbell with palms facing upward and keep the upper arms beside the torso.' },
        ],
      },
      {
        id: 'push-2', name: 'Push 2', description: 'Seated shoulder presses, machine chest presses, low cable flies and lateral raises.',
        warmup: { sets: 1, durationSeconds: null },
        exercises: [
          { sourceName: 'Seated dumbbell shoulder press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 5, reps: { min: 10, max: 12 } },
          { sourceName: 'Machine chest press', libraryId: 'movekit:machine-chest-press', sets: 4, reps: { min: 12, max: 15 } },
          { sourceName: 'Low-to-high cable fly', libraryId: 'movekit:cable-low-to-high-fly', sets: 4, reps: { min: 12, max: 15 } },
          { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 3, reps: { min: 12, max: 15 } },
        ],
      },
    ],
  },
];
