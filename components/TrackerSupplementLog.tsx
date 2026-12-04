import { CardButton } from '@/components/CardButton';
import { Typography } from '@/src/theme/typography';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { ClipPath, Defs, Ellipse, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { accountId } from '@/services/accountData';
import { getTrackerSupplementLog, getTrackerSupplements, saveTrackerSupplementLog, saveTrackerSupplements, type TrackerSupplement } from '@/services/trackerSupplementService';
import { newId } from '@/src/workouts/domain';

function CapsuleFill({ progress, track, fill, border }: { progress: number; track: string; fill: string; border: string }) {
  const amount = Math.max(0, Math.min(1, progress));
  return <Svg width={42} height={76} viewBox="0 0 42 76" accessible={false}>
    <Defs>
      <ClipPath id="supplement-capsule"><Path d="M21 2C11 2 3 10 3 20v36c0 10 8 18 18 18s18-8 18-18V20c0-10-8-18-18-18Z" /></ClipPath>
      <LinearGradient id="capsule-top" x1="0" y1="0" x2="1" y2="0">
        <Stop offset="0" stopColor="#C5DDF3" />
        <Stop offset="0.28" stopColor="#F1F8FF" />
        <Stop offset="1" stopColor="#B6CDE3" />
      </LinearGradient>
      <LinearGradient id="capsule-bottom" x1="0" y1="0" x2="1" y2="0">
        <Stop offset="0" stopColor="#E9C77B" />
        <Stop offset="0.3" stopColor="#FFF2C9" />
        <Stop offset="1" stopColor="#E8C270" />
      </LinearGradient>
      <LinearGradient id="capsule-progress" x1="0" y1="0" x2="1" y2="0">
        <Stop offset="0" stopColor={fill} stopOpacity="0.25" />
        <Stop offset="0.48" stopColor={fill} stopOpacity="0.48" />
        <Stop offset="1" stopColor={fill} stopOpacity="0.27" />
      </LinearGradient>
    </Defs>
    <Ellipse cx={21} cy={73} rx={12} ry={2} fill="#000000" opacity={0.18} />
    <Path d="M21 2C11 2 3 10 3 20v36c0 10 8 18 18 18s18-8 18-18V20c0-10-8-18-18-18Z" fill="url(#capsule-top)" />
    <Rect x={3} y={38} width={36} height={36} fill="url(#capsule-bottom)" clipPath="url(#supplement-capsule)" />
    {amount > 0 && <Rect x={3} y={74 - 72 * amount} width={36} height={72 * amount} fill="url(#capsule-progress)" clipPath="url(#supplement-capsule)" />}
    <Path d="M21 2C11 2 3 10 3 20v36c0 10 8 18 18 18s18-8 18-18V20c0-10-8-18-18-18Z" fill="none" stroke={border} strokeWidth={1.8} />
    <Path d="M11 12c-3 3-4 7-4 12v28c0 7 2 12 5 15" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" opacity={0.76} />
    <Path d="M33 14c2 3 3 6 3 10v29c0 6-1 10-4 13" fill="none" stroke="#8B9FB1" strokeWidth={1.1} strokeLinecap="round" opacity={0.55} />
    <Line x1={4} y1={38} x2={38} y2={38} stroke="#8798A7" strokeWidth={1.5} opacity={0.82} />
    <Line x1={5} y1={36.8} x2={37} y2={36.8} stroke="#FFFFFF" strokeWidth={0.8} opacity={0.85} />
  </Svg>;
}

export function TrackerSupplementLog({ date, ink, secondary, track, card, border, accent }: {
  date: string; ink: string; secondary: string; track: string; card: string; border: string; accent: string;
}) {
  const [supplements, setSupplements] = useState<TrackerSupplement[]>([]);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [error, setError] = useState('');
  const progress = supplements.length ? checkedIds.filter(id => supplements.some(item => item.id === id)).length / supplements.length : 0;
  const countText = `${Math.min(supplements.length, checkedIds.filter(id => supplements.some(item => item.id === id)).length)} / ${supplements.length}`;
  const inkColor = useMemo(() => ink, [ink]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    void (async () => {
      const owner = await accountId();
      const [items, log] = await Promise.all([getTrackerSupplements(owner), getTrackerSupplementLog(date, owner)]);
      if (active) { setSupplements(items); setCheckedIds(log.checkedIds ?? []); }
    })().catch(() => { if (active) setError('Could not load supplements.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date]);

  const toggle = async (id: string) => {
    if (saving) return;
    const next = checkedIds.includes(id) ? checkedIds.filter(value => value !== id) : [...checkedIds, id];
    setCheckedIds(next); setSaving(true); setError('');
    try { await saveTrackerSupplementLog(date, next); }
    catch { setCheckedIds(checkedIds); setError('Could not save this checkmark. Try again.'); }
    finally { setSaving(false); }
  };

  const addSupplement = async () => {
    const cleanName = name.trim();
    if (!cleanName || saving) return;
    const item: TrackerSupplement = { id: newId(), name: cleanName, ...(dose.trim() ? { dose: dose.trim() } : {}) };
    setSaving(true); setError('');
    try {
      const next = [...supplements, item];
      await saveTrackerSupplements(next);
      setSupplements(next); setName(''); setDose('');
    } catch { setError('Could not add this supplement. Try again.'); }
    finally { setSaving(false); }
  };

  const removeSupplement = (item: TrackerSupplement) => Alert.alert(`Remove ${item.name}?`, 'This removes it from your supplement list.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => void (async () => {
      const next = supplements.filter(value => value.id !== item.id);
      const nextChecked = checkedIds.filter(value => value !== item.id);
      setSaving(true);
      try { await saveTrackerSupplements(next); await saveTrackerSupplementLog(date, nextChecked); setSupplements(next); setCheckedIds(nextChecked); }
      catch { setError('Could not remove this supplement. Try again.'); }
      finally { setSaving(false); }
    })() },
  ]);

  return <>
    <CardButton accessibilityRole="button" accessibilityLabel={`Supplements, ${countText} checked for ${date}`} accessibilityHint="Opens today's supplement checklist" onPress={() => setVisible(true)} style={styles.indicator}>
      <CapsuleFill progress={progress} track={track} fill={accent} border={border} />
      <Text style={[styles.label, { color: ink }]} numberOfLines={1}>Supplements</Text>
      <Text style={[styles.amount, { color: secondary }]} numberOfLines={1}>{countText}</Text>
    </CardButton>
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setVisible(false)} />
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: card, borderColor: border }]}>
          <View style={styles.heading}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={[styles.title, { color: inkColor }]}>Supplements</Text>
              <Text style={{ color: secondary, marginTop: 2 }}>{date} · {countText} taken</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Done with supplement checklist" disabled={saving} onPress={() => setVisible(false)} style={styles.done}>
              <Text style={[styles.doneText, { color: accent }]}>Done</Text>
            </TouchableOpacity>
          </View>
          {error ? <Text accessibilityRole="alert" style={{ color: '#D95D56' }}>{error}</Text> : null}
          {loading ? <ActivityIndicator accessibilityLabel="Loading supplements" color={accent} /> : <ScrollView style={{ maxHeight: 330 }} keyboardShouldPersistTaps="handled">
            {supplements.map(item => {
              const checked = checkedIds.includes(item.id);
              return <View key={item.id} style={[styles.row, { borderBottomColor: border }]}>
                <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={`Mark ${item.name} ${checked ? 'not taken' : 'taken'}`} disabled={saving} onPress={() => void toggle(item.id)} style={styles.checkboxRow}>
                  <View style={[styles.checkbox, { borderColor: checked ? accent : border, backgroundColor: checked ? accent : 'transparent' }]}>
                    {checked && <Ionicons name="checkmark" size={17} color="#FFFFFF" />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemName, { color: ink }]}>{item.name}</Text>
                    {item.dose ? <Text style={{ color: secondary, fontSize: 12, marginTop: 2 }}>{item.dose}</Text> : null}
                  </View>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} disabled={saving} onPress={() => removeSupplement(item)} style={styles.remove}>
                  <Ionicons name="trash-outline" size={17} color={secondary} />
                </TouchableOpacity>
              </View>;
            })}
          </ScrollView>}
          <View style={[styles.addBox, { backgroundColor: track, borderColor: border }]}>
            <TextInput accessibilityLabel="New supplement name" value={name} onChangeText={setName} placeholder="Add a supplement" placeholderTextColor={secondary} editable={!saving} returnKeyType="next" style={[styles.input, { color: ink, borderColor: border }]} />
            <TextInput accessibilityLabel="Supplement dose, optional" value={dose} onChangeText={setDose} placeholder="Dose (optional)" placeholderTextColor={secondary} editable={!saving} returnKeyType="done" onSubmitEditing={() => void addSupplement()} style={[styles.input, { color: ink, borderColor: border }]} />
            <TouchableOpacity accessibilityRole="button" disabled={!name.trim() || saving} onPress={() => void addSupplement()} style={[styles.addButton, { backgroundColor: accent }, (!name.trim() || saving) && { opacity: 0.55 }]}>
              <Ionicons name="add" size={18} color="#FFFFFF" /><Text style={styles.addText}>Add supplement</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  indicator: { width: 72, minHeight: 88, alignItems: 'center', justifyContent: 'center', gap: 1, transform: [{ translateX: 4 }] },
  label: { fontFamily: Typography.fontFamily, fontSize: 9, fontWeight: '700' },
  amount: { fontFamily: Typography.fontFamily, fontSize: 9, fontVariant: ['tabular-nums'] },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '90%', borderWidth: 1, borderRadius: 6, padding: 18, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontFamily: Typography.fontFamily, fontSize: 23, fontWeight: '700' },
  done: { minWidth: 52, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontFamily: Typography.fontFamily, fontWeight: '700', fontSize: 15 },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  checkboxRow: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 11 },
  checkbox: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  itemName: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600' },
  remove: { width: 42, height: 48, alignItems: 'center', justifyContent: 'center' },
  addBox: { borderWidth: 1, borderRadius: 6, padding: 10, gap: 8 },
  input: { minHeight: 42, borderWidth: 1, borderRadius: 6, paddingHorizontal: 10, fontFamily: Typography.fontFamily },
  addButton: { minHeight: 42, borderRadius: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  addText: { color: '#FFFFFF', fontFamily: Typography.fontFamily, fontWeight: '700' },
});
