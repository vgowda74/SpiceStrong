import React, { useState } from 'react';
import { Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutExerciseThumbnail } from './WorkoutExerciseThumbnail';
import { Colors } from '@/src/theme';
import { useAppThemeColor } from '@/src/theme/AppTheme';

/** Display-only when no action is supplied, including the onboarding preview. */
export function WorkoutExerciseGrid({ exercises, onPress, disabled = false }: {
  exercises: readonly WorkoutExercise[]; onPress?: (exercise: WorkoutExercise) => void; disabled?: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const [available, setAvailable] = useState(Math.max(0, width - 32));
  const color = useAppThemeColor();
  const columns = fontScale > 1.8 || available < 260 ? 1 : 2;
  const imageSize = Math.max(40, Math.floor(available / columns) - 14);
  const [targetBadgeHeight, setTargetBadgeHeight] = useState(28);
  const artworkHeight = Math.max(40, imageSize - targetBadgeHeight - 12);
  return <View onLayout={event => setAvailable(event.nativeEvent.layout.width)}
    style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
    {exercises.map((exercise, index) => {
      const first = exercise.sets[0];
      const uniform = exercise.sets.every(set => set.reps === first?.reps && set.seconds === first?.seconds);
      const target = uniform && first ? first.seconds != null ? `${first.seconds} sec` : first.reps != null ? `${first.reps} reps` : '' : 'Targets vary';
      const content = <>
        <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6,
          paddingVertical: 8, backgroundColor: color(Colors.primary) }}>
          <View style={{ width: 30 * Math.max(1, fontScale), height: 30 * Math.max(1, fontScale),
            borderRadius: 15 * Math.max(1, fontScale), borderWidth: 2, borderColor: '#FFFFFF',
            alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '900' }}>{index + 1}</Text>
          </View>
          <Text numberOfLines={2} style={{ flex: 1, color: '#FFFFFF', fontSize: 14, lineHeight: 19,
            minHeight: 38 * Math.max(1, fontScale), fontWeight: '800', textAlignVertical: 'center' }}>{exercise.name}</Text>
        </View>
        <View style={{ alignSelf: 'center', position: 'relative', width: imageSize, height: imageSize }}>
          <WorkoutExerciseThumbnail exercise={exercise} width={imageSize} height={artworkHeight} contentFit="contain" fillPoster />
          <View pointerEvents="none" onLayout={event => {
            const height = Math.ceil(event.nativeEvent.layout.height);
            setTargetBadgeHeight(previous => Math.max(previous, height));
          }} style={{ position: 'absolute', left: 4, right: 4, bottom: 4,
            paddingHorizontal: 5, paddingVertical: 5, backgroundColor: color(Colors.primary), borderRadius: 12 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800', textAlign: 'center' }}>{exercise.sets.length} sets{target ? ` · ${target}` : ''}</Text>
          </View>
        </View>
      </>;
      const style = { flex: 1, padding: 2, paddingBottom: 8, gap: 6, borderWidth: 1, borderColor: color(Colors.border), backgroundColor: color(Colors.surface) };
      return <View key={exercise.id} style={{ width: `${100 / columns}%`, padding: 4 }}>
        {onPress ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${exercise.name} details`}
          disabled={disabled} onPress={() => onPress(exercise)} style={style}>{content}</TouchableOpacity>
          : <View style={style}>{content}</View>}
      </View>;
    })}
  </View>;
}
