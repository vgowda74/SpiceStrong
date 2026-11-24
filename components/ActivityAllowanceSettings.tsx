import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { DEFAULT_ACTIVITY_ALLOWANCE_SETTINGS, getActivityAllowanceSettings, saveActivityAllowanceSettings, type ActivityAllowanceSettings as AllowanceSettings } from '@/services/activityCalorieAllowanceService';

function numericInput(text: string): number | null {
  const trimmed = text.trim();
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

type ActivityAllowanceSettingsProps = {
  compact?: boolean;
  summary?: string;
  renderTrigger?: (open: (() => void) | undefined) => React.ReactNode;
};

export function ActivityAllowanceSettings({ compact = false, summary, renderTrigger }: ActivityAllowanceSettingsProps) {
  const owner = useAuth().session?.user.id;
  return owner ? <AllowanceSettingsContent key={owner} owner={owner} compact={compact} summary={summary} renderTrigger={renderTrigger} />
    : <>{renderTrigger?.(undefined)}</>;
}

function AllowanceSettingsContent({ owner, compact, summary, renderTrigger }: ActivityAllowanceSettingsProps & { owner: string; compact: boolean }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const insets = useSafeAreaInsets();
  const palette = light
    ? { card: '#FFFFFF', ink: '#172334', muted: '#46566B', border: '#D7E0EC', field: '#F3F6FA', accent: '#1664D9', error: '#B42318' }
    : { card: '#1D1814', ink: '#F8F1E8', muted: '#D8C8B8', border: '#49382D', field: '#0D0B09', accent: '#8F3A1F', error: '#FFB4A8' };
  const [saved, setSaved] = useState<AllowanceSettings | null>(null);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(DEFAULT_ACTIVITY_ALLOWANCE_SETTINGS.enabled);
  const [baseline, setBaseline] = useState(String(DEFAULT_ACTIVITY_ALLOWANCE_SETTINGS.baselineCalories));
  const [percent, setPercent] = useState(String(DEFAULT_ACTIVITY_ALLOWANCE_SETTINGS.creditPercent));
  const [error, setError] = useState('');
  const alive = useRef(false);
  const version = useRef(0);
  const savingRef = useRef(false);
  const load = useCallback(async () => {
    const operation = ++version.current;
    setLoading(true); setReady(false); setError('');
    try {
      const settings = await getActivityAllowanceSettings(owner);
      if (!alive.current || operation !== version.current) return;
      setSaved(settings); setEnabled(settings.enabled);
      setBaseline(String(settings.baselineCalories)); setPercent(String(settings.creditPercent));
      setReady(true);
    } catch {
      if (alive.current && operation === version.current) setError('Could not load your allowance settings. Try again.');
    } finally {
      if (alive.current && operation === version.current) setLoading(false);
    }
  }, [owner]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => { alive.current = false; version.current += 1; };
  }, [load]);
  const open = () => {
    if (savingRef.current) return;
    setVisible(true);
    void load();
  };
  const close = () => {
    if (savingRef.current) return;
    version.current += 1;
    Keyboard.dismiss(); setVisible(false); setLoading(false); setError('');
  };
  const baselineValue = numericInput(baseline);
  const percentValue = numericInput(percent);
  const validValues = baselineValue !== null && baselineValue >= 0 && baselineValue <= 100000
    && percentValue !== null && percentValue >= 0 && percentValue <= 100;
  const roundedBaseline = baselineValue === null ? 0 : Math.round(baselineValue);
  const roundedPercent = percentValue === null ? 0 : Math.round(percentValue * 10) / 10;
  const example = Math.round(Math.max(0, 1400 - roundedBaseline) * roundedPercent / 100);
  const save = async () => {
    if (!ready || loading || savingRef.current) return;
    if (!validValues) {
      setError('Enter a baseline from 0 to 100,000 calories and a percentage from 0 to 100.');
      return;
    }
    const settings: AllowanceSettings = { enabled, baselineCalories: roundedBaseline, creditPercent: roundedPercent };
    const operation = ++version.current;
    savingRef.current = true; setSaving(true); setError('');
    try {
      await saveActivityAllowanceSettings(settings, owner);
      if (!alive.current || operation !== version.current) return;
      setSaved(settings); Keyboard.dismiss(); setVisible(false);
    } catch {
      if (alive.current && operation === version.current) setError('Could not save your allowance settings. Your edits are still here.');
    } finally {
      savingRef.current = false;
      if (alive.current && operation === version.current) setSaving(false);
    }
  };
  const disabled = !ready || loading || saving;
  const triggerSummary = loading ? 'Loading…' : saved
    ? saved.enabled ? `${saved.creditPercent}% above ${saved.baselineCalories.toLocaleString()} active cal` : 'Off · optional'
    : 'Tap to set up';
  const textStyle = { fontFamily: Typography.fontFamily, color: palette.ink };
  return <>
    {renderTrigger ? renderTrigger(open) : <TouchableOpacity accessibilityRole="button" accessibilityLabel="Extra activity allowance settings" accessibilityHint="Adjust the optional activity baseline and credit percentage"
      onPress={open} hitSlop={compact ? 5 : undefined} activeOpacity={0.8}
      style={compact ? styles.compactTrigger : [styles.fullTrigger, { backgroundColor: palette.card, borderColor: palette.border }]}>
      <Ionicons name="settings-outline" size={compact ? 18 : 22} color={compact ? palette.muted : palette.accent} />
      {!compact && <>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[textStyle, { fontSize: Typography.label, fontWeight: '700' }]}>Extra activity allowance</Text>
          <Text style={[textStyle, { color: palette.muted, fontSize: Typography.caption }]}>{triggerSummary}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={palette.muted} />
      </>}
    </TouchableOpacity>}
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={[styles.backdrop, { paddingTop: Math.max(20, insets.top), paddingBottom: Math.max(20, insets.bottom) }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.headingRow}>
            <Text accessibilityRole="header" style={[textStyle, { flex: 1, fontSize: Typography.cardTitle, fontWeight: '700' }]}>Extra activity allowance</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close activity allowance settings" disabled={saving} onPress={close} style={[styles.closeButton, { opacity: saving ? 0.4 : 1 }]}>
              <Ionicons name="close" size={22} color={palette.ink} />
            </TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            {!!summary && <Text style={[textStyle, styles.explanation, { color: palette.muted }]}>{summary}</Text>}
            {loading && <View style={styles.loadingRow}><ActivityIndicator color={palette.accent} /><Text style={[textStyle, { color: palette.muted }]}>Loading settings…</Text></View>}
            <View style={styles.enableRow}>
              <Text style={[textStyle, { flex: 1, fontSize: Typography.label, fontWeight: '600' }]}>Enable allowance</Text>
              <Switch accessibilityLabel="Enable extra activity allowance" disabled={disabled} value={enabled} onValueChange={setEnabled}
                trackColor={{ false: light ? '#B8C4D3' : '#75665A', true: palette.accent }} thumbColor="#FFFFFF" ios_backgroundColor={light ? '#B8C4D3' : '#75665A'} />
            </View>
            <View style={styles.inputRow}>
              <View style={styles.field}>
                <Text style={[textStyle, styles.fieldLabel]}>Routine baseline (cal)</Text>
                <TextInput accessibilityLabel="Routine activity baseline in calories" value={baseline} onChangeText={setBaseline} editable={!disabled}
                  keyboardType="decimal-pad" maxLength={12} selectTextOnFocus style={[styles.input, textStyle, { backgroundColor: palette.field, borderColor: palette.border }]} />
              </View>
              <View style={[styles.field, { flex: 0.65 }]}>
                <Text style={[textStyle, styles.fieldLabel]}>Credit (%)</Text>
                <TextInput accessibilityLabel="Extra activity credit percentage" value={percent} onChangeText={setPercent} editable={!disabled}
                  keyboardType="decimal-pad" maxLength={8} selectTextOnFocus style={[styles.input, textStyle, { backgroundColor: palette.field, borderColor: palette.border }]} />
              </View>
            </View>
            <Text style={[textStyle, styles.explanation, { color: palette.muted }]}>Estimated allowance. Set the baseline to activity already included in your base calorie goal; avoid counting workouts twice.</Text>
            <View style={[styles.formula, { backgroundColor: palette.field }]}>
              <Text style={[textStyle, { fontSize: Typography.caption, fontWeight: '600' }]}>{validValues ? `max(0, daily active − ${roundedBaseline.toLocaleString()}) × ${roundedPercent}%` : 'max(0, daily active − baseline) × credit %'}</Text>
              <Text style={[textStyle, { color: palette.muted, fontSize: Typography.caption }]}>{validValues ? `Example: 1,400 active cal → ${example.toLocaleString()} extra cal` : 'Enter valid values to preview the allowance.'}</Text>
            </View>
            <Text style={[textStyle, { color: palette.muted, fontSize: Typography.caption }]}>Your base calorie and macro goals stay the same.</Text>
            <Text style={[textStyle, { color: palette.muted, fontSize: Typography.caption }]}>Changes apply to all dates, including past days with recorded activity. Each day uses its own activity total; days without activity data show the base goal.</Text>
            {!!error && <Text accessibilityLiveRegion="polite" style={[textStyle, { color: palette.error, fontSize: Typography.label }]}>{error}</Text>}
            {!loading && !ready && <TouchableOpacity accessibilityRole="button" onPress={() => { void load(); }} style={styles.retryButton}><Text style={[textStyle, { color: light ? palette.accent : '#E8A87C', fontWeight: '700' }]}>Retry</Text></TouchableOpacity>}
          </ScrollView>
          <View style={[styles.actions, { borderTopColor: palette.border }]}>
            <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={close} style={[styles.action, { opacity: saving ? 0.4 : 1 }]}>
              <Text style={[textStyle, { fontWeight: '600' }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={() => { void save(); }} style={[styles.action, { backgroundColor: palette.accent, opacity: disabled ? 0.5 : 1 }]}>
              <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' }}>{saving ? 'Saving…' : 'Save'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  compactTrigger: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  fullTrigger: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  dialog: { width: '100%', maxWidth: 380, maxHeight: '90%', borderWidth: 1, borderRadius: 20, overflow: 'hidden', flexShrink: 1 },
  headingRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, paddingTop: 8 },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 18, paddingBottom: 16, gap: 12 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  enableRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  inputRow: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, gap: 6 },
  fieldLabel: { fontSize: Typography.caption, fontWeight: '600' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, fontSize: Typography.body },
  explanation: { fontSize: Typography.caption, lineHeight: 18 },
  formula: { padding: 10, borderRadius: 10, gap: 5 },
  retryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, padding: 12 },
  action: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
