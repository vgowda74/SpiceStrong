import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';
import { useAuth } from '@/src/auth/AuthProvider';
import { getBodyStatsHistory, lbsToKg, saveWeeklyBodyCheckIn, type BodyStatsEntry } from '@/services/fitnessProfileService';

const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
function sundayOf(date: Date) { const sunday = new Date(date); sunday.setHours(0, 0, 0, 0); sunday.setDate(sunday.getDate() - sunday.getDay()); return localDate(sunday); }
const MEASUREMENTS = [
  ['shouldersCm', 'Shoulders', 'shouldersCm'], ['chestCm', 'Chest', 'chestCm'], ['upperArmCm', 'Biceps / upper arm', 'upperArmCm'],
  ['abdomenCm', 'Abs / abdomen', 'abdomenCm'], ['waistCm', 'Waist', 'waistCm'], ['hipCm', 'Hips', 'hipCm'],
  ['forearmCm', 'Forearm', 'forearmCm'], ['thighCm', 'Thigh', 'thighCm'], ['calfCm', 'Calf', 'calfCm'],
] as const;

export default function BodyCheckInScreen() {
  const { session } = useAuth(); const owner = session?.user.id; const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const light = theme === 'performance';
  const colors = light ? { bg: '#F5F5F7', card: '#FFFFFF', ink: '#19191D', muted: '#74747C', line: '#E5E5E9', accent: '#1664D9' } : { bg: '#0F0F0F', card: '#1D1814', ink: '#F8F1E8', muted: '#C4B7AA', line: '#44352B', accent: '#E85D26' };
  const [weight, setWeight] = useState(''); const [bodyFat, setBodyFat] = useState(''); const [tape, setTape] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);
  const [guideVisible, setGuideVisible] = useState(false);
  useEffect(() => { let active = true; void getBodyStatsHistory(owner).then(history => {
    const entry = history.find(item => item.weekOf === sundayOf(new Date())) ?? history.find(item => !item.weekOf && item.date === sundayOf(new Date()));
    if (active && entry) {
      if (entry.weightKg > 0) setWeight(String(Math.round(entry.weightKg * 2.20462 * 10) / 10));
      setBodyFat(entry.bodyFatPercent == null ? '' : String(entry.bodyFatPercent));
      const next: Record<string, string> = {};
      for (const [key, , property] of MEASUREMENTS) { const value = entry[property]; if (typeof value === 'number') next[key] = String(Math.round(value / 2.54 * 10) / 10); }
      setTape(next);
    }
  }).catch(() => { if (active) Alert.alert('Could not load check-in', 'Your saved measurements could not be loaded.'); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [owner]);
  const save = async () => {
    const weightNumber = Number(weight); const bodyFatNumber = Number(bodyFat);
    if (!owner || !Number.isFinite(weightNumber) || weightNumber <= 0 || !Number.isFinite(bodyFatNumber) || bodyFatNumber <= 0 || bodyFatNumber >= 100) {
      Alert.alert('Check your entries', 'Enter a valid weight and body-fat percentage to continue.'); return;
    }
    const values: Record<string, number | undefined> = {};
    for (const [key, , property] of MEASUREMENTS) { const raw = tape[key]?.trim(); if (raw) { const value = Number(raw); if (!Number.isFinite(value) || value <= 0) { Alert.alert('Check your measurements', `Enter a valid ${MEASUREMENTS.find(item => item[0] === key)?.[1]?.toLowerCase()} measurement, or leave it blank.`); return; } values[property] = Math.round(value * 2.54 * 10) / 10; } }
    setSaving(true);
    try {
      const now = new Date(); const date = localDate(now);
      const entry: BodyStatsEntry = { date, weekOf: sundayOf(now), weightKg: lbsToKg(weightNumber), bodyFatPercent: bodyFatNumber, ...values, timestamp: now.getTime() };
      await saveWeeklyBodyCheckIn(entry, owner); router.back();
    } catch (error) { Alert.alert('Could not save check-in', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setSaving(false); }
  };
  const field = (label: string, value: string, onChangeText: (next: string) => void, unit: string, required = false) => <View style={styles.field} key={label}>
    <Text style={[styles.label, { color: colors.ink }]}>{label}{required ? ' *' : ''}</Text>
    <View style={[styles.inputWrap, { backgroundColor: colors.card, borderColor: colors.line }]}><TextInput accessibilityLabel={`${label}${required ? ', required' : ''}`} value={value} onChangeText={onChangeText} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={colors.muted} style={[styles.input, { color: colors.ink }]} editable={!saving} /><Text style={[styles.unit, { color: colors.muted }]}>{unit}</Text></View>
  </View>;
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={styles.header}><TouchableOpacity accessibilityRole="button" onPress={() => router.back()} style={[styles.back, { borderColor: colors.line }]}><Text style={{ color: colors.ink, fontWeight: '700' }}>Back</Text></TouchableOpacity><Text style={[styles.title, { color: colors.ink }]}>Weekly Check-in</Text><HomeButton /></View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={[styles.subtitle, { color: colors.muted }]}>Record your Sunday progress. Weight and body-fat percentage are required; tape measurements are optional.</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={[styles.section, { color: colors.ink }]}>Body composition</Text>
          {field('Weight', weight, setWeight, 'lb', true)}
          {field('Body fat', bodyFat, setBodyFat, '%', true)}
          <View style={styles.measurementHeading}><Text style={[styles.section, { color: colors.ink, marginTop: 10 }]}>Tape measurements</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Open tape measurement guide" onPress={() => setGuideVisible(true)} style={[styles.guideButton, { borderColor: colors.line }]}><Text style={[styles.guideButtonText, { color: colors.accent }]}>Guide</Text></TouchableOpacity></View>
          <Text style={{ color: colors.muted, marginBottom: 4 }}>Optional · inches</Text>
          <View style={styles.grid}>{MEASUREMENTS.map(([key, label]) => field(label, tape[key] ?? '', value => setTape(current => ({ ...current, [key]: value })), 'in'))}</View>
        </View>
        <Text style={[styles.note, { color: colors.muted }]}>Your check-in is saved to your account and counts for this week, including if you enter it after Sunday.</Text>
        <TouchableOpacity accessibilityRole="button" disabled={saving || loading} onPress={() => void save()} style={[styles.save, { backgroundColor: colors.accent }, (saving || loading) && { opacity: 0.6 }]}>
          {saving || loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>Save check-in</Text>}
        </TouchableOpacity>
      </ScrollView>
      <Modal visible={guideVisible} transparent animationType="fade" onRequestClose={() => setGuideVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable accessibilityLabel="Close measurement guide" style={StyleSheet.absoluteFill} onPress={() => setGuideVisible(false)} />
          <View accessibilityViewIsModal style={[styles.guideModal, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <View style={styles.guideHeader}><View style={{ flex: 1 }}><Text accessibilityRole="header" style={[styles.section, { color: colors.ink }]}>Tape-measure guide</Text><Text style={{ color: colors.muted, marginTop: 3 }}>Front view · tape level and snug</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close measurement guide and return to check-in" onPress={() => setGuideVisible(false)} style={[styles.closeButton, { borderColor: colors.line }]}><Text style={[styles.guideButtonText, { color: colors.ink }]}>Close</Text></TouchableOpacity></View>
            <ScrollView contentContainerStyle={styles.guideContent}>
              <Svg width={150} height={238} viewBox="0 0 150 238" accessibilityLabel="Body diagram with tape measurement locations">
                <Circle cx={75} cy={18} r={13} fill={colors.muted} opacity={0.55} />
                <Path d="M64 34h22l5 10 18 7 7 21-11 4-8-14-4 26 8 21-9 7-17-13-17 13-9-7 8-21-4-26-8 14-11-4 7-21 18-7z" fill={colors.muted} opacity={0.48} />
                <Path d="M58 108 69 114 67 153 60 182 49 180 54 150 52 122zM81 114l11-6 6 14-2 28 5 30-11 2-7-27-2-39z" fill={colors.muted} opacity={0.48} />
                <Path d="M47 53h56M49 72h52M52 91h47M54 122h43M58 151h37M54 178h41" stroke={colors.accent} strokeWidth={3} strokeLinecap="round" />
                <Line x1={45} y1={53} x2={19} y2={53} stroke={colors.accent} strokeWidth={1.5} /><Line x1={52} y1={72} x2={19} y2={72} stroke={colors.accent} strokeWidth={1.5} /><Line x1={52} y1={91} x2={19} y2={91} stroke={colors.accent} strokeWidth={1.5} />
                <Line x1={109} y1={54} x2={132} y2={54} stroke={colors.accent} strokeWidth={1.5} /><Line x1={111} y1={72} x2={132} y2={72} stroke={colors.accent} strokeWidth={1.5} />
                <Line x1={95} y1={151} x2={132} y2={151} stroke={colors.accent} strokeWidth={1.5} /><Line x1={96} y1={178} x2={132} y2={178} stroke={colors.accent} strokeWidth={1.5} />
              </Svg>
              <View style={styles.guideList}>{[
                ['Shoulders', 'Around the broadest point of your shoulders.'], ['Chest', 'Around your chest, tape level.'], ['Abs / abdomen', 'Around your abdomen at navel height.'],
                ['Waist', 'Around your natural waist.'], ['Hips', 'Around the fullest part of your hips.'],
                ['Upper arm', 'Midway shoulder to elbow; relaxed.'], ['Forearm', 'Widest point between elbow and wrist.'],
                ['Thigh', 'Around the upper thigh, same spot each time.'], ['Calf', 'Around the widest part of the lower leg.'],
              ].map(([label, detail]) => <View key={label} style={[styles.guideRow, { borderBottomColor: colors.line }]}><Text style={[styles.guideLabel, { color: colors.ink }]}>{label}</Text><Text style={[styles.guideDetail, { color: colors.muted }]}>{detail}</Text></View>)}</View>
              <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>Measure the same side and location each week. Keep the tape snug without compressing skin.</Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({ header: { minHeight: 58, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, back: { minWidth: 54, minHeight: 42, borderWidth: 1, borderRadius: 12, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 }, title: { fontSize: 20, fontWeight: '800' }, content: { padding: 16, paddingBottom: 32, gap: 14 }, subtitle: { fontSize: 14, lineHeight: 20 }, card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 10 }, section: { fontSize: 17, fontWeight: '800' }, measurementHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, guideButton: { marginTop: 10, minHeight: 36, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }, guideButtonText: { fontWeight: '800', fontSize: 13 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, field: { flexGrow: 1, flexBasis: '45%', minWidth: 130, gap: 5 }, label: { fontWeight: '700', fontSize: 14 }, inputWrap: { height: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 10 }, input: { flex: 1, fontSize: 17, minWidth: 0 }, unit: { fontSize: 13 }, note: { fontSize: 13, lineHeight: 18 }, save: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, saveText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 }, modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center', padding: 16 }, guideModal: { width: '100%', maxWidth: 440, maxHeight: '90%', borderWidth: 1, borderRadius: 22, padding: 16 }, guideHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }, closeButton: { minHeight: 42, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }, guideContent: { alignItems: 'center', gap: 8, paddingBottom: 8 }, guideList: { alignSelf: 'stretch' }, guideRow: { paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }, guideLabel: { width: 92, fontWeight: '800', fontSize: 13 }, guideDetail: { flex: 1, fontSize: 12, textAlign: 'right' } });
