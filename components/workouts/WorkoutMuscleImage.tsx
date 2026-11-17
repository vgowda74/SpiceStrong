import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { WORKOUT_MUSCLE_IMAGES, workoutMuscleImageKey } from '@/src/workouts/muscleImages';

export type WorkoutMuscleImageProps = {
  muscle: string;
  size?: number;
  decorative?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Shared exercise-model picture with an inset blue anatomy badge. */
export function WorkoutMuscleImage({ muscle, size = 112, decorative = false, style }: WorkoutMuscleImageProps) {
  const s = useThemedStyles(styles);
  const key = workoutMuscleImageKey(muscle);
  return <View accessible={!decorative} accessibilityRole={decorative ? undefined : 'image'}
    accessibilityLabel={decorative ? undefined : `${key.replace(/_/g, ' ')} exercise category illustration with a muscle diagram`}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    style={[s.frame, { width: size, height: size }, style]}>
    <Image source={WORKOUT_MUSCLE_IMAGES[key]} style={StyleSheet.absoluteFill} contentFit="contain" accessible={false} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { flexShrink: 0, borderWidth: 1, borderColor: Colors.border, borderRadius: 18,
    overflow: 'hidden', backgroundColor: Colors.surfaceLight },
});
