import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';

/** The saved exercise supplies both images; adding a badge never rewrites history. */
export function WorkoutExerciseThumbnail({ exercise, width, height, contentFit = 'contain', fillPoster = false, musclePosition = 'bottom-right', artworkOffsetY = 0, onPress }: {
  exercise: WorkoutExercise;
  width: number;
  height: number;
  contentFit?: 'contain' | 'cover';
  fillPoster?: boolean;
  musclePosition?: 'bottom-right' | 'top-right';
  artworkOffsetY?: number;
  onPress?: () => void;
}) {
  const s = useThemedStyles(styles);
  const badgeSize = Math.min(48, Math.max(28, Math.round(Math.min(width, height) * 0.3)));
  const inset = badgeSize < 40 ? 3 : 6;
  const content = <>
    <View style={{ transform: [{ translateY: artworkOffsetY }] }}>
      <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise}
        width={width} height={height} contentFit={contentFit} fillPoster={fillPoster} decorative />
    </View>
    <View pointerEvents="none" style={[s.muscleInset, { right: inset },
      musclePosition === 'top-right' ? { top: inset } : { bottom: inset }]}>
      <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} size={badgeSize} useMoveKitMedia={false} decorative />
    </View>
  </>;
  return onPress ? <TouchableOpacity accessibilityRole="button"
    accessibilityLabel={`View exercise information for ${exercise.name}. ${exercise.muscle || 'Full body'} muscle group.`}
    accessibilityHint="Opens exercise instructions and a demonstration when available."
    onPress={onPress} activeOpacity={0.8} style={[s.exerciseThumb, { width, height }]}>
    {content}
  </TouchableOpacity> : <View style={[s.exerciseThumb, { width, height }]}>{content}</View>;
}

const styles = StyleSheet.create({
  exerciseThumb: { alignSelf: 'center', position: 'relative' },
  muscleInset: { position: 'absolute', borderRadius: 18, backgroundColor: Colors.surface },
});
