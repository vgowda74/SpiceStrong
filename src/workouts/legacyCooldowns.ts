import type { MovementTag } from './preferences';

export interface LegacyCooldownExerciseTemplate {
  id: string; name: string; muscle: string; equipment: 'Bodyweight'; description: string;
  stage: 'cooldown'; movementTags: readonly MovementTag[];
}

export const LEGACY_COOLDOWN_EXERCISE_TEMPLATES: readonly LegacyCooldownExerciseTemplate[] = [
  { id: 'cooldown-slow-walk', name: 'Slow walking cooldown', muscle: 'Full body', equipment: 'Bodyweight', stage: 'cooldown',
    movementTags: ['balance'], description: 'Walk at an easy pace and gradually slow down while letting your breathing settle.' },
  { id: 'cooldown-relaxed-breathing', name: 'Relaxed standing breathing', muscle: 'Full body', equipment: 'Bodyweight', stage: 'cooldown',
    movementTags: [], description: 'Stand comfortably with shoulders relaxed and breathe slowly without holding your breath.' },
  { id: 'cooldown-shoulder-rolls', name: 'Gentle shoulder rolls', muscle: 'Shoulders', equipment: 'Bodyweight', stage: 'cooldown',
    movementTags: [], description: 'With arms resting at your sides, slowly roll your shoulders backward without forcing the movement.' },
  { id: 'cooldown-cross-body-shoulder', name: 'Cross-body shoulder stretch', muscle: 'Shoulders', equipment: 'Bodyweight', stage: 'cooldown',
    movementTags: [], description: 'Bring one arm across your chest and gently support it with the other arm; repeat on the other side.' },
  { id: 'cooldown-calf-stretch', name: 'Standing calf stretch', muscle: 'Calves', equipment: 'Bodyweight', stage: 'cooldown',
    movementTags: ['knee_bend', 'balance', 'wrist_load'], description: 'Place hands on a wall, step one foot back with heel down and gently lean forward; repeat on both sides.' },
  { id: 'cooldown-quad-stretch', name: 'Standing quadriceps stretch', muscle: 'Quads', equipment: 'Bodyweight', stage: 'cooldown',
    movementTags: ['balance', 'knee_bend', 'wrist_load'], description: 'Near stable support, bend one knee and gently bring that heel toward your hip; repeat on both sides.' },
  { id: 'cooldown-hamstring-stretch', name: 'Standing hamstring stretch', muscle: 'Hamstrings', equipment: 'Bodyweight', stage: 'cooldown',
    movementTags: ['balance', 'hip_hinge', 'knee_bend'], description: 'Place one heel forward, soften the other knee and hinge gently at the hips; repeat on both sides.' },
  { id: 'cooldown-figure-four', name: 'Lying figure-four stretch', muscle: 'Glutes', equipment: 'Bodyweight', stage: 'cooldown',
    movementTags: ['floor', 'knee_bend'], description: 'Lie on your back, cross one ankle over the opposite thigh and gently draw that thigh toward you; switch sides.' },
];
