import { Typography } from '@/src/theme/typography';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/src/theme';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';
import { EXERCISE_INSTRUCTIONS, EXERCISE_TEMPLATES } from '@/src/workouts/exercises';
import { getMoveKitPilotMedia } from '@/src/workouts/moveKitPilot';

function plannedSummary(exercise: WorkoutExercise): string {
  const { sets } = exercise;
  const range = (values: number[]) => {
    const low = Math.min(...values), high = Math.max(...values);
    return low === high ? String(low) : `${low}–${high}`;
  };
  const reps = sets.flatMap(set => set.reps === null ? [] : [set.reps]);
  const seconds = sets.flatMap(set => set.seconds === null ? [] : [set.seconds]);
  const weighted = sets.filter(set => set.weight !== null && set.weight > 0);
  const weightGroups = [...new Set(weighted.map(set => `${set.unit}|${set.basis}`))];
  const weights = weightGroups.map(group => {
    const matching = weighted.filter(set => `${set.unit}|${set.basis}` === group);
    const first = matching[0];
    return `${range(matching.map(set => set.weight!))} ${first.unit}${first.basis === 'per_hand' ? ' per hand' : first.basis === 'total' ? ' total' : ''}`;
  });
  return [exercise.equipment, `${sets.length} ${sets.length === 1 ? 'set' : 'sets'}`,
    reps.length ? `${range(reps)} reps` : '', seconds.length ? `${range(seconds)}s` : '',
    ...weights].filter(Boolean).join(' · ');
}

export function WorkoutExerciseHeading({ exercise, number, onSwap, onEdit, onComplete, isComplete = false, showSetDetails = false, editDisabled = false, disabled = false, anatomyOnly = false }: {
  exercise: WorkoutExercise; number?: number; onSwap?: () => void; onEdit?: () => void; onComplete?: () => void; isComplete?: boolean; showSetDetails?: boolean; editDisabled?: boolean; disabled?: boolean; anatomyOnly?: boolean;
}) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const template = EXERCISE_TEMPLATES.find(item => item.id === exercise.libraryId
    || item.name.toLowerCase() === exercise.name.trim().toLowerCase());
  const instruction = template ? EXERCISE_INSTRUCTIONS[template.id] : exercise.description.trim();
  return <View style={{ gap: 12 }}><View style={s.row}>
    <View style={s.name}>
      <Text accessibilityRole="header" style={s.title}>{number === undefined ? '' : `${number}. `}{exercise.name || 'New exercise'}</Text>
      <Text style={s.muscle}>Muscle group: {exercise.muscle || 'Not selected'}</Text>
      {!!instruction && <Text style={s.instruction}>{instruction}</Text>}
      {showSetDetails && <View style={s.setDetails}>
        <Text style={s.details}>{plannedSummary(exercise)}</Text>
      </View>}
    </View>
    <View style={[s.controls, !!onComplete && s.completionControls]}>
      <WorkoutMuscleImage muscle={exercise.muscle} exercise={anatomyOnly && !getMoveKitPilotMedia(exercise) ? undefined : exercise} size={112} decorative />
      {(onSwap || onEdit) && <View style={s.editActions}>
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
      </View>}

    </View>
  </View>
    {onComplete && <WorkoutCompletionControl exercise={exercise} isComplete={isComplete} disabled={disabled} onComplete={onComplete} />}
  </View>;
}

export function WorkoutCompletionControl({ exercise, isComplete, disabled = false, onComplete }: {
  exercise: WorkoutExercise; isComplete: boolean; disabled?: boolean; onComplete: () => void;
}) {
  const s = useThemedStyles(styles);
  const { theme } = useAppTheme();
  const completionColor = isComplete ? (theme === 'classic' ? '#86EFAC' : '#166534') : (theme === 'classic' ? '#FCA5A5' : '#B91C1C');
  return <TouchableOpacity accessibilityRole="checkbox"
    accessibilityLabel={`${isComplete ? 'Review saved completion for' : 'Record completion for'} ${exercise.name}`}
    accessibilityState={{ checked: isComplete, disabled }} disabled={disabled} onPress={onComplete}
    style={[s.swap, s.completeButton, { borderColor: completionColor }, disabled && s.disabled]}>
    <Ionicons accessible={false} name={isComplete ? 'checkbox' : 'square-outline'} size={24} color={completionColor} />
    <Text style={[s.swapLabel, { color: completionColor, fontSize: 15 }]}>{isComplete ? 'Saved' : 'Completed'}</Text>
  </TouchableOpacity>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 118, gap: 4 },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 22, fontWeight: '700' },
  muscle: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: Typography.caption, lineHeight: 18 },
  setDetails: { marginTop: 4, gap: 4 },
  details: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 20 },
  instruction: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  controls: { flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'flex-start', gap: 8, flexShrink: 0 },
  completionControls: { justifyContent: 'space-between' },
  editActions: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  completeButton: { alignSelf: 'stretch', flexDirection: 'row', gap: 10, minHeight: 52 },
  swap: { minHeight: 56, minWidth: 56, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight,
    borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6, gap: 2 },
  swapLabel: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 11, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});
