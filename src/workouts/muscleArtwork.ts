import type { ImageSourcePropType } from 'react-native';
import type { MuscleFocusId } from './muscleFocus';

/** Original regional anatomy artwork; static imports keep every image available offline. */
const REGIONAL_MUSCLE_ARTWORK = {
  shoulders: require('@/assets/images/muscle-groups-v2/shoulders.png'),
  biceps: require('@/assets/images/muscle-groups-v2/biceps.png'),
  triceps: require('@/assets/images/muscle-groups-v2/triceps.png'),
  back: require('@/assets/images/muscle-groups-v2/back.png'),
  chest: require('@/assets/images/muscle-groups-v2/chest.png'),
  abs: require('@/assets/images/muscle-groups-v2/abs.png'),
  lower_back: require('@/assets/images/muscle-groups-v2/lower_back.png'),
  glutes: require('@/assets/images/muscle-groups-v2/glutes.png'),
  quads: require('@/assets/images/muscle-groups-v2/quads.png'),
  hamstrings: require('@/assets/images/muscle-groups-v2/hamstrings.png'),
  calves: require('@/assets/images/muscle-groups-v2/calves.png'),
  forearms: require('@/assets/images/muscle-groups-v2/forearms.png'),
  trapezius: require('@/assets/images/muscle-groups-v2/trapezius.png'),
  adductors: require('@/assets/images/muscle-groups-v2/adductors.png'),
  tibialis: require('@/assets/images/muscle-groups-v2/tibialis.png'),
  neck: require('@/assets/images/muscle-groups-v2/neck.png'),
} satisfies Record<MuscleFocusId, ImageSourcePropType>;

export function regionalMuscleArtwork(muscle: string): ImageSourcePropType | undefined {
  return Object.prototype.hasOwnProperty.call(REGIONAL_MUSCLE_ARTWORK, muscle)
    ? REGIONAL_MUSCLE_ARTWORK[muscle as MuscleFocusId]
    : undefined;
}
