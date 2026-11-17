import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { formatSet } from '@/src/workouts/domain';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';
import { EXERCISE_INSTRUCTIONS, EXERCISE_TEMPLATES } from '@/src/workouts/exercises';

export function WorkoutExerciseHeading({ exercise, number, onSwap, onEdit, onComplete, isComplete = false, showSetDetails = false, editDisabled = false, disabled = false }: {
  exercise: WorkoutExercise; number?: number; onSwap?: () => void; onEdit?: () => void; onComplete?: () => void; isComplete?: boolean; showSetDetails?: boolean; editDisabled?: boolean; disabled?: boolean;
}) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const template = EXERCISE_TEMPLATES.find(item => item.id === exercise.libraryId
    || item.name.toLowerCase() === exercise.name.trim().toLowerCase());
  // Saved/manual plans may omit libraryId or use a named equipment variation.
  const imageIdentity = `${exercise.libraryId ?? ''} ${exercise.name}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const hasGobletSquatSample = /\bgoblet\b/.test(imageIdentity) && /\bsquat\b/.test(imageIdentity);
  const instruction = template ? EXERCISE_INSTRUCTIONS[template.id] : exercise.description.trim();
  return <View style={s.row}>
    <View style={s.name}>
      <Text accessibilityRole="header" style={s.title}>{number === undefined ? '' : `${number}. `}{exercise.name || 'New exercise'}</Text>
      <Text style={s.muscle}>Muscle group: {exercise.muscle || 'Not selected'}</Text>
      {!!instruction && <Text style={s.instruction}>{instruction}</Text>}
      {showSetDetails && <View style={s.setDetails}>
        <Text style={s.details}>{exercise.equipment} · {exercise.sets.length} sets</Text>
        <Text style={s.details}>{exercise.sets.map(formatSet).join('\n')}</Text>
      </View>}
    </View>
    <View style={[s.controls, !!onComplete && s.completionControls]}>
      {hasGobletSquatSample ? <Image
        source={require('@/assets/images/workouts/goblet-squat-sample.png')}
        style={s.exerciseSample} contentFit="contain"
        accessibilityLabel="AI illustration of a goblet squat with quadriceps highlighted"
      /> : <WorkoutMuscleImage muscle={exercise.muscle} size={56} decorative />}
      {onSwap && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Swap ${exercise.name || 'exercise'}`}
        accessibilityHint="Choose another exercise for the same muscle group."
        accessibilityState={{ disabled }} disabled={disabled} onPress={onSwap} style={[s.swap, disabled && s.disabled]}>
        <Ionicons accessible={false} name="swap-horizontal" size={22} color={color(Colors.primaryLight)} />
        <Text style={s.swapLabel}>Swap</Text>
      </TouchableOpacity>}
      {onEdit && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${exercise.name || 'exercise'}`}
        accessibilityState={{ disabled: editDisabled }} disabled={editDisabled} onPress={onEdit}
        style={[s.swap, editDisabled && s.disabled]}>
        <Ionicons accessible={false} name="create-outline" size={22} color={color(Colors.primaryLight)} />
        <Text style={s.swapLabel}>Edit</Text>
      </TouchableOpacity>}
      {onComplete && <TouchableOpacity accessibilityRole="button"
        accessibilityLabel={`${isComplete ? 'Review completed' : 'Complete'} ${exercise.name}`}
        accessibilityState={{ disabled }} disabled={disabled} onPress={onComplete}
        style={[s.swap, s.completeButton, disabled && s.disabled]}>
        <Ionicons accessible={false} name={isComplete ? 'checkmark-circle' : 'checkmark-circle-outline'} size={24} color={color(isComplete ? Colors.success : Colors.primaryLight)} />
        <Text style={s.swapLabel}>{isComplete ? 'Recorded' : 'Completed'}</Text>
      </TouchableOpacity>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  exerciseSample: { width: 112, height: 112, borderRadius: 18 },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 118, gap: 4 },
  title: { color: Colors.text, fontSize: 22, fontWeight: '700' },
  muscle: { color: Colors.textSecondary, fontSize: 12, lineHeight: 18 },
  setDetails: { marginTop: 4, gap: 4 },
  details: { color: Colors.textSecondary, fontSize: 13, lineHeight: 20 },
  instruction: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  controls: { flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'flex-start', gap: 8, flexShrink: 0 },
  completionControls: { justifyContent: 'space-between' },
  completeButton: { minWidth: 80 },
  swap: { minHeight: 56, minWidth: 56, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight,
    borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6, gap: 2 },
  swapLabel: { color: Colors.text, fontSize: 11, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
