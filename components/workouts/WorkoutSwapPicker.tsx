import { Typography } from '@/src/theme/typography';
import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { ALL_SWAP_EQUIPMENT, applyExerciseSwap, getSwapOptions } from '@/src/workouts/swaps';
import type { HealthRestrictionId } from '@/src/workouts/preferences';
import { HOME_WORKOUT_EQUIPMENT } from '@/src/workouts/setup';
import { EXERCISE_INSTRUCTIONS } from '@/src/workouts/exercises';
import { getMovementProfile } from '@/src/workouts/preferences';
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

export function WorkoutSwapPicker({ exercise, healthRestrictions, embedded = false, onSelect, onClose }: WorkoutSwapPickerProps) {
  const s = useThemedStyles(styles);
  const w = useThemedStyles(workoutStyles);
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<string | null>(null);
  const [error, setError] = useState('');
  // The user can select additional equipment here without rebuilding the plan.
  // Only home equipment is eligible, so cable-machine exercises stay excluded.
  const homeEquipment = [...HOME_WORKOUT_EQUIPMENT];
  const eligible = getSwapOptions(exercise, homeEquipment, healthRestrictions);
  const matchingEquipment = new Set(eligible.map(option => option.equipment));
  const equipmentChoices: string[] = eligible.length
    ? [ALL_SWAP_EQUIPMENT, ...HOME_WORKOUT_EQUIPMENT.filter(item => matchingEquipment.has(item))] : [];
  const effectiveFilter = filter !== null && equipmentChoices.includes(filter) ? filter : null;
  const options = effectiveFilter === null ? [] : getSwapOptions(exercise, homeEquipment, healthRestrictions, effectiveFilter);

  const select = (id: string) => {
    try {
      if (effectiveFilter === null) return;
      // Recheck against the current plan filters at selection time.
      if (!getSwapOptions(exercise, homeEquipment, healthRestrictions, effectiveFilter).some(option => option.id === id)) {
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
      <WorkoutButton title="Cancel" onPress={onClose} />
      <Text accessibilityRole="header" style={w.title}>Swap exercise</Text>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <View style={s.current}>
        <WorkoutMuscleImage muscle={exercise.muscle} exercise={exercise} decorative />
        <View style={s.nameBlock}>
          <Text style={s.currentName}>{exercise.name}</Text>
          <Text style={w.muted}>Muscle group: {exercise.muscle}</Text>
        </View>
      </View>
      <Text style={w.label}>Workout location</Text>
      <Choice value="home" options={[{ value: 'home', label: 'Home' }, { value: 'gym', label: 'Gym - Coming soon', disabled: true }]} onChange={() => {}} />
      <Text style={w.label}>Home workout equipment</Text>
      <Text style={w.muted}>Choose the equipment you want to use. Alternatives stay within the same muscle group.</Text>
      {!!equipmentChoices.length && <Choice value={effectiveFilter ?? ''} options={equipmentChoices.map(value => ({ value, label: value === ALL_SWAP_EQUIPMENT ? 'All equipment' : value }))}
        onChange={value => { setFilter(value); setError(''); }} />}
      {effectiveFilter !== null && <Text accessibilityLiveRegion="polite" style={w.muted}>{options.length} {options.length === 1 ? 'alternative' : 'alternatives'} for {exercise.muscle}</Text>}
      {options.map(option => <View key={option.id} style={[w.card, s.option]}>
        <View style={s.optionText}>
          <Text style={s.optionName}>{option.name}</Text>
          <Text style={w.muted}>{[option.equipment, ...(getMovementProfile(option.id)?.requiredEquipment ?? [])].filter((value, index, values) => values.indexOf(value) === index).join(' + ')}</Text>
          <Text style={w.muted}>{EXERCISE_INSTRUCTIONS[option.id]}</Text>
        </View>
        <WorkoutMuscleImage muscle={exercise.muscle} exercise={option} size={64} decorative />
        <WorkoutButton title="Swap" onPress={() => select(option.id)} />
      </View>)}
      {!!eligible.length && effectiveFilter === null && <Text style={w.muted}>Select equipment above to see alternatives for {exercise.muscle}.</Text>}
      {(!eligible.length || (effectiveFilter !== null && !options.length)) && <View style={w.card}>
        <Text style={w.text}>{eligible.length
          ? `No alternatives for ${exercise.muscle} use this equipment.`
          : `No other catalog exercises for ${exercise.muscle} match home equipment and your movement restrictions.`}</Text>
        <Text style={w.muted}>{eligible.length ? 'Choose another equipment filter.' : 'Keep your current exercise. No matching home alternatives are available with your movement restrictions.'}</Text>
      </View>}
      {!!error && <Text accessibilityRole="alert" style={w.error}>{error}</Text>}
      <Text style={w.muted}>Choosing an alternative adds its listed equipment to your plan. Review sets after swapping; weights and video links are cleared.</Text>
    </ScrollView>
    <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <WorkoutButton title="Cancel - keep current exercise" onPress={onClose} />
    </View>
  </View>;

  return embedded ? screen : <Modal animationType="slide" onRequestClose={onClose}>{screen}</Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, elevation: 20 },
  footer: { flexShrink: 0, paddingTop: 12, paddingHorizontal: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, backgroundColor: Colors.background },
  content: { paddingHorizontal: 12, paddingTop: 8, gap: 12 },
  current: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 4 },
  nameBlock: { flex: 1, minWidth: 0, gap: 5 },
  currentName: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 21, lineHeight: 27, fontWeight: '700' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionText: { flex: 1, minWidth: 0, gap: 4 },
  optionName: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 17, lineHeight: 23, fontWeight: '700' },
});
