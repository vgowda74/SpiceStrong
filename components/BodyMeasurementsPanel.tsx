import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { WORKOUT_MUSCLE_IMAGES } from '@/src/workouts/muscleImages';
import { saveBodyCompositionMeasurement, saveTapeMeasurement, type BodyCompositionField, type BodyStatsEntry, type FitnessProfile, type TapeMeasurementField } from '@/services/fitnessProfileService';

type Unit = 'in' | 'cm';
type TapeMeasurement = { kind: 'tape'; field: TapeMeasurementField; label: string; image: keyof typeof WORKOUT_MUSCLE_IMAGES; color: string };
type CompositionMeasurement = { kind: 'composition'; field: BodyCompositionField; label: string; icon: 'scale-outline' | 'analytics-outline'; color: string };
type Measurement = TapeMeasurement | CompositionMeasurement;
const MEASUREMENTS: TapeMeasurement[] = [
  { kind: 'tape', field: 'upperArmCm', label: 'Biceps', image: 'biceps', color: '#E252AF' },
  { kind: 'tape', field: 'abdomenCm', label: 'Abs', image: 'abs', color: '#39CF67' },
  { kind: 'tape', field: 'waistCm', label: 'Waist', image: 'abs', color: '#F29A75' },
  { kind: 'tape', field: 'chestCm', label: 'Chest', image: 'chest', color: '#50BDF2' },
  { kind: 'tape', field: 'shouldersCm', label: 'Shoulders', image: 'shoulders', color: '#A397FF' },
  { kind: 'tape', field: 'thighCm', label: 'Thigh', image: 'quads', color: '#7DD3A4' },
  { kind: 'tape', field: 'calfCm', label: 'Calf', image: 'calves', color: '#D2F34E' },
  { kind: 'tape', field: 'hipCm', label: 'Hips', image: 'hips', color: '#F1B34C' },
];
const COMPOSITION_MEASUREMENTS: CompositionMeasurement[] = [
  { kind: 'composition', field: 'weightKg', label: 'Weight', icon: 'scale-outline', color: '#FFD500' },
  { kind: 'composition', field: 'bodyFatPercent', label: 'Body Fat', icon: 'analytics-outline', color: '#50BDF2' },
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

export function BodyMeasurementsPanel({ profile, history, onSaved }: { profile: FitnessProfile | null; history: BodyStatsEntry[]; onSaved: (entry: BodyStatsEntry) => void }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = light
    ? { bg: '#F3F5F8', card: '#FFFFFF', ink: '#18202B', muted: '#758090', line: '#DDE3EA', accent: '#FFD500', sheet: '#17212D', surface: '#222D3B' }
    : { bg: '#0F0F0F', card: '#171E27', ink: '#F7F8FA', muted: '#A8B0BA', line: '#313B47', accent: '#FFD500', sheet: '#17212D', surface: '#222D3B' };
  const [unit, setUnit] = useState<Unit>('in');
  const [selected, setSelected] = useState<Measurement | null>(null);
  const [numberText, setNumberText] = useState('');
  const [weightUnit, setWeightUnit] = useState<'lb' | 'kg'>('lb');
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const rulerRef = useRef<ScrollView>(null);
  const rulerStartValue = useRef(0);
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
  const setValue = (n: number) => { const next = n > 0 ? Number(n.toFixed(1)) : 0; rulerStartValue.current = next; setNumberText(next ? String(next) : ''); };
  const startMeasurement = (measurement: Measurement) => {
    setSelected(measurement); setShowHistory(false);
    const previousEntry = latestSelectedEntry(measurement);
    const previous = selectedValue(previousEntry, measurement);
    const initial = previous == null ? 0 : Number((measurement.kind === 'tape' && unit === 'in' ? previous / 2.54 : measurement.kind === 'composition' && measurement.field === 'weightKg' && weightUnit === 'lb' ? previous * 2.20462 : previous).toFixed(1));
    rulerStartValue.current = initial;
    setNumberText(initial ? String(initial) : '');
  };
  const adjust = (direction: -1 | 1) => {
    const step = selected?.kind === 'composition' ? selected.field === 'weightKg' ? (weightUnit === 'lb' ? 0.5 : 0.2) : 0.1 : unit === 'in' ? 0.5 : 1;
    const current = Number(numberText) || 0;
    setValue(Math.max(0, current + direction * step));
  };
  const changeUnit = (next: Unit) => {
    if (next === unit) return;
    const value = Number(numberText);
    if (Number.isFinite(value) && value > 0) setValue(next === 'in' ? value / 2.54 : value * 2.54);
    setUnit(next);
  };
  const changeWeightUnit = (next: 'lb' | 'kg') => {
    if (next === weightUnit) return;
    const value = Number(numberText);
    if (Number.isFinite(value) && value > 0) setValue(next === 'lb' ? value * 2.20462 : value / 2.20462);
    setWeightUnit(next);
  };
  const save = async () => {
    if (!selected) return;
    const value = Number(numberText);
    if (!Number.isFinite(value) || value <= 0) { Alert.alert('Enter a measurement', `Add a valid ${selected.kind === 'composition' ? selected.label.toLowerCase() : 'tape'} value before saving.`); return; }
    setSaving(true);
    try {
      const entry = selected.kind === 'tape'
        ? await saveTapeMeasurement(selected.field, unit === 'in' ? value * 2.54 : value)
        : await saveBodyCompositionMeasurement(selected.field, selected.field === 'weightKg' && weightUnit === 'lb' ? value / 2.20462 : value);
      onSaved(entry); setSelected(null);
    } catch (error) { Alert.alert('Could not save measurement', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setSaving(false); }
  };
  const latestWeight = history.filter(entry => entry.weightKg > 0).sort((a, b) => b.timestamp - a.timestamp)[0];
  const weightKg = latestWeight?.weightKg ?? profile?.weightKg;
  const latestBodyFat = history.filter(entry => typeof entry.bodyFatPercent === 'number').sort((a, b) => b.timestamp - a.timestamp)[0];
  const bodyFat = latestBodyFat?.bodyFatPercent ?? profile?.bodyFatPercent;
  const rulerTicks = Array.from({ length: 81 }, (_, index) => index);
  const parsedValue = Number(numberText) || 0;

  return <View style={{ gap: 16 }}>
    <View style={[styles.overview, { backgroundColor: c.card, borderColor: c.line }]}>
      <View style={styles.compositionRow}>
        {COMPOSITION_MEASUREMENTS.map(measurement => {
          const entry = currentByComposition(measurement.field);
          const value = entry ? entry[measurement.field] : measurement.field === 'weightKg' ? weightKg : profile?.bodyFatPercent;
          return <TouchableOpacity key={measurement.field} accessibilityRole="button" accessibilityLabel={`Add ${measurement.label} measurement`} onPress={() => startMeasurement(measurement)} style={[styles.compositionCard, { backgroundColor: c.surface }]}>
            <View style={[styles.compositionIcon, { backgroundColor: measurement.color }]}><Ionicons name={measurement.icon} size={23} color="#151A22" /></View>
            <Text style={[styles.compositionValue, { color: c.ink }]}>{displayComposition(value, measurement, weightUnit)}</Text>
            <Text style={[styles.weightLabel, { color: measurement.color }]}>{measurement.label.toUpperCase()}</Text>
            <Ionicons name="add-circle" size={19} color={measurement.color} />
          </TouchableOpacity>;
        })}
      </View>
      <View style={styles.measurementGrid}>
        {MEASUREMENTS.map(measurement => {
          const entry = currentByField(measurement.field);
          return <TouchableOpacity key={measurement.field} accessibilityRole="button" accessibilityLabel={`Add ${measurement.label} measurement`} onPress={() => startMeasurement(measurement)} style={styles.measurementTile}>
            <Image source={WORKOUT_MUSCLE_IMAGES[measurement.image]} resizeMode="contain" style={styles.muscleImage} />
            <View style={[styles.plusBox, { backgroundColor: measurement.color }]}><Ionicons name="add" size={22} color="#151A22" /></View>
            <Text style={[styles.tileValue, { color: c.ink }]}>{displayValue(valueFor(entry, measurement.field), unit)}</Text>
            <Text style={[styles.tileLabel, { color: measurement.color }]} numberOfLines={1}>{measurement.label.toUpperCase()}</Text>
          </TouchableOpacity>;
        })}
      </View>
      <View style={styles.unitRow}>
        <Text style={[styles.helper, { color: c.muted }]}>Tape measurements</Text>
        <View style={[styles.unitSwitch, { backgroundColor: c.surface }]}>
          {(['in', 'cm'] as Unit[]).map(option => <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected: unit === option }} onPress={() => changeUnit(option)} style={[styles.unitOption, unit === option && { backgroundColor: c.accent }]}><Text style={{ color: unit === option ? '#151A22' : c.ink, fontWeight: '800' }}>{option}</Text></TouchableOpacity>)}
        </View>
      </View>
    </View>

    <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => !saving && setSelected(null)}>
      <View style={styles.modalOverlay}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close measurement" onPress={() => !saving && setSelected(null)} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.sheet }]}>
          <View style={styles.handle} />
          <Text style={[styles.sheetTitle, { color: c.ink }]}>{selected?.label.toUpperCase()}</Text>
          {selected?.kind === 'tape'
            ? <Image source={WORKOUT_MUSCLE_IMAGES[selected.image]} resizeMode="contain" style={styles.sheetImage} />
            : <View style={[styles.compositionHero, { backgroundColor: c.surface }]}><Ionicons name={selected?.kind === 'composition' ? selected.icon : 'body-outline'} size={58} color={selected?.color ?? c.accent} /></View>}
          <Text style={[styles.lastValue, { color: c.muted }]}>Last: {selected ? formatSelected(selectedValue(latestSelectedEntry(selected), selected), selected) : '—'}</Text>
          <View style={styles.adjustRow}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Decrease measurement" onPress={() => adjust(-1)} style={[styles.adjustButton, { backgroundColor: c.surface }]}><Ionicons name="remove" size={24} color={c.accent} /></TouchableOpacity>
            <View style={{ alignItems: 'center', minWidth: 128 }}>
              <TextInput accessibilityLabel={`${selected?.label ?? 'Body'} measurement in ${selectedUnitLabel}`} value={numberText} onChangeText={text => { const clean = text.replace(',', '.').replace(/[^0-9.]/g, ''); setNumberText(clean); const parsed = Number(clean); if (Number.isFinite(parsed) && parsed > 0) rulerStartValue.current = parsed; }} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={c.muted} style={[styles.valueInput, { color: c.ink }]} />
              {selected?.kind === 'tape' && <View style={styles.unitChoices}>{(['in', 'cm'] as Unit[]).map(option => <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected: unit === option }} onPress={() => changeUnit(option)}><Text style={{ color: unit === option ? c.ink : c.muted, fontWeight: unit === option ? '800' : '500' }}>{option}</Text></TouchableOpacity>)}</View>}
              {selected?.kind === 'composition' && selected.field === 'weightKg' && <View style={styles.unitChoices}>{(['lb', 'kg'] as const).map(option => <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected: weightUnit === option }} onPress={() => changeWeightUnit(option)}><Text style={{ color: weightUnit === option ? c.ink : c.muted, fontWeight: weightUnit === option ? '800' : '500' }}>{option}</Text></TouchableOpacity>)}</View>}
              {selected?.kind === 'composition' && selected.field === 'bodyFatPercent' && <Text style={{ color: c.muted, marginTop: 3 }}>%</Text>}
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Increase measurement" onPress={() => adjust(1)} style={[styles.adjustButton, { backgroundColor: c.surface }]}><Ionicons name="add" size={24} color={c.accent} /></TouchableOpacity>
          </View>
          <ScrollView ref={rulerRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ruler} accessibilityLabel="Measurement ruler"
            onContentSizeChange={() => rulerRef.current?.scrollTo({ x: 40 * 12, animated: false })}
            onMomentumScrollEnd={event => {
              const steps = Math.round((event.nativeEvent.contentOffset.x - 40 * 12) / 12);
              const increment = selected?.kind === 'composition' && selected.field === 'weightKg' ? weightUnit === 'lb' ? 0.5 : 0.2 : selected?.kind === 'composition' ? 0.1 : 0.1;
              const next = Math.max(0, rulerStartValue.current + steps * increment);
              setValue(next); rulerStartValue.current = next; rulerRef.current?.scrollTo({ x: 40 * 12, animated: false });
            }}>
            {rulerTicks.map(index => <View key={index} style={styles.tickWrap}><View style={[styles.tick, { height: index % 10 === 0 ? 36 : index % 5 === 0 ? 27 : 20, backgroundColor: index === 40 ? c.accent : c.line }]} /></View>)}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" disabled={saving || parsedValue <= 0} onPress={() => void save()} style={[styles.saveButton, { backgroundColor: c.accent }, (saving || parsedValue <= 0) && { opacity: 0.55 }]}>
            {saving ? <ActivityIndicator color="#151A22" /> : <Text style={styles.saveText}>Save Measurement</Text>}
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showHistory }} onPress={() => setShowHistory(value => !value)} style={styles.historyToggle}><Text style={[styles.historyLabel, { color: c.ink }]}>{showHistory ? 'Hide' : 'Measurement'} History</Text></TouchableOpacity>
          {showHistory && <ScrollView style={{ maxHeight: 132, alignSelf: 'stretch' }} contentContainerStyle={{ gap: 8 }}>
            {fieldHistory.length ? fieldHistory.map(entry => <View key={`${entry.date}-${entry.timestamp}`} style={styles.historyRow}><Text style={{ color: c.ink }}>{new Date(entry.date).toLocaleDateString()}</Text><Text style={{ color: c.ink, fontWeight: '700' }}>{formatSelected(selectedValue(entry, selected!), selected!)}</Text></View>) : <Text style={{ color: c.muted, textAlign: 'center' }}>No previous measurements.</Text>}
          </ScrollView>}
        </View>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  overview: { borderRadius: 24, borderWidth: 1, padding: 16, gap: 20 }, compositionRow: { flexDirection: 'row', gap: 10 }, compositionCard: { flex: 1, alignItems: 'center', borderRadius: 18, minHeight: 136, paddingHorizontal: 8, paddingVertical: 13, gap: 5 }, compositionIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, compositionValue: { fontSize: 23, fontWeight: '800', fontVariant: ['tabular-nums'] }, compositionHero: { width: 116, height: 116, marginTop: 8, borderRadius: 58, alignItems: 'center', justifyContent: 'center' }, weightLabel: { fontSize: 14, fontWeight: '900', letterSpacing: 1.1 },
  measurementGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 }, measurementTile: { width: '24%', alignItems: 'center', gap: 5 }, muscleImage: { width: 54, height: 58 }, plusBox: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  tileValue: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] }, tileLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4 }, unitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, helper: { fontSize: 13, fontWeight: '600' }, unitSwitch: { flexDirection: 'row', borderRadius: 12, padding: 3 }, unitOption: { minWidth: 38, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' }, sheet: { maxHeight: '92%', minHeight: '78%', borderTopLeftRadius: 42, borderTopRightRadius: 42, paddingTop: 15, paddingHorizontal: 24, paddingBottom: 28, alignItems: 'center', gap: 13 }, handle: { width: 54, height: 5, borderRadius: 3, backgroundColor: '#87909B', marginBottom: 7 }, sheetTitle: { fontSize: 17, fontWeight: '800', letterSpacing: 0.5 }, sheetImage: { width: 138, height: 118, marginTop: 8 }, lastValue: { fontSize: 13, fontWeight: '700', backgroundColor: '#222D3B', borderRadius: 20, paddingHorizontal: 18, paddingVertical: 6 },
  adjustRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, marginTop: 6 }, adjustButton: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' }, valueInput: { minWidth: 124, padding: 0, fontSize: 38, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] }, unitChoices: { flexDirection: 'row', gap: 12, marginTop: -1 }, ruler: { alignItems: 'center', paddingHorizontal: 80, height: 56 }, tickWrap: { width: 11, height: 42, alignItems: 'center', justifyContent: 'flex-end' }, tick: { width: 1.5, borderRadius: 1 },
  saveButton: { width: '88%', minHeight: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 1 }, saveText: { color: '#151A22', fontSize: 17, fontWeight: '900' }, historyToggle: { paddingVertical: 6, marginTop: 1 }, historyLabel: { textDecorationLine: 'underline', fontWeight: '700', fontSize: 15 }, historyRow: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#627080', paddingVertical: 6 },
});
