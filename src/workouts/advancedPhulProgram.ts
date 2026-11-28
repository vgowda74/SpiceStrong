import type { WorkoutProgramDefinition } from './programs';

/** Six-day source order and targets are intentionally separate from four-day PHUL. */
export const ADVANCED_PHUL_PROGRAM: WorkoutProgramDefinition = {
  id: 'six-day-phul-gym',
  name: '6-Day PHUL · Gym',
  description: 'Six advanced upper/lower routines: two strength sessions and four hypertrophy sessions.',
  level: 'advanced', location: 'gym', goal: 'Gain muscle',
  additionalEquipment: ['Squat Rack'],
  equipmentNotes: [
    'A barbell and squat rack, a flat bench press station with uprights and supports, dumbbells, and an adjustable back-supported bench for incline and seated overhead presses.',
    'A flat bench supports the one-arm dumbbell row, straight-bar skullcrusher, barbell hip thrust and bench reverse hyperextensions.',
    'Cable stations with a wide pulldown bar and thigh pad, a V-grip seated-row handle with a foot platform, and a high-pulley rope attachment.',
    'Leg press, prone leg curl, chest press, leg extension and shoulder-loaded standing calf raise machines.',
    'Use a sturdy box seat and a dumbbell for seated calf raises; complete both sides.',
  ],
  notes: [
    'Upper C and Lower C are additional hypertrophy routines.',
    'Barbell curls and skullcrushers are performed as separate exercises.',
  ],
  routines: [
    {
      id: 'lower-a', name: 'Lower A · Strength',
      description: 'Barbell squats and Romanian deadlifts, leg presses and prone leg curls.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Barbell squat', libraryId: 'movekit:barbell-squat', sets: 7, reps: { min: 3, max: 20 } },
        { sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 4, reps: { min: 6, max: 8 } },
        { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 3, reps: { min: 8, max: 10 } },
        { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 10, max: 12 } },
      ],
    },
    {
      id: 'upper-a', name: 'Upper A · Strength',
      description: 'Barbell bench presses and rows, incline dumbbell presses and cable pulldowns.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Barbell bench press', libraryId: 'movekit:barbell-bench-press', sets: 7, reps: { min: 3, max: 20 } },
        { sourceName: 'Overhand barbell bent-over row', libraryId: 'movekit:barbell-bent-over-row-overhand', sets: 4, reps: { min: 6, max: 8 } },
        { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 6, max: 8 } },
        { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 4, reps: { min: 8, max: 10 } },
      ],
    },
    {
      id: 'upper-b', name: 'Upper B · Hypertrophy',
      description: 'Supported dumbbell rows, incline presses, cable rows and barbell arm work.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Bench-supported one-arm dumbbell row', libraryId: 'movekit:dumbbell-row-unilateral', sets: 5, reps: { min: 10, max: 12 },
          variantNote: 'Support one knee and hand on a flat bench. Complete 10–12 repetitions per side before logging one set.' },
        { sourceName: 'Dumbbell incline bench press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 10, max: 12 } },
        { sourceName: 'Seated cable V-grip row', libraryId: 'movekit:machine-seated-cable-row', sets: 3, reps: { min: 12, max: 15 },
          variantNote: 'Use a V-grip handle at a seated cable-row station with a foot platform.' },
        { sourceName: 'Barbell curl', libraryId: 'movekit:barbell-curl', sets: 3, reps: { min: 10, max: 12 } },
        { sourceName: 'Barbell skullcrusher', libraryId: 'movekit:barbell-skullcrusher', sets: 3, reps: { min: 10, max: 12 } },
      ],
    },
    {
      id: 'lower-b', name: 'Lower B · Hypertrophy',
      description: 'Leg presses, hip hinges, prone leg curls and seated calf raises.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Machine leg press', libraryId: 'movekit:machine-leg-press', sets: 5, reps: { min: 10, max: 12 } },
        { sourceName: 'Barbell Romanian deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 3, reps: null,
          variantNote: 'Hinge at the hips with a slight knee bend and keep the barbell close to the legs.' },
        { sourceName: 'Lying machine leg curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Seated dumbbell calf raise', libraryId: 'movekit:seated-calf-raise', sets: 3, reps: { min: 15, max: 20 },
          variantNote: 'Sit on a sturdy box with a dumbbell on the working thigh. Complete 15–20 repetitions per side before logging one set.' },
      ],
    },
    {
      id: 'upper-c', name: 'Upper C · Hypertrophy',
      description: 'Seated dumbbell presses, pulldowns, machine chest presses and shoulder and arm accessories.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Seated dumbbell overhead press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 5, reps: { min: 10, max: 12 } },
        { sourceName: 'Cable lat pulldown', libraryId: 'movekit:lat-pulldown', sets: 4, reps: { min: 12, max: 15 } },
        { sourceName: 'Machine chest press', libraryId: 'movekit:machine-chest-press', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Dumbbell curl', libraryId: 'movekit:dumbbell-curl', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Dumbbell lateral raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Rope triceps pushdown', libraryId: 'movekit:cable-rope-pushdown', sets: 3, reps: { min: 12, max: 15 } },
      ],
    },
    {
      id: 'lower-c', name: 'Lower C · Hypertrophy',
      description: 'Barbell hip thrusts, bench reverse hyperextensions, leg extensions and standing calf raises.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Barbell hip thrust', libraryId: 'movekit:barbell-hip-thrust', sets: 5, reps: { min: 8, max: 10 } },
        { sourceName: 'Bench reverse hyperextension', libraryId: 'movekit:reverse-hyperextension', sets: 3, reps: { min: 12, max: 15 },
          variantNote: 'Grip a stable flat bench and lift the legs without arching the lower back.' },
        { sourceName: 'Machine leg extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Standing machine calf raise', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 12, max: 15 } },
      ],
    },
  ],
};
