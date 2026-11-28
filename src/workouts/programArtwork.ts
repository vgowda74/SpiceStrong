import { getWorkoutProgram } from './programs';

const PROGRAM_COVERS: Readonly<Partial<Record<string, { source: number; background: string }>>> = {
  'beginner-push-pull-legs-gym': { source: require('@/assets/images/workout-programs/push-pull-legs-v1.png'), background: '#382013' },
  'intermediate-full-body-gym': { source: require('@/assets/images/workout-programs/intermediate-full-body-blue-v2.png'), background: '#061431' },
  'intermediate-push-pull-legs-gym': { source: require('@/assets/images/workout-programs/intermediate-push-pull-legs-violet-v1.png'), background: '#26072F' },
  'beginner-full-body-home': { source: require('@/assets/images/workout-programs/beginner-full-body-home-green-v1.png'), background: '#073C1B' },
  'beginner-full-body-dumbbells-home': { source: require('@/assets/images/workout-programs/beginner-full-body-dumbbells-ivory-v1.png'), background: '#F5E9D9' },
  'beginner-upper-lower-dumbbells-home': { source: require('@/assets/images/workout-programs/beginner-upper-lower-dumbbells-gold-v1.png'), background: '#F6B900' },
  'beginner-push-pull-legs-dumbbells-home': { source: require('@/assets/images/workout-programs/beginner-push-pull-legs-dumbbells-aqua-v1.png'), background: '#00DEE5' },
  'beginner-full-body-gym': { source: require('@/assets/images/workout-programs/beginner-full-body-gym-rose-v1.png'), background: '#F655AF' },
  'beginner-upper-lower-gym': { source: require('@/assets/images/workout-programs/beginner-upper-lower-gym-graphite-v1.png'), background: '#242A2F' },
  'intermediate-full-body-dumbbells-home': { source: require('@/assets/images/workout-programs/intermediate-full-body-dumbbells-pearl-v1.png'), background: '#EAF1FC' },
  'intermediate-push-pull-legs-home': { source: require('@/assets/images/workout-programs/intermediate-push-pull-legs-home-mint-v1.png'), background: '#B8E9D8' },
  'intermediate-full-body-home': { source: require('@/assets/images/workout-programs/intermediate-full-body-home-terracotta-v1.png'), background: '#D1815F' },
  'intermediate-push-pull-legs-dumbbells-home': { source: require('@/assets/images/workout-programs/intermediate-push-pull-legs-dumbbells-petrol-v1.png'), background: '#003A45' },
  'intermediate-upper-lower-gym': { source: require('@/assets/images/workout-programs/intermediate-upper-lower-gym-ice-v1.png'), background: '#A2EFF5' },
  'four-day-phul-gym': { source: require('@/assets/images/workout-programs/four-day-phul-gym-orange-v1.png'), background: '#FF7E12' },
  'advanced-full-body-home': { source: require('@/assets/images/workout-programs/advanced-full-body-home-v1.png'), background: '#660B1D' },
  'advanced-full-body-dumbbells-home': { source: require('@/assets/images/workout-programs/advanced-full-body-dumbbells-home-v1.png'), background: '#061849' },
  'advanced-upper-lower-dumbbells-home': { source: require('@/assets/images/workout-programs/advanced-upper-lower-dumbbells-home-v1.png'), background: '#063B2B' },
  'advanced-push-pull-legs-dumbbells-home': { source: require('@/assets/images/workout-programs/advanced-push-pull-legs-dumbbells-home-v1.png'), background: '#482314' },
  'advanced-full-body-gym': { source: require('@/assets/images/workout-programs/advanced-full-body-gym-v1.png'), background: '#510719' },
  'advanced-push-pull-legs-gym': { source: require('@/assets/images/workout-programs/advanced-push-pull-legs-gym-v1.png'), background: '#023A4D' },
  'advanced-upper-lower-gym': { source: require('@/assets/images/workout-programs/advanced-upper-lower-gym-v1.png'), background: '#29083E' },
  'six-day-phul-gym': { source: require('@/assets/images/workout-programs/six-day-phul-gym-v1.png'), background: '#051333' },
};

export type WorkoutProgramArtwork = { kind: 'cover'; source: number; background: string }
  | { kind: 'title'; title: string };

/** Match package cards, independent of edits to any saved routine's exercises. */
export function getWorkoutProgramArtwork(programId: string | undefined | null): WorkoutProgramArtwork | undefined {
  const program = getWorkoutProgram(programId);
  if (!program) return undefined;
  const cover = PROGRAM_COVERS[program.id];
  if (cover) return { kind: 'cover', ...cover };
  return { kind: 'title', title: program.name };
}
