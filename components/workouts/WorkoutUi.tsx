import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Colors, Spacing } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { readNumber } from '@/src/workouts/domain';
import type { SetValues } from '@/src/workouts/types';

export const workoutStyles = StyleSheet.create({
  voiceNoteButton: { alignSelf: 'stretch', width: '100%', minHeight: 92, flexDirection: 'row', alignItems: 'center',
    gap: 14, paddingHorizontal: 18, paddingVertical: 18, borderRadius: 16, backgroundColor: Colors.primary,
    borderWidth: 1, borderColor: Colors.primaryLight },
  voiceNoteCompact: { minHeight: 56, paddingVertical: 8, paddingHorizontal: 14, gap: 10 },
  voiceNoteCompactIcon: { width: 36, height: 36, borderRadius: 18 },
  voiceNoteIcon: { width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  voiceNoteCopy: { flex: 1, gap: 4 },
  voiceNoteTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.cardTitle, fontWeight: '700' },
  voiceNoteHint: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, lineHeight: 19 },
  screen: { flex: 1, backgroundColor: Colors.background }, content: { paddingVertical: Spacing.lg, paddingHorizontal: 12, paddingBottom: Spacing.xl * 2, gap: Spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.sm },
  title: { color: Colors.text, fontSize: Typography.pageTitle, flex: 1, fontWeight: '700', fontFamily: Typography.fontFamily },
  heading: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.sectionTitle, fontWeight: '700' }, label: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.label, fontWeight: '600' },
  text: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 15, lineHeight: 22 }, muted: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 20 },
  section: { gap: 12 },
  exerciseEdit: { minHeight: 56, minWidth: 56, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight,
    borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6, gap: 2 },
  exerciseEditLabel: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 11, fontWeight: '600' },
  card: { backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1, borderRadius: Spacing.md, paddingVertical: Spacing.md, paddingHorizontal: 12, gap: Spacing.sm },
  input: { fontFamily: Typography.fontFamily, color: Colors.text, backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border, borderRadius: Spacing.sm, minHeight: 46, padding: Spacing.sm, fontSize: 15 },
  note: { minHeight: 96, textAlignVertical: 'top' }, row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' }, button: { minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Spacing.sm, borderWidth: 1, borderColor: Colors.border },
  primary: { backgroundColor: Colors.primary, borderColor: Colors.primary }, primaryText: { fontFamily: Typography.fontFamily, color: Colors.text, fontWeight: '700', textAlign: 'center' },
  disabled: { opacity: 0.5 }, selected: { borderColor: Colors.primaryLight, backgroundColor: Colors.surfaceLight },
  chip: { minHeight: 44, padding: Spacing.sm, paddingHorizontal: Spacing.md, borderWidth: 1, borderColor: Colors.border, borderRadius: Spacing.md, justifyContent: 'center' },
  numberField: { flexGrow: 1, flexBasis: 76, gap: Spacing.xs }, error: { color: Colors.primaryLight, lineHeight: 22 },
  timer: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 42, fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center' },
  spacer: { height: Spacing.sm }, divider: { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.md },
});
export function WorkoutButton({ title, onPress, disabled, primary = false }: { title: string; onPress: () => void; disabled?: boolean; primary?: boolean }) {
  const s = useThemedStyles(workoutStyles);
  return <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
    style={[s.button, primary && s.primary, disabled && s.disabled]}><Text style={primary ? s.primaryText : s.label}>{title}</Text></TouchableOpacity>;
}
export function Choice<T extends string | number>({ options, value, onChange, disabled }: { options: readonly { value: T; label: string; disabled?: boolean }[]; value: T; onChange: (value: T) => void; disabled?: boolean }) {
  const s = useThemedStyles(workoutStyles);
  return <View style={s.row}>{options.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityState={{ checked: value === option.value, disabled: !!disabled || !!option.disabled }}
    disabled={disabled || option.disabled} onPress={() => onChange(option.value)} style={[s.chip, value === option.value && s.selected, (disabled || option.disabled) && s.disabled]}><Text style={s.label}>{option.label}</Text></TouchableOpacity>)}</View>;
}
export function SetEditor({ value, onChange, disabled, label = 'Set', unitMissing, onUnitChange, showSeconds = true }: { value: SetValues; onChange: (value: SetValues) => void; disabled?: boolean; label?: string; unitMissing?: boolean; onUnitChange?: (unit: SetValues['unit']) => void; showSeconds?: boolean }) {
  const s = useThemedStyles(workoutStyles);
  return <View style={{ gap: Spacing.sm }}>
    <View style={s.row}>{([{ key: 'reps', label: 'Reps' }, { key: 'seconds', label: 'Seconds' }, { key: 'weight', label: 'Weight' }] as const).filter(field => showSeconds || field.key !== 'seconds').map(field => <View key={field.key} style={s.numberField}>
      <Text style={s.muted}>{field.label}</Text><WorkoutNumber label={`${label} ${field.label}`} disabled={disabled} value={value[field.key]} onChange={number => onChange({ ...value, [field.key]: number,
        ...(field.key === 'weight' && number !== null && number > 0 && value.basis === 'bodyweight' ? { basis: 'unspecified' as const } : {}) })} />
    </View>)}</View>
    {unitMissing && <Text style={s.error}>Weight unit was not stated. Choose lb or kg before saving a weighted set.</Text>}
    <Choice<string> disabled={disabled} value={unitMissing ? '' : value.unit} options={[{ value: 'lb', label: 'lb' }, { value: 'kg', label: 'kg' }]} onChange={unit => {
      const next = unit as SetValues['unit']; if (onUnitChange) onUnitChange(next); else onChange({ ...value, unit: next });
    }} />
  </View>;
}
function WorkoutNumber({ value, onChange, label, disabled }: { value: number | null; onChange: (value: number | null) => void; label: string; disabled?: boolean }) {
  const s = useThemedStyles(workoutStyles); const color = useAppThemeColor();
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => {
    if (!Object.is(readNumber(text), value)) setText(value === null ? '' : Number.isNaN(value) ? '' : String(value));
  }, [value]);
  return <TextInput accessibilityLabel={label} editable={!disabled} keyboardType="decimal-pad" value={text} maxLength={8}
    onChangeText={next => { setText(next); onChange(readNumber(next)); }} placeholder="—" placeholderTextColor={color(Colors.textSecondary)} style={s.input} />;
}
