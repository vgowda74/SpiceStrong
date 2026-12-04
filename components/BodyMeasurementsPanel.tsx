import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { cardDepth, cardAccent } from '@/src/theme/cardDepth';
import { useAuth } from '@/src/auth/AuthProvider';
import { assertAccount } from '@/services/accountData';
import { captureProgressPhoto, type ProgressPhoto } from '@/services/progressPhotoService';
import { saveBodyCompositionMeasurement, saveTapeMeasurement, type BodyCompositionField, type BodyStatsEntry, type FitnessProfile, type TapeMeasurementField } from '@/services/fitnessProfileService';

type Unit = 'in' | 'cm';
type TapeMeasurement = { kind: 'tape'; field: TapeMeasurementField; label: string; instruction: string; color: string };
type CompositionMeasurement = { kind: 'composition'; field: BodyCompositionField; label: string; color: string };
type Measurement = TapeMeasurement | CompositionMeasurement;
const MEASUREMENTS: TapeMeasurement[] = [
  { kind: 'tape', field: 'upperArmCm', label: 'Biceps', instruction: 'Wrap the tape around the fullest part of your upper arm.', color: '#E252AF' },
  { kind: 'tape', field: 'abdomenCm', label: 'Abs', instruction: 'Measure around your abdomen at navel height.', color: '#39CF67' },
  { kind: 'tape', field: 'waistCm', label: 'Waist', instruction: 'Measure around your natural waist, keeping the tape level.', color: '#F29A75' },
  { kind: 'tape', field: 'chestCm', label: 'Chest', instruction: 'Wrap around the fullest part of your chest; keep the tape level.', color: '#50BDF2' },
  { kind: 'tape', field: 'shouldersCm', label: 'Shoulders', instruction: 'Measure around the broadest part of your shoulders and upper chest.', color: '#A397FF' },
  { kind: 'tape', field: 'thighCm', label: 'Thigh', instruction: 'Measure around the fullest part of your upper thigh.', color: '#7DD3A4' },
  { kind: 'tape', field: 'calfCm', label: 'Calf', instruction: 'Measure around the fullest part of your calf.', color: '#D2F34E' },
  { kind: 'tape', field: 'hipCm', label: 'Hips', instruction: 'Measure around the fullest part of your hips and seat.', color: '#F1B34C' },
];
const COMPOSITION_MEASUREMENTS: CompositionMeasurement[] = [
  { kind: 'composition', field: 'weightKg', label: 'Weight', color: '#FFD500' },
  { kind: 'composition', field: 'bodyFatPercent', label: 'Body Fat', color: '#50BDF2' },
];
const valueFor = (entry: BodyStatsEntry | undefined, field: TapeMeasurementField) => entry?.[field];
const selectedValue = (entry: BodyStatsEntry | undefined, measurement: Measurement) => {
  if (!entry) return undefined;
  return measurement.kind === 'composition' ? entry[measurement.field] : entry[measurement.field];
};
const displayValue = (valueCm: number | undefined, unit: Unit) => valueCm == null ? '—' : `${(unit === 'in' ? valueCm / 2.54 : valueCm).toFixed(1)} ${unit}`;
const displayComposition = (value: number | undefined, measurement: CompositionMeasurement, weightUnit: 'lb' | 'kg') => {
  if (value == null || (measurement.field === 'weightKg' && value <= 0)) return '—';
  if (measurement.field === 'weightKg') return `${(weightUnit === 'lb' ? value * 2.20462 : value).toFixed(1)} ${weightUnit}`;
  return `${value.toFixed(1)}%`;
};

const PLACEMENT_GUIDES: Record<TapeMeasurementField, number> = {
  upperArmCm: require('../assets/images/measurements/optimized/biceps-tape-guide.webp'),
  chestCm: require('../assets/images/measurements/optimized/chest-tape-guide.webp'),
  shouldersCm: require('../assets/images/measurements/optimized/shoulders-tape-guide.webp'),
  abdomenCm: require('../assets/images/measurements/optimized/abdomen-tape-guide.webp'),
  waistCm: require('../assets/images/measurements/optimized/waist-tape-guide.webp'),
  hipCm: require('../assets/images/measurements/optimized/hips-tape-guide.webp'),
  thighCm: require('../assets/images/measurements/optimized/thigh-tape-guide.webp'),
  calfCm: require('../assets/images/measurements/optimized/calf-tape-guide.webp'),
};

function TapePlacementIllustration({ measurement, compact = false, instructionColor = '#DCE5F0' }: { measurement: TapeMeasurement; compact?: boolean; instructionColor?: string }) {
  return <View style={{ alignItems: 'center', gap: compact ? 0 : 8 }}>
    <Image
      source={PLACEMENT_GUIDES[measurement.field]}
      cachePolicy="memory-disk"
      contentFit="contain"
      style={{ width: compact ? 62 : 184, height: compact ? 48 : 150 }}
      accessibilityLabel={`${measurement.label} tape placement illustration`}
    />
    {!compact && <Text style={{ color: instructionColor, fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 300 }}>{measurement.instruction}</Text>}
  </View>;
}

export function BodyMeasurementsPanel({ profile, history, onSaved, onPhotosSaved, offerPhotoAfterSave = true }: {
  profile: FitnessProfile | null; history: BodyStatsEntry[]; onSaved: (entry: BodyStatsEntry) => void;
  onPhotosSaved?: (photos: ProgressPhoto[]) => void; offerPhotoAfterSave?: boolean;
}) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const { theme } = useAppTheme();
  const { session: authSession } = useAuth();
  const owner = authSession?.user.id;
  const focused = useIsFocused();
  const currentScreen = useRef({ mounted: true, owner, focused, visit: 0 });
  if (currentScreen.current.owner !== owner || currentScreen.current.focused !== focused) currentScreen.current.visit += 1;
  currentScreen.current.owner = owner; currentScreen.current.focused = focused;
  const photoOffered = useRef(false);
  const pendingPhoto = useRef<{ owner: string; visit: number } | null>(null);
  const photoLaunchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveLock = useRef(false);
  const current = (expectedOwner: string, expectedVisit: number) => currentScreen.current.mounted && currentScreen.current.focused
    && currentScreen.current.owner === expectedOwner && currentScreen.current.visit === expectedVisit;
  useEffect(() => {
    currentScreen.current.mounted = true;
    return () => {
      currentScreen.current.mounted = false;
      pendingPhoto.current = null;
      if (photoLaunchTimer.current) clearTimeout(photoLaunchTimer.current);
    };
  }, []);
  const light = theme === 'performance';
  const c = light
    ? { bg: '#F3F5F8', card: '#FFFFFF', ink: '#18202B', muted: '#46566B', line: '#CBD5E1', ruler: '#65758A', accent: '#1664D9', sheet: '#FFFFFF', surface: '#E8EEF6' }
    : { bg: '#0D0B09', card: '#1D1814', ink: '#F8F1E8', muted: '#D8C8B8', line: '#49382D', ruler: '#9D8D7D', accent: '#8F3A1F', sheet: '#1D1814', surface: '#29231E' };
  const [unit, setUnit] = useState<Unit>('in');
  const [selected, setSelected] = useState<Measurement | null>(null);
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const measurementVisit = useRef(-1);
  const [numberText, setNumberText] = useState('');
  const [weightUnit, setWeightUnit] = useState<'lb' | 'kg'>('lb');
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rulerWidth, setRulerWidth] = useState(0);
  const [rulerRevision, setRulerRevision] = useState(0);
  const rulerCenterOffset = 40 * 12;
  const rulerInitialOffset = useMemo(() => ({ x: rulerCenterOffset, y: 0 }), [rulerCenterOffset]);
  const rulerSession = useRef({
    revision: 0, value: 0, startValue: 0, originOffset: rulerCenterOffset,
    increment: 0.1, lastStep: 0, active: false, dragging: false, momentum: false,
  });
  const rulerSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fieldHistory = useMemo(() => selected ? history.filter(entry => typeof selectedValue(entry, selected) === 'number'
    && (selected.field !== 'weightKg' || entry.weightKg > 0))
    .sort((a, b) => b.timestamp - a.timestamp) : [], [history, selected]);
  const currentByField = (field: TapeMeasurementField) => history.filter(entry => typeof valueFor(entry, field) === 'number')
    .sort((a, b) => b.timestamp - a.timestamp)[0];
  const currentByComposition = (field: BodyCompositionField) => history.filter(entry => typeof entry[field] === 'number' && (field !== 'weightKg' || entry.weightKg > 0))
    .sort((a, b) => b.timestamp - a.timestamp)[0];
  const latestSelectedEntry = (measurement: Measurement) => {
    if (measurement.kind === 'tape') return currentByField(measurement.field);
    const historyEntry = currentByComposition(measurement.field);
    if (historyEntry) return historyEntry;
    if (measurement.field === 'weightKg' && profile?.weightKg) return { date: '', weightKg: profile.weightKg, timestamp: 0 } as BodyStatsEntry;
    if (measurement.field === 'bodyFatPercent' && profile?.bodyFatPercent != null) return { date: '', weightKg: profile.weightKg ?? 0, bodyFatPercent: profile.bodyFatPercent, timestamp: 0 } as BodyStatsEntry;
    return undefined;
  };
  const selectedUnitLabel = selected?.kind === 'tape' ? unit : selected?.field === 'weightKg' ? weightUnit : '%';
  const formatSelected = (value: number | undefined, measurement: Measurement) => measurement.kind === 'tape'
    ? displayValue(value, unit)
    : displayComposition(value, measurement, weightUnit);
  const clearRulerTimer = () => {
    if (rulerSettleTimer.current) clearTimeout(rulerSettleTimer.current);
    rulerSettleTimer.current = null;
  };
  const resetRuler = (value = rulerSession.current.value) => {
    clearRulerTimer();
    const session = rulerSession.current;
    session.active = false;
    session.dragging = false;
    session.momentum = false;
    session.value = value;
    session.startValue = value;
    session.originOffset = rulerCenterOffset;
    session.lastStep = 0;
    // A new native ruler ignores scroll events still queued by the previous gesture.
    session.revision += 1;
    setRulerRevision(session.revision);
  };
  useEffect(() => {
    photoOffered.current = false;
    pendingPhoto.current = null;
    if (photoLaunchTimer.current) clearTimeout(photoLaunchTimer.current);
    photoLaunchTimer.current = null;
    measurementVisit.current = -1;
    selectedRef.current = null;
    resetRuler(0);
    setSelected(null);
    setNumberText('');
    setShowHistory(false);
  }, [owner, focused]);
  const setValue = (n: number) => {
    const next = n > 0 ? Number(n.toFixed(1)) : 0;
    resetRuler(next);
    setNumberText(String(next));
  };
  const changeNumberText = (text: string) => {
    const clean = text.replace(',', '.').replace(/[^0-9.]/g, '');
    const parsed = Number(clean);
    resetRuler(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
    setNumberText(clean);
  };
  const closeMeasurement = () => {
    if (saveLock.current) return;
    resetRuler();
    setSelected(null);
  };
  const startMeasurement = (measurement: Measurement) => {
    if (saveLock.current || !owner || !focused) return;
    measurementVisit.current = currentScreen.current.visit;
    setSelected(measurement); setShowHistory(false);
    const previousEntry = latestSelectedEntry(measurement);
    const previous = selectedValue(previousEntry, measurement);
    const initial = previous == null ? 0 : Number((measurement.kind === 'tape' && unit === 'in' ? previous / 2.54 : measurement.kind === 'composition' && measurement.field === 'weightKg' && weightUnit === 'lb' ? previous * 2.20462 : previous).toFixed(1));
    resetRuler(initial);
    setNumberText(initial ? String(initial) : '');
  };
  const adjust = (direction: -1 | 1) => {
    const step = selected?.kind === 'composition' ? selected.field === 'weightKg' ? (weightUnit === 'lb' ? 0.5 : 0.2) : 0.1 : unit === 'in' ? 0.5 : 1;
    const current = rulerSession.current.value;
    setValue(Math.max(0, current + direction * step));
  };
  const rulerIncrement = () => selected?.kind === 'composition' && selected.field === 'weightKg'
    ? weightUnit === 'lb' ? 0.5 : 0.2
    : 0.1;
  const settleRuler = (revision: number) => {
    const session = rulerSession.current;
    if (revision !== session.revision || !session.active || session.dragging) return;
    // The displayed value already includes the final scroll offset; never apply it twice.
    resetRuler(session.value);
  };
  const scheduleRulerSettle = (revision: number) => {
    clearRulerTimer();
    // Missing drag velocity does not mean momentum will not begin. Allow native
    // momentum/snap events to arrive, and restart this delay while they continue.
    rulerSettleTimer.current = setTimeout(() => settleRuler(revision), 160);
  };
  const updateRulerValue = (offset: number, revision: number) => {
    const session = rulerSession.current;
    if (revision !== session.revision || !session.active) return;
    if (!session.dragging && !session.momentum) scheduleRulerSettle(revision);
    const steps = Math.round((offset - session.originOffset) / 12);
    if (steps === session.lastStep) return;
    session.lastStep = steps;
    // Calculate each position from the gesture's starting value in integer tenths.
    const next = Math.max(0, Math.round(session.startValue * 10) + steps * Math.round(session.increment * 10)) / 10;
    session.value = next;
    setNumberText(String(next));
  };
  const beginRulerDrag = (offset: number, revision: number) => {
    const session = rulerSession.current;
    if (revision !== session.revision) return;
    clearRulerTimer();
    session.startValue = session.value;
    session.originOffset = offset;
    session.increment = rulerIncrement();
    session.lastStep = 0;
    session.active = true;
    session.dragging = true;
    session.momentum = false;
  };
  useEffect(() => () => {
    if (rulerSettleTimer.current) clearTimeout(rulerSettleTimer.current);
    rulerSession.current.active = false;
  }, []);
  const changeUnit = (next: Unit) => {
    if (next === unit) return;
    const value = rulerSession.current.value;
    if (Number.isFinite(value) && value > 0) setValue(next === 'in' ? value / 2.54 : value * 2.54);
    else resetRuler();
    setUnit(next);
  };
  const changeWeightUnit = (next: 'lb' | 'kg') => {
    if (next === weightUnit) return;
    const value = rulerSession.current.value;
    if (Number.isFinite(value) && value > 0) setValue(next === 'lb' ? value * 2.20462 : value / 2.20462);
    else resetRuler();
    setWeightUnit(next);
  };
  const takeCheckInPhoto = async (expectedOwner: string, expectedVisit: number) => {
    if (!current(expectedOwner, expectedVisit)) return;
    try {
      const photos = await captureProgressPhoto(expectedOwner, 'camera', () => current(expectedOwner, expectedVisit), { allowAdditionalThisWeek: true });
      if (photos && current(expectedOwner, expectedVisit)) onPhotosSaved?.(photos);
    } catch (error) {
      if (current(expectedOwner, expectedVisit)) Alert.alert('Measurement saved', error instanceof Error ? error.message : 'The photo could not be added. You can try again from Body progress.');
    }
  };
  const offerSavedMeasurementPhoto = () => {
    if (selectedRef.current) return;
    const pending = pendingPhoto.current;
    pendingPhoto.current = null;
    if (!pending || !current(pending.owner, pending.visit)) return;
    const { owner: expectedOwner, visit: expectedVisit } = pending;
    void assertAccount(expectedOwner).then(() => {
      if (!current(expectedOwner, expectedVisit)) return;
      Alert.alert('Add a progress photo?', 'Your measurement is saved. Would you like to take a photo for your before-and-after comparison?', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Take photo', onPress: () => {
          // Let the native alert dismiss before presenting the camera.
          photoLaunchTimer.current = setTimeout(() => { void takeCheckInPhoto(expectedOwner, expectedVisit); }, 350);
        } },
      ]);
    }).catch(() => {});
  };
  useEffect(() => {
    if (Platform.OS === 'ios' || selected || !pendingPhoto.current) return;
    // iOS uses Modal.onDismiss. Android needs the dismissal animation to settle.
    const timer = setTimeout(offerSavedMeasurementPhoto, 400);
    return () => clearTimeout(timer);
  }, [selected]);
  const save = async () => {
    if (!selected || saveLock.current) return;
    const expectedOwner = owner;
    const expectedVisit = currentScreen.current.visit;
    if (!expectedOwner) { Alert.alert('Sign in needed', 'Sign in to save a measurement.'); return; }
    if (!current(expectedOwner, expectedVisit) || measurementVisit.current !== expectedVisit) return;
    const value = rulerSession.current.active ? rulerSession.current.value : Number(numberText);
    if (!Number.isFinite(value) || value <= 0) { Alert.alert('Enter a measurement', `Add a valid ${selected.kind === 'composition' ? selected.label.toLowerCase() : 'tape'} value before saving.`); return; }
    resetRuler(value);
    saveLock.current = true;
    setSaving(true);
    try {
      await assertAccount(expectedOwner);
      if (!current(expectedOwner, expectedVisit)) return;
      const entry = selected.kind === 'tape'
        ? await saveTapeMeasurement(selected.field, unit === 'in' ? value * 2.54 : value, expectedOwner)
        : await saveBodyCompositionMeasurement(selected.field, selected.field === 'weightKg' && weightUnit === 'lb' ? value / 2.20462 : value, expectedOwner);
      await assertAccount(expectedOwner);
      if (!current(expectedOwner, expectedVisit)) return;
      onSaved(entry);
      if (offerPhotoAfterSave && !photoOffered.current) {
        photoOffered.current = true;
        pendingPhoto.current = { owner: expectedOwner, visit: expectedVisit };
      }
      setSelected(null);
    } catch (error) { if (current(expectedOwner, expectedVisit)) Alert.alert('Could not save measurement', error instanceof Error ? error.message : 'Please try again.'); }
    finally { saveLock.current = false; if (currentScreen.current.mounted) setSaving(false); }
  };
  const latestWeight = history.filter(entry => entry.weightKg > 0).sort((a, b) => b.timestamp - a.timestamp)[0];
  const weightKg = latestWeight?.weightKg ?? profile?.weightKg;
  const latestBodyFat = history.filter(entry => typeof entry.bodyFatPercent === 'number').sort((a, b) => b.timestamp - a.timestamp)[0];
  const bodyFat = latestBodyFat?.bodyFatPercent ?? profile?.bodyFatPercent;
  const rulerTicks = Array.from({ length: 81 }, (_, index) => index);
  const parsedValue = Number(numberText) || 0;

  return <View style={{ gap: 16 }}>
    <View style={[styles.overview, { backgroundColor: c.card, borderColor: c.line }, cardDepth(theme, selectedCardStyle)]}>
      <View style={styles.unitTopRow}>
        <View style={[styles.unitSwitch, styles.unitTopSwitch, { backgroundColor: c.surface }]}>
          {(['in', 'cm'] as Unit[]).map(option => <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected: unit === option }} onPress={() => changeUnit(option)} style={[styles.unitOption, styles.unitTopOption, unit === option && { backgroundColor: c.accent }]}><Text style={{ color: unit === option ? '#FFFFFF' : c.ink, fontSize: 11, fontWeight: '800' }}>{option}</Text></TouchableOpacity>)}
        </View>
      </View>
      <View style={styles.compositionRow}>
        {COMPOSITION_MEASUREMENTS.map(measurement => {
          const entry = currentByComposition(measurement.field);
          const value = entry ? entry[measurement.field] : measurement.field === 'weightKg' ? weightKg : profile?.bodyFatPercent;
          return <TouchableOpacity key={measurement.field} accessibilityRole="button" accessibilityLabel={`Add ${measurement.label} measurement`} onPress={() => startMeasurement(measurement)} style={[styles.compositionCard, { backgroundColor: c.surface }]}>
            <Text style={[styles.compositionValue, { color: c.ink }]}>{displayComposition(value, measurement, weightUnit)}</Text>
            <Text style={[styles.weightLabel, { color: cardAccent(theme) }]}>{measurement.label.toUpperCase()}</Text>
            <Ionicons name="add-circle" size={16} color={c.accent} />
          </TouchableOpacity>;
        })}
      </View>
      <View style={styles.measurementGrid}>
        {MEASUREMENTS.map(measurement => {
          const entry = currentByField(measurement.field);
          return <TouchableOpacity key={measurement.field} accessibilityRole="button" accessibilityLabel={`Add ${measurement.label} measurement`} onPress={() => startMeasurement(measurement)} style={styles.measurementTile}>
            <TapePlacementIllustration measurement={measurement} compact />
            <View style={[styles.plusBox, { backgroundColor: c.accent }]}><Ionicons name="add" size={18} color="#FFFFFF" /></View>
            <Text style={[styles.tileValue, { color: c.ink }]}>{displayValue(valueFor(entry, measurement.field), unit)}</Text>
            <Text style={[styles.tileLabel, { color: cardAccent(theme) }]} numberOfLines={1}>{measurement.label.toUpperCase()}</Text>
          </TouchableOpacity>;
        })}
      </View>
    </View>

    <Modal visible={!!selected} transparent animationType="slide" onRequestClose={closeMeasurement} onDismiss={offerSavedMeasurementPhoto}>
      <View style={styles.modalOverlay}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close measurement" onPress={closeMeasurement} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.sheet }]}>
          <View style={styles.handle} />
          <Text style={[styles.sheetTitle, { color: c.ink }]}>{selected?.label.toUpperCase()}</Text>
          {selected?.kind === 'tape' && <TapePlacementIllustration measurement={selected} instructionColor={light ? c.muted : '#DCE5F0'} />}
          <Text style={[styles.lastValue, { color: c.muted, backgroundColor: c.surface }]}>Last: {selected ? formatSelected(selectedValue(latestSelectedEntry(selected), selected), selected) : '—'}</Text>
          <View style={styles.adjustRow}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Decrease measurement" onPress={() => adjust(-1)} style={[styles.adjustButton, { backgroundColor: c.accent }]}><Ionicons name="remove" size={24} color="#FFFFFF" /></TouchableOpacity>
            <View style={{ alignItems: 'center', minWidth: 128 }}>
              <TextInput accessibilityLabel={`${selected?.label ?? 'Body'} measurement in ${selectedUnitLabel}`} value={numberText} onChangeText={changeNumberText} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={c.muted} selectionColor={c.accent} style={[styles.valueInput, { color: c.ink }]} />
              {selected?.kind === 'tape' && <View style={styles.unitChoices}>{(['in', 'cm'] as Unit[]).map(option => <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected: unit === option }} onPress={() => changeUnit(option)}><Text style={{ color: unit === option ? c.ink : c.muted, fontWeight: unit === option ? '800' : '500' }}>{option}</Text></TouchableOpacity>)}</View>}
              {selected?.kind === 'composition' && selected.field === 'weightKg' && <View style={styles.unitChoices}>{(['lb', 'kg'] as const).map(option => <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected: weightUnit === option }} onPress={() => changeWeightUnit(option)}><Text style={{ color: weightUnit === option ? c.ink : c.muted, fontWeight: weightUnit === option ? '800' : '500' }}>{option}</Text></TouchableOpacity>)}</View>}
              {selected?.kind === 'composition' && selected.field === 'bodyFatPercent' && <Text style={{ color: c.muted, marginTop: 3 }}>%</Text>}
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Increase measurement" onPress={() => adjust(1)} style={[styles.adjustButton, { backgroundColor: c.accent }]}><Ionicons name="add" size={24} color="#FFFFFF" /></TouchableOpacity>
          </View>
          <View style={{ width: '100%', height: 56, justifyContent: 'center' }}>
            <ScrollView key={rulerRevision} horizontal showsHorizontalScrollIndicator={false} scrollEventThrottle={16} snapToInterval={12} decelerationRate="fast"
              bounces={false} scrollEnabled={!!selected && !saving && rulerWidth > 0}
              contentOffset={rulerInitialOffset}
              onLayout={event => {
                if (rulerRevision !== rulerSession.current.revision) return;
                const width = event.nativeEvent.layout.width;
                if (Math.abs(width - rulerWidth) > 0.5) {
                  setRulerWidth(width);
                  resetRuler();
                }
              }}
              contentContainerStyle={[styles.ruler, { paddingHorizontal: rulerWidth > 0 ? Math.max(0, (rulerWidth - 12) / 2) : 0 }]}
              accessibilityLabel="Measurement ruler"
              onScroll={event => updateRulerValue(event.nativeEvent.contentOffset.x, rulerRevision)}
              onScrollBeginDrag={event => beginRulerDrag(event.nativeEvent.contentOffset.x, rulerRevision)}
              onScrollEndDrag={event => {
                const session = rulerSession.current;
                if (rulerRevision !== session.revision || !session.active) return;
                session.dragging = false;
                updateRulerValue(event.nativeEvent.contentOffset.x, rulerRevision);
              }}
              onMomentumScrollBegin={() => {
                const session = rulerSession.current;
                if (rulerRevision !== session.revision || !session.active || session.dragging) return;
                clearRulerTimer();
                session.momentum = true;
              }}
              onMomentumScrollEnd={event => {
                const session = rulerSession.current;
                if (rulerRevision !== session.revision || !session.active || session.dragging) return;
                session.momentum = false;
                updateRulerValue(event.nativeEvent.contentOffset.x, rulerRevision);
                settleRuler(rulerRevision);
              }}>
              {rulerTicks.map(index => <View key={index} style={styles.tickWrap}><View style={[styles.tick, { height: index % 10 === 0 ? 36 : index % 5 === 0 ? 27 : 20, backgroundColor: c.ruler }]} /></View>)}
            </ScrollView>
            <View pointerEvents="none" style={[styles.rulerMarker, { backgroundColor: c.accent }]} />
          </View>
          <Text style={{ color: c.muted, fontSize: 12 }}>Each mark: {rulerIncrement()} {selectedUnitLabel}</Text>
          <TouchableOpacity accessibilityRole="button" disabled={saving || parsedValue <= 0} onPress={() => void save()} style={[styles.saveButton, { backgroundColor: c.accent }, (saving || parsedValue <= 0) && { opacity: 0.55 }]}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save Measurement</Text>}
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showHistory }} onPress={() => setShowHistory(value => !value)} style={styles.historyToggle}><Text style={[styles.historyLabel, { color: c.ink }]}>{showHistory ? 'Hide' : 'Measurement'} History</Text></TouchableOpacity>
          {showHistory && <ScrollView style={{ maxHeight: 132, alignSelf: 'stretch' }} contentContainerStyle={{ gap: 8 }}>
            {fieldHistory.length ? fieldHistory.map(entry => <View key={`${entry.date}-${entry.timestamp}`} style={[styles.historyRow, { borderBottomColor: c.line }]}><Text style={{ color: c.ink }}>{new Date(entry.date).toLocaleDateString()}</Text><Text style={{ color: c.ink, fontWeight: '700' }}>{formatSelected(selectedValue(entry, selected!), selected!)}</Text></View>) : <Text style={{ color: c.muted, textAlign: 'center' }}>No previous measurements.</Text>}
          </ScrollView>}
        </View>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  overview: { borderRadius: 6, borderWidth: 1, padding: 16, gap: 20 }, unitTopRow: { flexDirection: 'row', justifyContent: 'flex-end' }, compositionRow: { flexDirection: 'row', gap: 10 }, compositionCard: { flex: 1, alignItems: 'center', borderRadius: 6, minHeight: 112, paddingHorizontal: 8, paddingVertical: 13, gap: 5 }, compositionValue: { fontSize: 23, fontWeight: '800', fontVariant: ['tabular-nums'] }, weightLabel: { fontSize: 14, fontWeight: '900', letterSpacing: 1.1 },
  measurementGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 }, measurementTile: { width: '24%', alignItems: 'center', gap: 5 }, plusBox: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  tileValue: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] }, tileLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4 }, unitSwitch: { flexDirection: 'row', borderRadius: 6, padding: 3 }, unitTopSwitch: { padding: 2, borderRadius: 6 }, unitOption: { minWidth: 38, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 6 }, unitTopOption: { minWidth: 28, minHeight: 24, borderRadius: 6 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' }, sheet: { maxHeight: '92%', minHeight: '78%', borderTopLeftRadius: 6, borderTopRightRadius: 6, paddingTop: 15, paddingHorizontal: 24, paddingBottom: 28, alignItems: 'center', gap: 13 }, handle: { width: 54, height: 5, borderRadius: 6, backgroundColor: '#87909B', marginBottom: 7 }, sheetTitle: { fontSize: 17, fontWeight: '800', letterSpacing: 0.5 }, lastValue: { fontSize: 13, fontWeight: '700', backgroundColor: '#222D3B', borderRadius: 6, paddingHorizontal: 18, paddingVertical: 6 },
  adjustRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, marginTop: 6 }, adjustButton: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' }, valueInput: { minWidth: 124, padding: 0, fontSize: 38, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] }, unitChoices: { flexDirection: 'row', gap: 12, marginTop: -1 }, ruler: { alignItems: 'center', height: 56 }, rulerMarker: { position: 'absolute', left: '50%', top: 3, bottom: 1, width: 2, marginLeft: -1, backgroundColor: '#E85D26', borderRadius: 6 }, tickWrap: { width: 12, height: 42, alignItems: 'center', justifyContent: 'flex-end' }, tick: { width: 1.5, borderRadius: 6 },
  saveButton: { width: '88%', minHeight: 56, borderRadius: 6, alignItems: 'center', justifyContent: 'center', marginTop: 1 }, saveText: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' }, historyToggle: { paddingVertical: 6, marginTop: 1 }, historyLabel: { textDecorationLine: 'underline', fontWeight: '700', fontSize: 15 }, historyRow: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#627080', paddingVertical: 6 },
});
