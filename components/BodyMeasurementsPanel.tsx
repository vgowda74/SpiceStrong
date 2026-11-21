import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { WORKOUT_MUSCLE_IMAGES } from '@/src/workouts/muscleImages';
import { saveTapeMeasurement, type BodyStatsEntry, type FitnessProfile, type TapeMeasurementField } from '@/services/fitnessProfileService';

type Unit = 'in' | 'cm';
type Measurement = { field: TapeMeasurementField; label: string; image: keyof typeof WORKOUT_MUSCLE_IMAGES; color: string };
const MEASUREMENTS: Measurement[] = [
  { field: 'upperArmCm', label: 'Biceps', image: 'biceps', color: '#E252AF' },
  { field: 'abdomenCm', label: 'Abs', image: 'abs', color: '#39CF67' },
  { field: 'waistCm', label: 'Waist', image: 'abs', color: '#F29A75' },
  { field: 'chestCm', label: 'Chest', image: 'chest', color: '#50BDF2' },
  { field: 'shouldersCm', label: 'Shoulders', image: 'shoulders', color: '#A397FF' },
  { field: 'thighCm', label: 'Thigh', image: 'quads', color: '#7DD3A4' },
  { field: 'calfCm', label: 'Calf', image: 'calves', color: '#D2F34E' },
  { field: 'hipCm', label: 'Hips', image: 'hips', color: '#F1B34C' },
];
const valueFor = (entry: BodyStatsEntry | undefined, field: TapeMeasurementField) => entry?.[field];
const displayValue = (valueCm: number | undefined, unit: Unit) => valueCm == null ? '—' : `${(unit === 'in' ? valueCm / 2.54 : valueCm).toFixed(1)} ${unit}`;

export function BodyMeasurementsPanel({ profile, history, onSaved }: { profile: FitnessProfile | null; history: BodyStatsEntry[]; onSaved: (entry: BodyStatsEntry) => void }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = light
    ? { bg: '#F3F5F8', card: '#FFFFFF', ink: '#18202B', muted: '#758090', line: '#DDE3EA', accent: '#FFD500', sheet: '#17212D', surface: '#222D3B' }
    : { bg: '#0F0F0F', card: '#171E27', ink: '#F7F8FA', muted: '#A8B0BA', line: '#313B47', accent: '#FFD500', sheet: '#17212D', surface: '#222D3B' };
  const [unit, setUnit] = useState<Unit>('in');
  const [selected, setSelected] = useState<Measurement | null>(null);
  const [numberText, setNumberText] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const rulerRef = useRef<ScrollView>(null);
  const rulerStartValue = useRef(0);
  const fieldHistory = useMemo(() => selected ? history.filter(entry => typeof valueFor(entry, selected.field) === 'number')
    .sort((a, b) => b.timestamp - a.timestamp) : [], [history, selected]);
  const currentByField = (field: TapeMeasurementField) => history.filter(entry => typeof valueFor(entry, field) === 'number')
    .sort((a, b) => b.timestamp - a.timestamp)[0];
  const setValue = (n: number) => { const next = n > 0 ? Number(n.toFixed(1)) : 0; rulerStartValue.current = next; setNumberText(next ? String(next) : ''); };
  const startMeasurement = (measurement: Measurement) => {
    setSelected(measurement); setShowHistory(false);
    const previous = valueFor(currentByField(measurement.field), measurement.field);
    const initial = previous == null ? 0 : Number((unit === 'in' ? previous / 2.54 : previous).toFixed(1));
    rulerStartValue.current = initial;
    setNumberText(initial ? String(initial) : '');
  };
  const adjust = (direction: -1 | 1) => {
    const step = unit === 'in' ? 0.5 : 1;
    const current = Number(numberText) || 0;
    setValue(Math.max(0, current + direction * step));
  };
  const changeUnit = (next: Unit) => {
    if (next === unit) return;
    const value = Number(numberText);
    if (Number.isFinite(value) && value > 0) setValue(next === 'in' ? value / 2.54 : value * 2.54);
    setUnit(next);
  };
  const save = async () => {
    if (!selected) return;
    const value = Number(numberText);
    if (!Number.isFinite(value) || value <= 0) { Alert.alert('Enter a measurement', 'Add a tape measurement before saving.'); return; }
    setSaving(true);
    try {
      const entry = await saveTapeMeasurement(selected.field, unit === 'in' ? value * 2.54 : value);
      onSaved(entry); setSelected(null);
    } catch (error) { Alert.alert('Could not save measurement', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setSaving(false); }
  };
  const latestWeight = history.filter(entry => entry.weightKg > 0).sort((a, b) => b.timestamp - a.timestamp)[0];
  const weightKg = latestWeight?.weightKg ?? profile?.weightKg;
  const weightLb = weightKg ? weightKg * 2.20462 : null;
  const rulerTicks = Array.from({ length: 81 }, (_, index) => index);
  const parsedValue = Number(numberText) || 0;

  return <View style={{ gap: 16 }}>
    <View style={[styles.overview, { backgroundColor: c.card, borderColor: c.line }]}>
      <View style={styles.weightCard}>
        <Text style={[styles.weightValue, { color: c.ink }]}>{weightLb == null ? '—' : `${weightLb.toFixed(1)}`}<Text style={styles.weightUnit}> lb</Text></Text>
        <Text style={[styles.weightLabel, { color: c.accent }]}>WEIGHT</Text>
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
          <Image source={selected ? WORKOUT_MUSCLE_IMAGES[selected.image] : WORKOUT_MUSCLE_IMAGES.full_body} resizeMode="contain" style={styles.sheetImage} />
          <Text style={[styles.lastValue, { color: c.muted }]}>Last: {selected ? displayValue(valueFor(currentByField(selected.field), selected.field), unit) : '—'}</Text>
          <View style={styles.adjustRow}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Decrease measurement" onPress={() => adjust(-1)} style={[styles.adjustButton, { backgroundColor: c.surface }]}><Ionicons name="remove" size={24} color={c.accent} /></TouchableOpacity>
            <View style={{ alignItems: 'center', minWidth: 128 }}>
              <TextInput accessibilityLabel={`${selected?.label ?? 'Body'} measurement in ${unit}`} value={numberText} onChangeText={text => { const clean = text.replace(',', '.').replace(/[^0-9.]/g, ''); setNumberText(clean); const parsed = Number(clean); if (Number.isFinite(parsed) && parsed > 0) rulerStartValue.current = parsed; }} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={c.muted} style={[styles.valueInput, { color: c.ink }]} />
              <View style={styles.unitChoices}>{(['in', 'cm'] as Unit[]).map(option => <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected: unit === option }} onPress={() => changeUnit(option)}><Text style={{ color: unit === option ? c.ink : c.muted, fontWeight: unit === option ? '800' : '500' }}>{option}</Text></TouchableOpacity>)}</View>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Increase measurement" onPress={() => adjust(1)} style={[styles.adjustButton, { backgroundColor: c.surface }]}><Ionicons name="add" size={24} color={c.accent} /></TouchableOpacity>
          </View>
          <ScrollView ref={rulerRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ruler} accessibilityLabel="Measurement ruler"
            onContentSizeChange={() => rulerRef.current?.scrollTo({ x: 40 * 12, animated: false })}
            onMomentumScrollEnd={event => {
              const steps = Math.round((event.nativeEvent.contentOffset.x - 40 * 12) / 12);
              const next = Math.max(0, rulerStartValue.current + steps * (unit === 'in' ? 0.1 : 0.1));
              setValue(next); rulerStartValue.current = next; rulerRef.current?.scrollTo({ x: 40 * 12, animated: false });
            }}>
            {rulerTicks.map(index => <View key={index} style={styles.tickWrap}><View style={[styles.tick, { height: index % 10 === 0 ? 36 : index % 5 === 0 ? 27 : 20, backgroundColor: index === 40 ? c.accent : c.line }]} /></View>)}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" disabled={saving || parsedValue <= 0} onPress={() => void save()} style={[styles.saveButton, { backgroundColor: c.accent }, (saving || parsedValue <= 0) && { opacity: 0.55 }]}>
            {saving ? <ActivityIndicator color="#151A22" /> : <Text style={styles.saveText}>Save Measurement</Text>}
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showHistory }} onPress={() => setShowHistory(value => !value)} style={styles.historyToggle}><Text style={[styles.historyLabel, { color: c.ink }]}>{showHistory ? 'Hide' : 'Measurement'} History</Text></TouchableOpacity>
          {showHistory && <ScrollView style={{ maxHeight: 132, alignSelf: 'stretch' }} contentContainerStyle={{ gap: 8 }}>
            {fieldHistory.length ? fieldHistory.map(entry => <View key={`${entry.date}-${entry.timestamp}`} style={styles.historyRow}><Text style={{ color: c.ink }}>{new Date(entry.date).toLocaleDateString()}</Text><Text style={{ color: c.ink, fontWeight: '700' }}>{displayValue(valueFor(entry, selected!.field), unit)}</Text></View>) : <Text style={{ color: c.muted, textAlign: 'center' }}>No previous measurements.</Text>}
          </ScrollView>}
        </View>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  overview: { borderRadius: 24, borderWidth: 1, padding: 16, gap: 20 }, weightCard: { alignSelf: 'center', alignItems: 'center', backgroundColor: '#25303D', borderRadius: 20, minWidth: 180, paddingHorizontal: 25, paddingVertical: 14, gap: 4 },
  weightValue: { fontSize: 34, fontWeight: '800', fontVariant: ['tabular-nums'] }, weightUnit: { fontSize: 18, fontWeight: '600' }, weightLabel: { fontSize: 16, fontWeight: '900', letterSpacing: 1.1 },
  measurementGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 }, measurementTile: { width: '24%', alignItems: 'center', gap: 5 }, muscleImage: { width: 54, height: 58 }, plusBox: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  tileValue: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] }, tileLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4 }, unitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, helper: { fontSize: 13, fontWeight: '600' }, unitSwitch: { flexDirection: 'row', borderRadius: 12, padding: 3 }, unitOption: { minWidth: 38, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' }, sheet: { maxHeight: '92%', minHeight: '78%', borderTopLeftRadius: 42, borderTopRightRadius: 42, paddingTop: 15, paddingHorizontal: 24, paddingBottom: 28, alignItems: 'center', gap: 13 }, handle: { width: 54, height: 5, borderRadius: 3, backgroundColor: '#87909B', marginBottom: 7 }, sheetTitle: { fontSize: 17, fontWeight: '800', letterSpacing: 0.5 }, sheetImage: { width: 138, height: 118, marginTop: 8 }, lastValue: { fontSize: 13, fontWeight: '700', backgroundColor: '#222D3B', borderRadius: 20, paddingHorizontal: 18, paddingVertical: 6 },
  adjustRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, marginTop: 6 }, adjustButton: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' }, valueInput: { minWidth: 124, padding: 0, fontSize: 38, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] }, unitChoices: { flexDirection: 'row', gap: 12, marginTop: -1 }, ruler: { alignItems: 'center', paddingHorizontal: 80, height: 56 }, tickWrap: { width: 11, height: 42, alignItems: 'center', justifyContent: 'flex-end' }, tick: { width: 1.5, borderRadius: 1 },
  saveButton: { width: '88%', minHeight: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 1 }, saveText: { color: '#151A22', fontSize: 17, fontWeight: '900' }, historyToggle: { paddingVertical: 6, marginTop: 1 }, historyLabel: { textDecorationLine: 'underline', fontWeight: '700', fontSize: 15 }, historyRow: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#627080', paddingVertical: 6 },
});
