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
  exercise?: Pick<WorkoutExercise, 'name' | 'equipment' | 'libraryId'> & { imageUri?: string };
  size?: number;
  width?: number;
  height?: number;
  contentFit?: 'contain' | 'cover';
  decorative?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Shared exercise-model picture with an inset blue anatomy badge. */
export function WorkoutMuscleImage({ muscle, exercise, size = 112, width, height, contentFit = 'contain', decorative = false, style }: WorkoutMuscleImageProps) {
  const s = useThemedStyles(styles);
  const key = workoutMuscleImageKey(muscle);
  const source = exercise?.imageUri ? { uri: exercise.imageUri } : exercise ? workoutExerciseImage(exercise) : undefined;
  const frameWidth = width ?? size;
  const frameHeight = height ?? size;
  // Keep the focus diagram legible without letting it obscure the exercise photo.
  const badgeSize = Math.min(Math.min(frameWidth, frameHeight) / 2, 72);
  return <View accessible={!decorative} accessibilityRole={decorative ? undefined : 'image'}
    accessibilityLabel={decorative ? undefined : source ? `${exercise!.name} image with a muscle diagram` : `${key.replace(/_/g, ' ')} muscle diagram`}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    style={[s.frame, { width: frameWidth, height: frameHeight }, style]}>
    {source ? <><Image key={`${exercise!.libraryId ?? exercise!.name}:${exercise!.equipment}`} source={source} style={StyleSheet.absoluteFill} contentFit={contentFit} accessible={false} />
      <View pointerEvents="none" style={[s.muscleBadge, { width: badgeSize, height: badgeSize, borderRadius: badgeSize / 5 }]}>
        <MuscleFocusIcon muscle={key} selected accent="#355CFF" size={badgeSize} />
      </View></>
      : <MuscleFocusIcon muscle={key} selected accent="#355CFF" size={Math.min(frameWidth, frameHeight)} />}
  </View>;
}

const styles = StyleSheet.create({
  muscleBadge: { position: 'absolute', right: 8, top: 8, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  frame: { flexShrink: 0, borderWidth: 1, borderColor: Colors.border, borderRadius: 18,
    overflow: 'hidden', backgroundColor: Colors.surfaceLight },
});
