import React, { useState } from 'react';
import { Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutExerciseThumbnail } from './WorkoutExerciseThumbnail';
import { Colors } from '@/src/theme';
import { useAppThemeColor } from '@/src/theme/AppTheme';
import { Ionicons } from '@expo/vector-icons';

/** Display-only when no action is supplied, including the onboarding preview. */
export function WorkoutExerciseGrid({ exercises, onPress, onInfo, onEdit, onSwap, swapDisabled = false, disabled = false }: {
  exercises: readonly WorkoutExercise[]; onPress?: (exercise: WorkoutExercise) => void; disabled?: boolean;
  onInfo?: (exercise: WorkoutExercise) => void; onEdit?: (exercise: WorkoutExercise) => void;
  onSwap?: (exercise: WorkoutExercise) => void; swapDisabled?: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const [available, setAvailable] = useState(Math.max(0, width - 32));
  const color = useAppThemeColor();
  const columns = fontScale > 1.8 || available < 260 ? 1 : 2;
  const imageSize = Math.max(40, Math.floor(available / columns) - 14);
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
        <View style={{ alignSelf: 'center', position: 'relative', width: imageSize, height: imageSize, overflow: 'hidden' }}>
          <WorkoutExerciseThumbnail exercise={exercise} width={imageSize} height={imageSize} contentFit="contain"
            fillPoster musclePosition="top-right" artworkOffsetY={-18}
            onPress={onInfo && !disabled ? () => onInfo(exercise) : undefined} />
          <View style={{ position: 'absolute', left: 4, right: 4, bottom: 4, gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            {onSwap && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Swap ${exercise.name}`}
              disabled={disabled || swapDisabled} onPress={() => onSwap(exercise)}
              style={{ minWidth: 40, minHeight: 44, padding: 3, borderRadius: 6, alignItems: 'center', justifyContent: 'center',
                backgroundColor: color(Colors.surface), borderWidth: 1, borderColor: color(Colors.primary), opacity: disabled || swapDisabled ? 0.4 : 1 }}>
              <Ionicons name="swap-horizontal" size={18} color={color(Colors.primary)} />
              <Text style={{ fontSize: 10, fontWeight: '700', color: color(Colors.text) }}>Swap</Text>
            </TouchableOpacity>}
            {onEdit && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${exercise.name}`}
              disabled={disabled} onPress={() => onEdit(exercise)}
              style={{ marginLeft: 'auto', minWidth: 40, minHeight: 44, padding: 3, borderRadius: 6, alignItems: 'center', justifyContent: 'center',
                backgroundColor: color(Colors.surface), borderWidth: 1, borderColor: color(Colors.primary), opacity: disabled ? 0.4 : 1 }}>
              <Ionicons name="pencil-outline" size={18} color={color(Colors.primary)} />
              <Text style={{ fontSize: 10, fontWeight: '700', color: color(Colors.text) }}>Edit</Text>
            </TouchableOpacity>}
            </View>
            <View pointerEvents="none" style={{ alignSelf: 'stretch', paddingHorizontal: 5, paddingVertical: 5, backgroundColor: '#C62828', borderRadius: 12 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800', textAlign: 'center' }}>{exercise.sets.length} sets{target ? ` · ${target}` : ''}</Text>
            </View>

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
