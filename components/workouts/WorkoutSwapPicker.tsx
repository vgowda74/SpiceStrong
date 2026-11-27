import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { applyExerciseSwap, getSwapOptions } from '@/src/workouts/swaps';
import type { HealthRestrictionId } from '@/src/workouts/preferences';
import { getMoveKitMedia, MOVEKIT_VIDEO_BACKGROUND } from '@/src/workouts/moveKitMedia';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';
import { WorkoutButton, workoutStyles } from './WorkoutUi';

export type WorkoutSwapPickerProps = {
  exercise: WorkoutExercise;
  availableEquipment?: readonly string[];
  healthRestrictions?: readonly HealthRestrictionId[];
  busy?: boolean;
  /** Render over an existing native modal instead of opening a second one. */
  embedded?: boolean;
  /** Resolves after the parent has saved and applied the replacement. */
  onSelect: (replacement: WorkoutExercise) => void | Promise<void>;
  onClose: () => void;
};

export function WorkoutSwapPicker({ exercise, availableEquipment, healthRestrictions, busy = false,
  embedded = false, onSelect, onClose }: WorkoutSwapPickerProps) {
  const s = useThemedStyles(styles);
  const w = useThemedStyles(workoutStyles);
  const color = useAppThemeColor();
  const insets = useSafeAreaInsets();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const selecting = useRef(false);
  const mounted = useRef(true);
  const latest = useRef({ exercise, availableEquipment, healthRestrictions, busy, onSelect, onClose });
  latest.current = { exercise, availableEquipment, healthRestrictions, busy, onSelect, onClose };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setError(''); }, [exercise.id]);
  const disabled = busy || pendingId !== null;
  const options = getSwapOptions(exercise, availableEquipment, healthRestrictions);
  const close = () => {
    if (!selecting.current && !latest.current.busy) latest.current.onClose();
  };
  const select = async (id: string) => {
    if (selecting.current || latest.current.busy) return;
    const current = latest.current;
    selecting.current = true; setPendingId(id); setError('');
    try {
      // Rendered tiles are not authority: use the current plan filters again.
      if (!getSwapOptions(current.exercise, current.availableEquipment, current.healthRestrictions).some(option => option.id === id)) {
        throw new Error('This alternative no longer matches your workout. Choose another exercise.');
      }
      const replacement = applyExerciseSwap(current.exercise, id, current.availableEquipment, current.healthRestrictions);
      await current.onSelect(replacement);
    } catch (failure) {
      if (mounted.current && latest.current.exercise.id === current.exercise.id) {
        setError(failure instanceof Error ? failure.message : 'Could not replace this exercise. Please try again.');
      }
    } finally {
      selecting.current = false;
      if (mounted.current) setPendingId(null);
    }
  };

  const screen = <View accessibilityViewIsModal onAccessibilityEscape={close}
    style={[s.screen, { paddingTop: embedded ? 0 : insets.top }, embedded && s.overlay]}>
    <View style={w.header}>
      <WorkoutButton title="Cancel" disabled={disabled} onPress={close} />
      <Text accessibilityRole="header" style={w.title}>Swap exercise</Text>
    </View>
    {(!!pendingId || !!error) && <View style={s.feedback}>
      {!!pendingId && <Text accessibilityLiveRegion="polite" style={w.muted}>Replacing exercise...</Text>}
      {!!error && <Text accessibilityRole="alert" style={w.error}>{error}</Text>}
    </View>}
    <FlatList data={options} keyExtractor={option => option.id} numColumns={2}
      columnWrapperStyle={s.row} showsVerticalScrollIndicator={false}
      contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}
      ListHeaderComponent={<View style={s.summary}>
        <View style={s.current}>
          <WorkoutMuscleImage muscle={exercise.muscle} exercise={exercise} size={58} decorative />
          <View style={s.nameBlock}>
            <Text style={s.currentName}>{exercise.name}</Text>
            <Text style={w.muted}>{options.length} {options.length === 1 ? 'alternative' : 'alternatives'} for {exercise.muscle}</Text>
          </View>
        </View>
      </View>}
      ListEmptyComponent={<Text style={w.text}>No alternatives match this muscle, your workout equipment and movement restrictions.</Text>}
      renderItem={({ item: option }) => {
        const media = getMoveKitMedia({ libraryId: option.id, name: option.name, equipment: option.equipment });
        return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Replace with ${option.name}`}
          accessibilityState={{ disabled, busy: pendingId === option.id }} disabled={disabled}
          activeOpacity={0.78} onPress={() => { void select(option.id); }} style={[s.tile, disabled && s.disabled]}>
          <View style={s.poster}>
            {media?.poster && <Image source={media.poster} contentFit="contain" style={StyleSheet.absoluteFill} accessible={false} />}
            {pendingId === option.id && <View style={s.saving}><ActivityIndicator color={color(Colors.primary)} /></View>}
          </View>
          <Text numberOfLines={3} style={s.optionName}>{option.name}</Text>
        </TouchableOpacity>;
      }} />
  </View>;
  return embedded ? screen : <Modal visible animationType="slide" onRequestClose={close}>{screen}</Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, elevation: 20 },
  content: { paddingHorizontal: 12, paddingTop: 4, gap: 12 },
  feedback: { paddingHorizontal: 12, paddingBottom: 10 },
  summary: { gap: 10, paddingBottom: 4 },
  current: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nameBlock: { flex: 1, minWidth: 0, gap: 3 },
  currentName: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  row: { justifyContent: 'space-between' },
  tile: { width: '48%', overflow: 'hidden', borderWidth: 1, borderColor: Colors.border,
    borderRadius: 16, backgroundColor: Colors.surface },
  poster: { width: '100%', aspectRatio: 16 / 9, backgroundColor: MOVEKIT_VIDEO_BACKGROUND },
  optionName: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 14, lineHeight: 19,
    fontWeight: '700', paddingHorizontal: 10, paddingVertical: 10 },
  disabled: { opacity: 0.55 },
  saving: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.65)' },
});
