import { CardButton } from '@/components/CardButton';
import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { accountId, readRecord, saveRecords } from '@/services/accountData';
import { supabase } from '@/services/supabase';
import Svg, { ClipPath, Defs, Path, Rect } from 'react-native-svg';
import { useTrackerDay } from '@/services/subscriptionService';

const ML_PER_US_FL_OZ = 29.5735295625;
const DEFAULT_GOAL_ML = 2000;
const GOAL_KEY = 'water_goal_ml';
const CUP_PATH = 'M5 4 H35 L31 37 Q30.6 40 27 40 H13 Q9.4 40 9 37 Z';
const EDIT_MODES = { add: 'Add water', total: 'Edit total', goal: 'Daily goal' } as const;
type EditMode = keyof typeof EDIT_MODES;
type Unit = 'mL' | 'fl oz';

function inUnit(ml: number, unit: Unit) {
  return unit === 'mL' ? ml : ml / ML_PER_US_FL_OZ;
}

function amountText(ml: number, unit: Unit) {
  return inUnit(ml, unit).toLocaleString(undefined, { maximumFractionDigits: unit === 'mL' ? 0 : 1 });
}

function WaterCup({ progress, color, track }: { progress: number; color: string; track: string }) {
  const level = 36 * Math.min(1, Math.max(0, progress));
  return (
    <Svg width={40} height={44} viewBox="0 0 40 44" accessible={false}>
      <Defs><ClipPath id="cup"><Path d={CUP_PATH} /></ClipPath></Defs>
      <Path d={CUP_PATH} fill={track} />
      <Rect x={4} y={40 - level} width={32} height={level} fill={color} clipPath="url(#cup)" />
      <Path d={CUP_PATH} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
    </Svg>
  );
}

/** Keyed by the tracker's selected date so each entry stays with the day being edited. */
export function TrackerWaterLog({ date, ink, secondary, track, accent, card, border, waterColor }: {
  date: string; ink: string; secondary: string; track: string; accent: string;
  card: string; border: string; waterColor: string;
}) {
  const [total, setTotal] = useState(0);
  const [goal, setGoal] = useState(DEFAULT_GOAL_ML);
  const [unit, setUnit] = useState<Unit>('mL');
  const [mode, setMode] = useState<EditMode>('add');
  const [amount, setAmount] = useState('250');
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const locked = useRef(false);
  const mounted = useRef(true);
  const ownerRef = useRef('');

  useEffect(() => {
    mounted.current = true;
    let active = true;
    setLoadFailed(false);
    setReady(false);
    accountId().then(async owner => {
      if (active) ownerRef.current = owner;
      return Promise.all([readRecord<number>(owner, 'water', date), readRecord<number>(owner, 'profile', GOAL_KEY)]);
    }).then(([storedTotal, storedGoal]) => {
      const value = Number(storedTotal ?? 0);
      if (!Number.isFinite(value) || value < 0) throw new Error('Invalid water log');
      const target = Number(storedGoal);
      if (active) {
        setTotal(value);
        setGoal(Number.isFinite(target) && target > 0 ? target : DEFAULT_GOAL_ML);
        setReady(true);
      }
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; mounted.current = false; };
  }, [date, attempt]);

  const selectMode = (next: EditMode) => {
    setMode(next);
    if (next === 'add') setAmount(unit === 'mL' ? '250' : '8');
    else setAmount(String(Number(inUnit(next === 'goal' ? goal : total, unit).toFixed(2))));
  };
  const selectUnit = (next: Unit) => {
    if (unit === next) return;
    if (amount.trim() && Number.isFinite(Number(amount))) {
      const ml = unit === 'mL' ? Number(amount) : Number(amount) * ML_PER_US_FL_OZ;
      setAmount(String(Number(inUnit(ml, next).toFixed(2))));
    }
    setUnit(next);
  };
  const close = () => {
    if (locked.current) return;
    Keyboard.dismiss();
    setVisible(false);
  };
  const save = async (quantity: string) => {
    if (!ready || locked.current) return;
    const ml = Number(quantity) * (unit === 'mL' ? 1 : ML_PER_US_FL_OZ);
    const next = Math.round((mode === 'add' ? total + ml : ml) * 100) / 100;
    if (!quantity.trim() || !Number.isFinite(next) || ml < 0 ||
        (mode === 'goal' && next === 0) || (mode === 'add' && (next <= total || ml > 10000))) {
      const message = mode === 'add' ? `Enter a positive amount up to ${unit === 'mL' ? '10,000 mL' : '338 fl oz'}.`
        : mode === 'goal' ? 'Enter a goal greater than zero.' : 'Enter zero or a positive total.';
      Alert.alert('Check water amount', message);
      return;
    }
    locked.current = true;
    setSaving(true);
    try {
      if (mode === 'goal') {
        await saveRecords(ownerRef.current, [{ kind: 'profile', id: GOAL_KEY, value: next }]);
        if (mounted.current) setGoal(next);
      } else {
        await useTrackerDay(date);
        let saved = next;
        if (mode === 'add') {
          if (await accountId() !== ownerRef.current) throw new Error('Your account changed.');
          const { data, error } = await supabase.rpc('add_tracker_water', { tracker_date: date, amount_ml: Math.round(ml * 100) / 100 });
          if (error) throw new Error(error.message);
          saved = Number(data);
        } else {
          await saveRecords(ownerRef.current, [{ kind: 'water', id: date, day: date, value: next }]);
        }
        if (mounted.current) setTotal(saved);
      }
      Keyboard.dismiss();
      if (mounted.current && mode !== 'add') selectMode('add');
    } catch (error) {
      if (mounted.current) Alert.alert('Could not save water', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      locked.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const quickAmount = unit === 'mL' ? '250' : '8';
  const progressText = ready ? `${amountText(total, unit)} / ${amountText(goal, unit)} ${unit}` : '—';
  const fieldLabel = mode === 'add' ? 'Amount to add' : mode === 'total' ? 'Total for this day' : 'Daily water goal';

  return (
    <>
      <CardButton style={[styles.indicator, { borderLeftColor: border }]} accessibilityRole="button"
        accessibilityLabel={ready ? `Water, ${amountText(total, unit)} of ${amountText(goal, unit)} ${unit}` : 'Water'}
        accessibilityHint="Opens the water log" onPress={() => { selectMode('add'); setVisible(true); }}>
        <WaterCup progress={ready ? total / goal : 0} color={waterColor} track={track} />
        <Text style={[styles.indicatorLabel, { color: ink }]}>Water</Text>
        <Text style={[styles.indicatorAmount, { color: secondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
          {progressText}
        </Text>
      </CardButton>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
          <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: card }]}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={[styles.title, { color: ink }]}>Water log</Text>
                <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={close} style={styles.done}>
                  <Text style={[styles.actionText, { color: ink }]}>Done</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.progress}>
                <WaterCup progress={ready ? total / goal : 0} color={waterColor} track={track} />
                <View style={styles.progressCopy}>
                  <Text style={{ color: secondary }}>{date}</Text>
                  <Text accessibilityLiveRegion="polite" style={[styles.total, { color: ink }]}>{progressText}</Text>
                </View>
              </View>
              {loadFailed ? (
                <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.control}>
                  <Text style={{ color: ink }}>Could not load water. Tap to retry.</Text>
                </TouchableOpacity>
              ) : !ready ? <Text style={{ color: secondary }}>Loading water log…</Text> : (
                <>
                  <View accessibilityRole="radiogroup" accessibilityLabel="Water action" style={[styles.segment, { backgroundColor: track }]}>
                    {(Object.keys(EDIT_MODES) as EditMode[]).map(option => (
                      <TouchableOpacity key={option} accessibilityRole="radio" accessibilityState={{ checked: mode === option }}
                        disabled={saving} onPress={() => selectMode(option)} style={[styles.option, mode === option && { backgroundColor: card }]}>
                        <Text style={[styles.optionText, { color: ink }]}>{EDIT_MODES[option]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.fieldHeader}>
                    <Text style={[styles.fieldLabel, { color: ink }]}>{fieldLabel}</Text>
                    <View accessibilityRole="radiogroup" accessibilityLabel="Water units" style={styles.units}>
                      {(['mL', 'fl oz'] as const).map(option => (
                        <TouchableOpacity key={option} accessibilityRole="radio" accessibilityState={{ checked: unit === option }}
                          accessibilityLabel={option === 'mL' ? 'Milliliters' : 'US fluid ounces'} disabled={saving} onPress={() => selectUnit(option)}
                          style={[styles.unit, { backgroundColor: unit === option ? accent : track }]}>
                          <Text style={{ fontFamily: Typography.fontFamily, color: unit === option ? '#FFFFFF' : ink, fontWeight: '600' }}>{option}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                  <TextInput accessibilityLabel={`${fieldLabel} in ${unit}`} value={amount} onChangeText={text => {
                    const normalized = text.replace(',', '.');
                    if (/^\d*(\.\d{0,2})?$/.test(normalized)) setAmount(normalized);
                  }} editable={!saving} selectTextOnFocus keyboardType="decimal-pad" maxLength={8}
                    style={[styles.input, { color: ink, backgroundColor: track }]} />
                  <View style={styles.actions}>
                    {mode === 'add' && (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Quick add ${quickAmount} ${unit} of water`}
                        disabled={saving} onPress={() => void save(quickAmount)} style={[styles.control, { backgroundColor: track }]}>
                        <Text style={[styles.actionText, { color: ink }]}>+ {quickAmount} {unit}</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={() => void save(amount)}
                      style={[styles.control, { flex: 1, backgroundColor: accent }]}>
                      <Text style={[styles.actionText, { color: '#FFFFFF' }]}>
                        {saving ? 'Saving…' : mode === 'add' ? 'Log water' : mode === 'goal' ? 'Save goal' : 'Save total'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  indicator: { width: '26%', minWidth: 82, maxWidth: 108, minHeight: 80, borderLeftWidth: 0, paddingLeft: 2, justifyContent: 'center', alignItems: 'center', gap: 3 },
  indicatorLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '600' },
  indicatorAmount: { fontFamily: Typography.fontFamily, alignSelf: 'stretch', fontSize: 11, textAlign: 'center', fontVariant: ['tabular-nums'] },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.48)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '90%', borderRadius: 6, overflow: 'hidden' },
  content: { padding: 20, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: Typography.fontFamily, fontSize: Typography.pageTitle, fontWeight: '700', flexShrink: 1 },
  done: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  progressCopy: { flex: 1, gap: 3 },
  total: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', fontVariant: ['tabular-nums'] },
  segment: { flexDirection: 'row', borderRadius: 6, padding: 3 },
  option: { flex: 1, borderRadius: 6, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  optionText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '600', textAlign: 'center' },
  fieldHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  fieldLabel: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 15, fontWeight: '600' },
  units: { flexDirection: 'row', gap: 4 },
  unit: { minWidth: 46, minHeight: 44, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  input: { fontFamily: Typography.fontFamily, minHeight: 48, paddingHorizontal: 14, borderRadius: 6, fontSize: Typography.cardTitle },
  actions: { flexDirection: 'row', gap: 8 },
  control: { minHeight: 48, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  actionText: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', textAlign: 'center' },
});
