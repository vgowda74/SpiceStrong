import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { workoutMuscleImageKey } from '@/src/workouts/muscleImages';
import { workoutExerciseImage } from '@/src/workouts/exerciseImages';
import type { WorkoutExercise } from '@/src/workouts/types';
import { MuscleFocusIcon } from './MuscleFocusIcon';

export type WorkoutMuscleImageProps = {
  muscle: string;
  exercise?: WorkoutExercise;
  size?: number;
  decorative?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Shared exercise-model picture with an inset blue anatomy badge. */
export function WorkoutMuscleImage({ muscle, exercise, size = 112, decorative = false, style }: WorkoutMuscleImageProps) {
  const s = useThemedStyles(styles);
  const key = workoutMuscleImageKey(muscle);
  const source = exercise ? workoutExerciseImage(exercise) : undefined;
  return <View accessible={!decorative} accessibilityRole={decorative ? undefined : 'image'}
    accessibilityLabel={decorative ? undefined : source ? `${exercise!.name} illustration with a muscle diagram` : `${key.replace(/_/g, ' ')} muscle diagram`}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    style={[s.frame, { width: size, height: size }, style]}>
    {source ? <Image key={`${exercise!.libraryId ?? exercise!.name}:${exercise!.equipment}`} source={source} style={StyleSheet.absoluteFill} contentFit="contain" accessible={false} />
      : <MuscleFocusIcon muscle={key} selected accent="#355CFF" size={size} />}
  </View>;
}

const styles = StyleSheet.create({
  frame: { flexShrink: 0, borderWidth: 1, borderColor: Colors.border, borderRadius: 18,
    overflow: 'hidden', backgroundColor: Colors.surfaceLight },
});
