import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { ALL_SWAP_EQUIPMENT, applyExerciseSwap, getSwapEquipmentChoices, getSwapOptions } from '@/src/workouts/swaps';
import type { HealthRestrictionId } from '@/src/workouts/preferences';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';
import { Choice, WorkoutButton, workoutStyles } from './WorkoutUi';

export type WorkoutSwapPickerProps = {
  exercise: WorkoutExercise;
  availableEquipment?: readonly string[];
  healthRestrictions?: readonly HealthRestrictionId[];
  /** Render over an existing native modal instead of opening a second one. */
  embedded?: boolean;
  /** The parent applies the replacement and dismisses the picker. */
  onSelect: (replacement: WorkoutExercise) => void;
  onClose: () => void;
};

export function WorkoutSwapPicker({ exercise, availableEquipment, healthRestrictions, embedded = false, onSelect, onClose }: WorkoutSwapPickerProps) {
  const s = useThemedStyles(styles);
  const w = useThemedStyles(workoutStyles);
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState(ALL_SWAP_EQUIPMENT);
  const [error, setError] = useState('');
  const equipmentChoices = getSwapEquipmentChoices(exercise, availableEquipment, healthRestrictions);
  const effectiveFilter = equipmentChoices.includes(filter) ? filter : ALL_SWAP_EQUIPMENT;
  const options = getSwapOptions(exercise, availableEquipment, healthRestrictions, effectiveFilter);
  const eligible = getSwapOptions(exercise, availableEquipment, healthRestrictions);

  const select = (id: string) => {
    try {
      // Recheck against the current plan filters at selection time.
      if (!getSwapOptions(exercise, availableEquipment, healthRestrictions, effectiveFilter).some(option => option.id === id)) {
        throw new Error('This exercise no longer matches your selections. Choose another option.');
      }
      onSelect(applyExerciseSwap(exercise, id));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not swap this exercise. Please try again.');
    }
  };

  const screen = <View accessibilityViewIsModal onAccessibilityEscape={onClose}
    style={[s.screen, { paddingTop: embedded ? 0 : insets.top }, embedded && s.overlay]}>
    <View style={w.header}>
      <WorkoutButton title="Close" onPress={onClose} />
      <Text accessibilityRole="header" style={w.title}>Swap exercise</Text>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <View style={s.current}>
        <WorkoutMuscleImage muscle={exercise.muscle} decorative />
        <View style={s.nameBlock}>
          <Text style={s.currentName}>{exercise.name}</Text>
          <Text style={w.muted}>Muscle group: {exercise.muscle}</Text>
        </View>
      </View>
      <Text style={w.label}>Equipment</Text>
      <Choice value={effectiveFilter} options={equipmentChoices.map(value => ({ value, label: value === ALL_SWAP_EQUIPMENT ? 'All available' : value }))}
        onChange={value => { setFilter(value); setError(''); }} />
      <Text accessibilityLiveRegion="polite" style={w.muted}>{options.length} {options.length === 1 ? 'alternative' : 'alternatives'} for {exercise.muscle}</Text>
      {options.map(option => <View key={option.id} style={[w.card, s.option]}>
        <View style={s.optionText}>
          <Text style={s.optionName}>{option.name}</Text>
          <Text style={w.muted}>{option.equipment}</Text>
        </View>
        <WorkoutButton title="Swap" onPress={() => select(option.id)} />
      </View>)}
      {!options.length && <View style={w.card}>
        <Text style={w.text}>{eligible.length
          ? `No alternatives for ${exercise.muscle} use this equipment.`
          : `No other catalog exercises for ${exercise.muscle} match your available equipment and movement restrictions.`}</Text>
        <Text style={w.muted}>{eligible.length ? 'Choose another equipment filter.' : 'Keep your current exercise or return to workout setup to change your selections.'}</Text>
      </View>}
      {!!error && <Text accessibilityRole="alert" style={w.error}>{error}</Text>}
      <Text style={w.muted}>Review sets after swapping. Weights and video links are cleared for the new exercise.</Text>
    </ScrollView>
  </View>;

  return embedded ? screen : <Modal animationType="slide" onRequestClose={onClose}>{screen}</Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, elevation: 20 },
  content: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  current: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 4 },
  nameBlock: { flex: 1, minWidth: 0, gap: 5 },
  currentName: { color: Colors.text, fontSize: 21, lineHeight: 27, fontWeight: '700' },
  option: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  optionText: { flex: 1, minWidth: 140, gap: 4 },
  optionName: { color: Colors.text, fontSize: 17, lineHeight: 23, fontWeight: '700' },
});
