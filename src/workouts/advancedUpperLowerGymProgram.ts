import type { WorkoutProgramDefinition } from './programs';

export const ADVANCED_UPPER_LOWER_GYM_PROGRAM: WorkoutProgramDefinition = {
  id: 'advanced-upper-lower-gym', name: 'Advanced Upper/Lower · Gym',
  description: 'Six advanced gym routines alternating three upper-body and three lower-body sessions.',
  level: 'advanced', location: 'gym', goal: 'Gain muscle',
  additionalEquipment: ['Squat Rack', 'Weight Plate'],
  equipmentNotes: [
    'A barbell and squat rack, a bench press station with uprights and supports, dumbbells, and an adjustable back-supported bench for incline and seated presses.',
    'A fixed pull-up bar; cable stations with a pulldown bar and thigh pad, low-pulley curl bar, rope and low-to-high fly handles.',
    'Leg press, prone leg curl, leg extension, chest press and shoulder-loaded standing calf machines.',
    'Nordic curls use a loaded barbell ankle anchor. Hip thrusts and reverse hyperextensions use a stable flat bench; seated calf raises use a dumbbell and sturdy box.',
  ],
  notes: ['Choose a separate training day for each routine, alternating Upper A, Lower A, Upper B, Lower B, Upper C and Lower C.'],
  routines: [
    {
      id: 'upper-a', name: 'Upper A', description: 'Bench presses, rows, shrugs, low cable flies and lateral raises.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Barbell Bench Press', libraryId: 'movekit:barbell-bench-press', sets: 6, reps: { min: 5, max: 20 } },
        { sourceName: 'Barbell Bent Over Row - Overhand', libraryId: 'movekit:barbell-bent-over-row-overhand', sets: 4, reps: { min: 8, max: 10 } },
        { sourceName: 'Dumbbell Shrug', libraryId: 'movekit:dumbbell-shrug', sets: 4, reps: { min: 10, max: 12 } },
        { sourceName: 'Cable Low-to-High Fly', libraryId: 'movekit:cable-low-to-high-fly', sets: 4, reps: { min: 12, max: 15 } },
        { sourceName: 'Dumbbell Lateral Raise', libraryId: 'movekit:dumbbell-lateral-raise', sets: 3, reps: { min: 15, max: 20 } },
      ],
    },
    {
      id: 'lower-a', name: 'Lower A', description: 'Squats, leg presses, prone leg curls and standing calves.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Barbell Squat', libraryId: 'movekit:barbell-squat', sets: 5, reps: { min: 5, max: 20 } },
        { sourceName: 'Machine Leg Press', libraryId: 'movekit:machine-leg-press', sets: 3, reps: { min: 10, max: 12 } },
        { sourceName: 'Lying Leg Curl', libraryId: 'movekit:lying-leg-curl', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Standing Calf Raise (Machine)', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 12, max: 15 } },
      ],
    },
    {
      id: 'upper-b', name: 'Upper B', description: 'Pull-ups, incline presses, upright rows, cable curls and face pulls.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Pull Ups', libraryId: 'movekit:pull-ups', sets: 4, reps: null },
        { sourceName: 'Dumbbell Incline Bench Press', libraryId: 'movekit:dumbbell-incline-bench-press', sets: 4, reps: { min: 10, max: 12 } },
        { sourceName: 'Barbell Upright Row', libraryId: 'movekit:barbell-upright-row', sets: 4, reps: { min: 12, max: 15 } },
        { sourceName: 'Cable Bar Curl', libraryId: 'movekit:cable-bar-curl', sets: 3, reps: { min: 15, max: 20 } },
        { sourceName: 'Cable Rope Face Pulls', libraryId: 'movekit:machine-face-pulls', sets: 3, reps: { min: 15, max: 20 } },
      ],
    },
    {
      id: 'lower-b', name: 'Lower B', description: 'Romanian deadlifts, anchored Nordic curls, leg extensions and seated calves.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Barbell Romanian Deadlift', libraryId: 'movekit:barbell-romanian-deadlift', sets: 5, reps: { min: 8, max: 10 } },
        { sourceName: 'Nordic Hamstring Curl', libraryId: 'movekit:nordic-hamstring-curl', sets: 4, reps: null,
          variantNote: 'Anchor the ankles under the loaded barbell shown in the demo.' },
        { sourceName: 'Machine Leg Extension', libraryId: 'movekit:machine-leg-extension', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Seated Calf Raise', libraryId: 'movekit:seated-calf-raise', sets: 3, reps: { min: 15, max: 20 },
          variantNote: 'Sit on a sturdy box with a dumbbell on the working thigh. Complete 15–20 repetitions per side before logging one set.' },
      ],
    },
    {
      id: 'upper-c', name: 'Upper C', description: 'Seated shoulder presses, pulldowns, chest presses, curls and rope pushdowns.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Dumbbell Seated Overhead Press', libraryId: 'movekit:dumbbell-seated-overhead-press', sets: 5, reps: { min: 10, max: 12 } },
        { sourceName: 'Lat Pulldown', libraryId: 'movekit:lat-pulldown', sets: 4, reps: { min: 12, max: 15 } },
        { sourceName: 'Machine Chest Press', libraryId: 'movekit:machine-chest-press', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Barbell Curl', libraryId: 'movekit:barbell-curl', sets: 3, reps: { min: 12, max: 15 } },
        { sourceName: 'Cable Rope Pushdown', libraryId: 'movekit:cable-rope-pushdown', sets: 3, reps: { min: 12, max: 15 } },
      ],
    },
    {
      id: 'lower-c', name: 'Lower C', description: 'Hip thrusts, bench-supported reverse hyperextensions, reverse lunges and standing calves.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Barbell Hip Thrust', libraryId: 'movekit:barbell-hip-thrust', sets: 5, reps: { min: 8, max: 10 } },
        { sourceName: 'Reverse Hyperextension', libraryId: 'movekit:reverse-hyperextension', sets: 3, reps: { min: 12, max: 15 },
          variantNote: 'Lie face down on a stable flat bench and grip its frame. Lift the thighs only into line with the torso.' },
        { sourceName: 'Dumbbell Rear Lunge', libraryId: 'movekit:dumbbell-reverse-lunge', sets: 3, reps: { min: 24, max: 30 },
          variantNote: 'Complete 12–15 repetitions per leg (24–30 total) before logging one set. Finish one side before switching.' },
        { sourceName: 'Standing Calf Raise (Machine)', libraryId: 'movekit:standing-calf-raise-machine', sets: 3, reps: { min: 15, max: 20 } },
      ],
    },
  ],
};
