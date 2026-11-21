import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type FlatList, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import type { WeightUnit } from '@/src/workouts/types';

export interface WorkoutSetWheelValues {
  reps: number;
  weight: number | null;
  unit: WeightUnit;
}

export interface WorkoutSetWheelPickerProps {
  visible: boolean;
  exerciseName: string;
  setNumber: number;
  reps: number | null;
  weight: number | null;
  unit: WeightUnit;
  showWeight?: boolean;
  disabled?: boolean;
  onSave: (values: WorkoutSetWheelValues) => void | Promise<void>;
  onVoiceNotes?: (draft: WorkoutSetWheelValues) => void;
  onClose: () => void;
  onDismiss?: () => void;
}

const REP_VALUES = Array.from({ length: 1000 }, (_, index) => index + 1);
const WEIGHT_VALUES = Array.from({ length: 4001 }, (_, index) => index / 2);
const VISIBLE_ROWS = 3;
const CENTER_ROW = (VISIBLE_ROWS - 1) / 2;

function initialReps(value: number | null): number {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= 1000 ? value : 10;
}

function initialWeight(value: number | null): number {
  return value !== null && Number.isFinite(value) && value >= 0 && value <= 2000 ? value : 0;
}

/** Scrollable numbers with a fixed center row; selection is settled before Save. */
function NumberWheel({ values, initialValue, suffix, label, rowHeight, disabled, onChange, onMovingChange }: {
  values: readonly number[]; initialValue: number; suffix: string; label: string; rowHeight: number;
  disabled: boolean; onChange: (value: number) => void; onMovingChange: (moving: boolean) => void;
}) {
  const s = useThemedStyles(styles);
  const list = useRef<FlatList<number> | null>(null);
  const initialIndex = Math.max(0, values.indexOf(initialValue));
  const selectedIndex = useRef(initialIndex);
  const offset = useRef(initialIndex * rowHeight);
  const scrollY = useRef(new Animated.Value(initialIndex * rowHeight)).current;
  const [selected, setSelected] = useState(initialIndex);
  const dragging = useRef(false); const momentum = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const movingChange = useRef(onMovingChange); movingChange.current = onMovingChange;
  const valueChange = useRef(onChange); valueChange.current = onChange;

  const clearSettle = () => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = null;
  };
  const selectOffset = (nextOffset: number) => {
    offset.current = nextOffset;
    const index = Math.max(0, Math.min(values.length - 1, Math.round(nextOffset / rowHeight)));
    if (selectedIndex.current !== index) {
      selectedIndex.current = index;
      setSelected(index);
      valueChange.current(values[index]);
    }
  };
  const settle = (nextOffset: number) => {
    clearSettle();
    selectOffset(nextOffset);
    const snappedOffset = selectedIndex.current * rowHeight;
    offset.current = snappedOffset;
    scrollY.setValue(snappedOffset);
    list.current?.scrollToOffset({ offset: snappedOffset, animated: false });
    movingChange.current(false);
  };
  const selectIndex = (index: number) => {
    if (disabled) return;
    dragging.current = false; momentum.current = false;
    settle(Math.max(0, Math.min(values.length - 1, index)) * rowHeight);
  };

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const nextOffset = selectedIndex.current * rowHeight;
      offset.current = nextOffset;
      scrollY.setValue(nextOffset);
      list.current?.scrollToOffset({ offset: nextOffset, animated: false });
    });
    return () => { cancelAnimationFrame(frame); clearSettle(); };
  }, [rowHeight, scrollY]);

  const value = values[selected];
  return <View style={{ flex: 1, height: rowHeight * VISIBLE_ROWS }}>
    <Animated.FlatList
      ref={list}
      data={values}
      keyExtractor={item => String(item)}
      initialScrollIndex={initialIndex}
      getItemLayout={(_, index) => ({ length: rowHeight, offset: rowHeight * index, index })}
      initialNumToRender={VISIBLE_ROWS + 2} maxToRenderPerBatch={VISIBLE_ROWS + 4} windowSize={5}
      showsVerticalScrollIndicator={false} bounces={false} scrollEnabled={!disabled}
      snapToInterval={rowHeight} snapToAlignment="start" decelerationRate="fast"
      contentContainerStyle={{ paddingVertical: rowHeight * CENTER_ROW }}
      scrollEventThrottle={16}
      accessible accessibilityRole="adjustable" accessibilityLabel={label}
      accessibilityValue={{ min: values[0], max: values[values.length - 1], now: value, text: `${value} ${suffix}` }}
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'increment', label: `Increase ${label.toLowerCase()}` }, { name: 'decrement', label: `Decrease ${label.toLowerCase()}` }]}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'increment') selectIndex(selectedIndex.current + 1);
        if (event.nativeEvent.actionName === 'decrement') selectIndex(selectedIndex.current - 1);
      }}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
        listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => selectOffset(event.nativeEvent.contentOffset.y),
      })}
      onScrollBeginDrag={() => { clearSettle(); dragging.current = true; momentum.current = false; movingChange.current(true); }}
      onScrollEndDrag={event => {
        dragging.current = false;
        selectOffset(event.nativeEvent.contentOffset.y);
        // Momentum begins just after drag end. Do not let Save use a value
        // from the gap between those events, or while the wheel is coasting.
        settleTimer.current = setTimeout(() => {
          if (!dragging.current && !momentum.current) settle(offset.current);
        }, 120);
      }}
      onMomentumScrollBegin={() => { clearSettle(); momentum.current = true; movingChange.current(true); }}
      onMomentumScrollEnd={event => {
        momentum.current = false; dragging.current = false;
        settle(event.nativeEvent.contentOffset.y);
      }}
      renderItem={({ item, index }) => {
        const center = index * rowHeight;
        const inputRange = [center - rowHeight * 2, center - rowHeight, center, center + rowHeight, center + rowHeight * 2];
        const opacity = scrollY.interpolate({ inputRange, outputRange: [0.12, 0.45, 1, 0.45, 0.12], extrapolate: 'clamp' });
        const scale = scrollY.interpolate({ inputRange, outputRange: [0.76, 0.88, 1, 0.88, 0.76], extrapolate: 'clamp' });
        return <TouchableOpacity accessible={false} importantForAccessibility="no" disabled={disabled} activeOpacity={0.8}
          onPress={() => selectIndex(index)} style={{ height: rowHeight, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.Text accessible={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}
            style={[s.wheelValue, { opacity, transform: [{ scale }] }]}>{suffix === 'reps' || !Number.isInteger(item * 2) ? item : item.toFixed(1)} {suffix}</Animated.Text>
        </TouchableOpacity>;
      }}
    />
  </View>;
}

function PickerContent({ exerciseName, setNumber, reps, weight, unit, showWeight = true, disabled = false, onSave, onVoiceNotes, onClose, saving, error }: Omit<WorkoutSetWheelPickerProps, 'visible'> & { saving: boolean; error: string }) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const insets = useSafeAreaInsets(); const { height, fontScale } = useWindowDimensions();
  const targetHeight = height * 0.25;
  const reservedHeight = Math.max(8, insets.bottom) + (onVoiceNotes ? 128 : 112);
  const minimumRowHeight = Math.ceil(26 * Math.max(1, fontScale));
  const rowHeight = Math.max(minimumRowHeight, Math.min(32, Math.floor((targetHeight - reservedHeight) / VISIBLE_ROWS)));
  const voiceSize = Math.max(64, Math.ceil(24 + 22 * fontScale + 14));
  const [firstReps] = useState(() => initialReps(reps));
  const [firstWeight] = useState(() => initialWeight(weight));
  const [draftReps, setDraftReps] = useState(firstReps);
  const [draftWeight, setDraftWeight] = useState(firstWeight);
  const repsRef = useRef(firstReps); const weightRef = useRef(firstWeight);
  const [repsMoving, setRepsMoving] = useState(false); const [weightMoving, setWeightMoving] = useState(false);
  const repsMovingRef = useRef(false); const weightMovingRef = useRef(false);
  const weightValues = useMemo(() => {
    if (WEIGHT_VALUES.includes(firstWeight)) return WEIGHT_VALUES;
    // Keep an existing 2.25 kg (or other exact entered value) selectable rather
    // than silently rounding it to the wheel's standard half-unit increments.
    return [...WEIGHT_VALUES, firstWeight].sort((a, b) => a - b);
  }, [firstWeight]);
  const moving = repsMoving || weightMoving;
  const invalidWeight = showWeight && draftWeight <= 0;
  const cannotSave = disabled || moving || invalidWeight;
  return <View style={[s.panel, { paddingBottom: Math.max(8, insets.bottom) }]}>
    <View style={s.card}>
      <View style={s.headingRow}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text numberOfLines={1} style={[s.title, { flex: 1 }]}>{exerciseName}</Text>
          <Text style={s.subtitle}>Set {setNumber}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel set changes" disabled={disabled}
          onPress={onClose} hitSlop={4} style={s.closeButton}><Ionicons name="close" size={20} color={color(Colors.text)} /></TouchableOpacity>
      </View>
      <View style={[s.wheels, { height: rowHeight * VISIBLE_ROWS }]}>
        <View pointerEvents="none" style={[s.selectionBand, { top: rowHeight * CENTER_ROW, height: rowHeight }]} />
        <NumberWheel values={REP_VALUES} initialValue={firstReps} suffix="reps" label={`Set ${setNumber} repetitions`}
          rowHeight={rowHeight} disabled={disabled} onMovingChange={moving => { repsMovingRef.current = moving; setRepsMoving(moving); }}
          onChange={value => { repsRef.current = value; setDraftReps(value); }} />
        {showWeight && <NumberWheel values={weightValues} initialValue={firstWeight} suffix={unit === 'lb' ? 'lbs' : 'kg'} label={`Set ${setNumber} weight in ${unit}`}
          rowHeight={rowHeight} disabled={disabled} onMovingChange={moving => { weightMovingRef.current = moving; setWeightMoving(moving); }}
          onChange={value => { weightRef.current = value; setDraftWeight(value); }} />}
      </View>
      {invalidWeight && <Text accessibilityLiveRegion="polite" style={s.hint}>Choose a weight greater than 0.</Text>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <View style={s.pickerFooter}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Save set ${setNumber}: ${draftReps} repetitions${showWeight ? `, ${draftWeight} ${unit}` : ''}`}
          accessibilityState={{ disabled: cannotSave }} disabled={cannotSave} activeOpacity={0.85}
          style={[s.saveButton, { flex: 1 }, cannotSave && s.disabled]} onPress={() => {
            if (cannotSave || repsMovingRef.current || weightMovingRef.current) return;
            void onSave({ reps: repsRef.current, weight: showWeight ? weightRef.current : null, unit });
          }}><Text style={s.saveText}>{saving ? 'Saving…' : 'Save'}</Text></TouchableOpacity>
        {onVoiceNotes && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Voice notes for set ${setNumber}`}
          disabled={disabled || moving} onPress={() => {
            if (!disabled && !repsMovingRef.current && !weightMovingRef.current) onVoiceNotes({ reps: repsRef.current, weight: showWeight ? weightRef.current : null, unit });
          }}
          style={[s.voiceButton, { width: voiceSize, height: voiceSize, borderRadius: voiceSize / 2 }, (disabled || moving) && s.disabled]}>
          <Ionicons name="mic" size={24} color="#FFFFFF" /><Text style={[s.voiceText, { color: '#FFFFFF' }]}>{'Voice\nNotes'}</Text>
        </TouchableOpacity>}
      </View>
    </View>
  </View>;
}

/** Per-set edit sheet. Closing discards local changes; only Save updates its parent. */
export function WorkoutSetWheelPicker({ visible, ...props }: WorkoutSetWheelPickerProps) {
  const s = useThemedStyles(styles);
  const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const saveLock = useRef(false); const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { if (visible) { Keyboard.dismiss(); setError(''); } }, [visible, props.setNumber, props.exerciseName]);
  const close = () => { if (!props.disabled && !saveLock.current) props.onClose(); };
  const save = async (values: WorkoutSetWheelValues) => {
    if (props.disabled || saveLock.current) return;
    saveLock.current = true; setSaving(true); setError('');
    try { await props.onSave(values); }
    catch (failure) {
      if (alive.current) setError(failure instanceof Error ? failure.message : 'Could not save this set. Please try again.');
    } finally {
      saveLock.current = false;
      if (alive.current) setSaving(false);
    }
  };
  return <Modal visible={visible} transparent animationType="fade" presentationStyle="overFullScreen" onRequestClose={close} onDismiss={props.onDismiss}>
    <View style={s.modal}>
      <Pressable accessible accessibilityRole="button" accessibilityLabel="Cancel set changes" disabled={props.disabled || saving}
        onPress={close} style={s.backdrop} />
      {visible && <PickerContent key={`${props.exerciseName}:${props.setNumber}`} {...props}
        disabled={props.disabled || saving} saving={saving} error={error} onSave={save} onClose={close} />}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  modal: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.68)' },
  panel: { paddingHorizontal: 20, width: '100%', maxWidth: 400, alignSelf: 'center' },
  card: { backgroundColor: Colors.surface, borderRadius: 20, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8 },
  headingRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 20, fontWeight: '700', color: Colors.text },
  subtitle: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 16, color: Colors.textSecondary },
  closeButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginRight: -4 },
  wheels: { flexDirection: 'row', overflow: 'hidden' },
  selectionBand: { position: 'absolute', left: 0, right: 0, borderRadius: 14, backgroundColor: Colors.surfaceLight },
  wheelValue: { fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '700', color: Colors.text, fontVariant: ['tabular-nums'], paddingHorizontal: 2 },
  pickerFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  hint: { fontFamily: Typography.fontFamily, fontSize: 11, color: Colors.textSecondary, textAlign: 'center', paddingVertical: 4, minHeight: 20 },
  error: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 16, color: Colors.primaryLight, textAlign: 'center', paddingTop: 4 },
  voiceButton: { width: 64, height: 64, flexShrink: 0, borderRadius: 32, gap: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary,
    borderWidth: 2, borderColor: Colors.primaryLight, shadowColor: Colors.primary, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4 },
  voiceText: { fontFamily: Typography.fontFamily, fontSize: 10, lineHeight: 11, textAlign: 'center', fontWeight: '800', color: '#FFFFFF' },
  saveButton: { backgroundColor: Colors.primary, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: Typography.fontFamily, fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  disabled: { opacity: 0.45 },
});
