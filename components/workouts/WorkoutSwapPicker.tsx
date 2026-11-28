import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { applyExerciseSwap, getSwapOptions, normalizeSwapEquipment } from '@/src/workouts/swaps';
import { exerciseTracksWeight, exerciseUsesTimedSets } from '@/src/workouts/setRules';
import type { HealthRestrictionId } from '@/src/workouts/preferences';
import { getMoveKitMedia, MOVEKIT_VIDEO_BACKGROUND } from '@/src/workouts/moveKitMedia';
import type { WorkoutExercise } from '@/src/workouts/types';
import { WorkoutMuscleImage } from './WorkoutMuscleImage';
import { WorkoutEquipmentSelector } from './WorkoutEquipmentSelector';
import { PlannedSetRows } from './PlannedSetRows';
import { WorkoutButton, workoutStyles } from './WorkoutUi';

export type WorkoutSwapPickerProps = {
  exercise: WorkoutExercise;
  availableEquipment?: readonly string[];
  /** Blank templates and plans without saved equipment choose their kit first. */
  equipmentSelectionRequired?: boolean;
  healthRestrictions?: readonly HealthRestrictionId[];
  busy?: boolean;
  /** Render over an existing native modal instead of opening a second one. */
  embedded?: boolean;
  /** Resolves after the parent has saved and applied the replacement. */
  onSelect: (replacement: WorkoutExercise, availableEquipment: readonly string[]) => void | Promise<void>;
  onClose: () => void;
};

type SwapReview = { templateId: string; sourceSignature: string; draft: WorkoutExercise };

export function WorkoutSwapPicker(props: WorkoutSwapPickerProps) {
  return <WorkoutSwapPickerContent key={`${props.exercise.id}:${props.equipmentSelectionRequired === true}`} {...props} />;
}

function WorkoutSwapPickerContent({ exercise, availableEquipment, equipmentSelectionRequired = false, healthRestrictions, busy = false,
  embedded = false, onSelect, onClose }: WorkoutSwapPickerProps) {
  const s = useThemedStyles(styles);
  const w = useThemedStyles(workoutStyles);
  const color = useAppThemeColor();
  const insets = useSafeAreaInsets();
  const providedEquipment = normalizeSwapEquipment(availableEquipment ?? []);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [localEquipment, setLocalEquipment] = useState(() => providedEquipment);
  const [equipmentApplied, setEquipmentApplied] = useState(!equipmentSelectionRequired);
  const [choosingEquipment, setChoosingEquipment] = useState(equipmentSelectionRequired);
  const [review, setReview] = useState<SwapReview | null>(null);
  const selecting = useRef(false);
  const mounted = useRef(true);
  const equipment = equipmentSelectionRequired ? localEquipment : providedEquipment;
  const latest = useRef({ exercise, equipment, equipmentApplied, healthRestrictions, busy, onSelect, onClose });
  latest.current = { exercise, equipment, equipmentApplied, healthRestrictions, busy, onSelect, onClose };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const disabled = busy || pendingId !== null;
  const options = equipmentApplied ? getSwapOptions(exercise, equipment, healthRestrictions) : [];
  const close = () => {
    if (!selecting.current && !latest.current.busy) latest.current.onClose();
  };
  const cancelEquipment = () => {
    if (selecting.current || latest.current.busy) return;
    if (!latest.current.equipmentApplied) close(); else setChoosingEquipment(false);
  };
  const choose = (id: string) => {
    if (selecting.current || latest.current.busy || !latest.current.equipmentApplied) return;
    const current = latest.current;
    try {
      const draft = applyExerciseSwap(current.exercise, id, current.equipment, current.healthRestrictions);
      setReview({ templateId: id, sourceSignature: JSON.stringify(current.exercise), draft }); setError('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Choose another exercise.'); }
  };
  const save = async () => {
    if (selecting.current || latest.current.busy || !latest.current.equipmentApplied || !review) return;
    const current = latest.current;
    selecting.current = true; setPendingId(review.templateId); setError('');
    try {
      if (JSON.stringify(current.exercise) !== review.sourceSignature) {
        throw new Error('This exercise changed while you were reviewing it. Choose the alternative again.');
      }
      // The domain rechecks current gear/restrictions and rebuilds catalog
      // identity and IDs; only explicitly reviewed targets carry forward.
      const replacement = applyExerciseSwap(current.exercise, review.templateId, current.equipment, current.healthRestrictions,
        { sets: review.draft.sets, restSeconds: review.draft.restSeconds });
      await current.onSelect(replacement, [...current.equipment]);
    } catch (failure) {
      if (mounted.current && latest.current.exercise.id === current.exercise.id) {
        setError(failure instanceof Error ? failure.message : 'Could not replace this exercise. Please try again.');
      }
    } finally {
      selecting.current = false;
      if (mounted.current) setPendingId(null);
    }
  };

  const dismiss = choosingEquipment ? cancelEquipment : close;
  const screen = <View accessibilityViewIsModal onAccessibilityEscape={dismiss}
    style={[s.screen, { paddingTop: embedded ? 0 : insets.top }, embedded && s.overlay]}>
    {choosingEquipment ? <WorkoutEquipmentSelector embedded alwaysIncludeBodyweight selected={localEquipment}
      onClose={cancelEquipment} onApply={values => {
        if (selecting.current || latest.current.busy) return;
        setLocalEquipment(normalizeSwapEquipment(values)); setEquipmentApplied(true); setChoosingEquipment(false); setReview(null); setError('');
      }} /> : <>
    <View style={w.header}>
      <WorkoutButton title="Cancel" disabled={disabled} onPress={close} />
      <Text accessibilityRole="header" style={w.title}>{review ? 'Review swap' : 'Swap exercise'}</Text>
    </View>
    {(!!pendingId || !!error) && <View style={s.feedback}>
      {!!pendingId && <View style={s.pending}><ActivityIndicator color={color(Colors.primary)} /><Text accessibilityLiveRegion="polite" style={w.muted}>Saving swap…</Text></View>}
      {!!error && <Text accessibilityRole="alert" style={w.error}>{error}</Text>}
    </View>}
    {review ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <View style={s.reviewPoster}>{(() => {
        const media = getMoveKitMedia(review.draft);
        return media?.poster ? <Image source={media.poster} contentFit="contain" style={StyleSheet.absoluteFill} accessible={false} /> : null;
      })()}</View>
      <Text accessibilityRole="header" style={s.currentName}>{review.draft.name}</Text>
      <PlannedSetRows sets={review.draft.sets} defaultRestSeconds={review.draft.restSeconds} disabled={disabled}
        allowWeight={exerciseTracksWeight(review.draft)} timed={exerciseUsesTimedSets(review.draft)}
        onChange={sets => { if (!disabled) setReview(current => current ? { ...current, draft: { ...current.draft, sets } } : null); }} />
      <View style={s.reviewActions}><WorkoutButton title="Choose another" disabled={disabled} onPress={() => { setReview(null); setError(''); }} />
        <WorkoutButton title="Save swap" primary disabled={disabled} onPress={() => { void save(); }} /></View>
    </ScrollView> : <FlatList data={options} keyExtractor={option => option.id} numColumns={2}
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
        <Text numberOfLines={3} style={w.muted}>{equipment.join(' · ')}</Text>
        {equipmentSelectionRequired && <WorkoutButton title="Equipment" disabled={disabled} onPress={() => setChoosingEquipment(true)} />}
      </View>}
      ListEmptyComponent={<Text style={w.text}>No alternatives match this muscle, your workout equipment and movement restrictions.</Text>}
      renderItem={({ item: option }) => {
        const media = getMoveKitMedia({ libraryId: option.id, name: option.name, equipment: option.equipment });
        return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Choose ${option.name} and review its planned sets`}
          accessibilityState={{ disabled, busy: pendingId === option.id }} disabled={disabled}
          activeOpacity={0.78} onPress={() => choose(option.id)} style={[s.tile, disabled && s.disabled]}>
          <View style={s.poster}>
            {media?.poster && <Image source={media.poster} contentFit="contain" style={StyleSheet.absoluteFill} accessible={false} />}
          </View>
          <Text numberOfLines={3} style={s.optionName}>{option.name}</Text>
        </TouchableOpacity>;
      }} />}
    </>}
  </View>;
  return embedded ? screen : <Modal visible animationType="slide" onRequestClose={dismiss}>{screen}</Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, elevation: 20 },
  content: { paddingHorizontal: 12, paddingTop: 4, gap: 12 },
  feedback: { paddingHorizontal: 12, paddingBottom: 10 },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewPoster: { width: '100%', aspectRatio: 16 / 9, borderRadius: 16, overflow: 'hidden', backgroundColor: MOVEKIT_VIDEO_BACKGROUND },
  reviewActions: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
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
});
