import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from '@/components/workouts/WorkoutMuscleImage';

/** The saved exercise supplies both images; adding a badge never rewrites history. */
export function WorkoutExerciseThumbnail({ exercise, width, height, contentFit = 'contain' }: {
  exercise: WorkoutExercise;
  width: number;
  height: number;
  contentFit?: 'contain' | 'cover';
}) {
  const s = useThemedStyles(styles);
  const badgeSize = Math.min(48, Math.max(28, Math.round(Math.min(width, height) * 0.3)));
  const inset = badgeSize < 40 ? 3 : 6;
  return <View style={[s.exerciseThumb, { width, height }]}>
    <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} exercise={exercise}
      width={width} height={height} contentFit={contentFit} decorative />
    <View pointerEvents="none" style={[s.muscleInset, { right: inset, bottom: inset }]}>
      <WorkoutMuscleImage muscle={exercise.muscle || 'Full body'} size={badgeSize} useMoveKitMedia={false} decorative />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  exerciseThumb: { alignSelf: 'center', position: 'relative' },
  muscleInset: { position: 'absolute', borderRadius: 18, backgroundColor: Colors.surface },
});
