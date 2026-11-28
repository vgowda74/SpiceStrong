import type { WorkoutProgramDefinition } from './programs';

/** User-approved floor-only adaptation; this is not the source timed circuit. */
export const ADVANCED_EQUIPMENT_FREE_PROGRAM: WorkoutProgramDefinition = {
  id: 'advanced-full-body-home',
  name: 'Advanced Full Body · Equipment Free',
  description: 'Three advanced home routines using standing and floor-based bodyweight exercises.',
  level: 'advanced', location: 'home', goal: 'Gain muscle',
  equipmentNotes: ['Floor space; an exercise mat is optional.'],
  notes: [
    'The strength exercises use editable repetition targets; the burpee set uses an editable timer.',
    'Complete both sides of unilateral exercises before logging one set.',
  ],
  routines: [
    {
      id: 'full-body-1', name: 'Full Body 1',
      description: 'Pike presses, floor back work, reverse lunges and single-leg hip hinges.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Pike Push-Up', libraryId: 'movekit:pike-push-up', sets: 4, reps: null },
        { sourceName: 'Prone Y-T Raises', libraryId: 'movekit:prone-y-t-raises', sets: 4, reps: null,
          variantNote: 'Lie face down and keep your trunk quiet. Count one Y-and-T cycle as one repetition.' },
        { sourceName: 'Bodyweight Reverse Lunge', libraryId: 'movekit:bodyweight-reverse-lunge', sets: 4, reps: null,
          variantNote: 'Complete the displayed repetitions per leg before logging one set.' },
        { sourceName: 'Single Legged Romanian Deadlifts', libraryId: 'movekit:single-legged-romanian-deadlifts', sets: 4, reps: null,
          variantNote: 'Use a soft knee and hinge from your hip. Complete the displayed repetitions per leg before logging one set.' },
      ],
    },
    {
      id: 'full-body-2', name: 'Full Body 2',
      description: 'Two-leg squats, floor push-ups, floor back work and single-leg glute bridges.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Bodyweight Squat', libraryId: 'movekit:bodyweight-squat', sets: 4, reps: null },
        { sourceName: 'Push Up', libraryId: 'movekit:push-up', sets: 4, reps: null },
        { sourceName: 'Prone Y-T Raises', libraryId: 'movekit:prone-y-t-raises', sets: 4, reps: null,
          variantNote: 'Lie face down and keep your trunk quiet. Count one Y-and-T cycle as one repetition.' },
        { sourceName: 'Single Leg Glute Bridge', libraryId: 'movekit:single-leg-glute-bridge', sets: 4, reps: null,
          variantNote: 'Complete the displayed repetitions per side before logging one set.' },
      ],
    },
    {
      id: 'full-body-3', name: 'Full Body 3',
      description: 'Floor back work, controlled push-ups, alternating lateral lunges and a timed burpee set.',
      warmup: { sets: 1, durationSeconds: null },
      exercises: [
        { sourceName: 'Prone Y-T Raises', libraryId: 'movekit:prone-y-t-raises', sets: 4, reps: null,
          variantNote: 'Lie face down and keep your trunk quiet. Count one Y-and-T cycle as one repetition.' },
        { sourceName: 'Push Up', libraryId: 'movekit:push-up', sets: 4, reps: null },
        { sourceName: 'Bodyweight Alternating Lateral Lunge', libraryId: 'movekit:bodyweight-alternating-lateral-lunge', sets: 4, reps: null,
          variantNote: 'Alternate sides evenly. The displayed target is the total number of alternating lunges.' },
        { sourceName: 'Burpee', libraryId: 'movekit:burpee', sets: 1, seconds: null },
      ],
    },
  ],
};
