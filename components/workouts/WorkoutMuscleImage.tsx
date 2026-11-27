import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { workoutMuscleImageKey } from '@/src/workouts/muscleImages';
import { workoutExerciseImage } from '@/src/workouts/exerciseImages';
import { getMoveKitPilotMedia } from '@/src/workouts/moveKitPilot';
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
  useMoveKitPilot?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Existing exercise imagery, with one isolated MoveKit bench-press poster pilot. */
export function WorkoutMuscleImage({ muscle, exercise, size = 112, width, height, contentFit = 'contain', decorative = false, useMoveKitPilot = true, style }: WorkoutMuscleImageProps) {
  const s = useThemedStyles(styles);
  const key = workoutMuscleImageKey(muscle);
  const demo = useMoveKitPilot && exercise ? getMoveKitPilotMedia(exercise) : undefined;
  const source = demo?.poster ?? (exercise?.imageUri ? { uri: exercise.imageUri } : exercise ? workoutExerciseImage(exercise) : undefined);
  const frameWidth = width ?? size;
  const frameHeight = height ?? size;
  return <View accessible={!decorative} accessibilityRole={decorative ? undefined : 'image'}
    accessibilityLabel={decorative ? undefined : demo ? `${demo.name} MoveKit demonstration poster`
      : source ? `${exercise!.name} exercise image` : `${key.replace(/_/g, ' ')} muscle diagram`}
    accessibilityElementsHidden={decorative} importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    style={[s.frame, { width: frameWidth, height: frameHeight }, demo && { backgroundColor: demo.backgroundColor }, style]}>
    {source ? <Image key={`${demo?.slug ?? exercise!.libraryId ?? exercise!.name}:${exercise!.equipment}`} source={source} cachePolicy="memory-disk" style={StyleSheet.absoluteFill} contentFit={demo ? 'contain' : contentFit} accessible={false} />
      : <MuscleFocusIcon muscle={key} selected accent="#355CFF" size={Math.min(frameWidth, frameHeight)} />}
  </View>;
}

const styles = StyleSheet.create({
  frame: { flexShrink: 0, borderWidth: 1, borderColor: Colors.border, borderRadius: 18,
    overflow: 'hidden', backgroundColor: Colors.surfaceLight },
});
