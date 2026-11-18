import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { newId, readNumber } from '@/src/workouts/domain';
import type { PlannedSet, WeightUnit } from '@/src/workouts/types';
import { WorkoutIconButton } from './WorkoutIconButton';

export type PlannedSetRowsProps = {
  sets: PlannedSet[];
  defaultRestSeconds: number;
  onChange: (sets: PlannedSet[]) => void;
  disabled?: boolean;
  allowWeight?: boolean;
  timed?: boolean;
};

export function PlannedSetRows({ sets, defaultRestSeconds, onChange, disabled = false, allowWeight = true, timed = false }: PlannedSetRowsProps) {
  const s = useThemedStyles(styles);
  const [unitChangedWithWeights, setUnitChangedWithWeights] = useState(false);
  const commonUnit = sets.length && sets.every(set => set.unit === sets[0].unit) ? sets[0].unit : null;
  const mixedUnits = sets.length > 1 && commonUnit === null;
  const update = (id: string, patch: Partial<PlannedSet>) => {
    if (!disabled) onChange(sets.map(set => set.id === id ? { ...set, ...patch } : set));
  };
  const changeUnit = (unit: WeightUnit) => {
    if (!disabled) {
      if (sets.some(set => set.unit !== unit && set.weight !== null && set.weight > 0)) setUnitChangedWithWeights(true);
      onChange(sets.map(set => ({ ...set, unit })));
    }
  };
  const add = () => {
    if (disabled || sets.length >= 20) return;
    const last = sets[sets.length - 1];
    const next: PlannedSet = last ? { ...last, id: newId() }
      : { id: newId(), reps: null, weight: null, seconds: null, unit: 'lb', basis: 'bodyweight' };
    onChange([...sets, next]);
  };

  return <View style={s.box}>
    <View style={s.header}>
      <Text accessibilityRole="header" style={s.title}>Planned sets</Text>
      {allowWeight && <View style={s.units}>
        {(['lb', 'kg'] as const).map(unit => <TouchableOpacity key={unit} accessibilityRole="radio"
          accessibilityLabel={`Weight unit ${unit === 'lb' ? 'pounds' : 'kilograms'}`}
          accessibilityHint="Changes units for every set. Entered weight numbers are not converted."
          accessibilityState={{ checked: commonUnit === unit, disabled }} disabled={disabled}
          onPress={() => changeUnit(unit)} style={[s.unit, commonUnit === unit && s.selected, disabled && s.disabled]}>
          <Text style={s.unitLabel}>{unit.toUpperCase()}</Text>
        </TouchableOpacity>)}
      </View>}
    </View>
    {allowWeight && unitChangedWithWeights && <Text style={s.note}>Unit changed; entered numbers are unchanged. Check the weights.</Text>}
    <View accessible={false} style={s.columns}>
      <Text style={[s.columnLabel, s.setLabel]}>Set</Text>
      <Text style={[s.columnLabel, s.numericCell]}>{timed ? 'Hold (s)' : 'Reps'}</Text>
      <Text style={[s.columnLabel, s.numericCell]}>{allowWeight ? 'Weight' : 'Weight (not used)'}</Text>
      <View style={s.restActions}>
        <Text style={[s.columnLabel, s.restCell]}>Rest (s)</Text>
        <View style={s.iconSpace} />
      </View>
    </View>
    {sets.map((set, index) => <View key={set.id} style={s.row}>
      <Text style={s.setLabel}>Set {index + 1}</Text>
      <BufferedNumber label={`Set ${index + 1} ${timed ? 'hold seconds' : 'reps'}`} value={timed ? set.seconds : set.reps} disabled={disabled} cellStyle={s.numericCell}
        onChange={value => update(set.id, timed ? { seconds: value, reps: null } : { reps: value, ...(value !== null && Number.isFinite(value) && value > 0 ? { seconds: null } : {}) })} />
      <View style={s.numericCell}>
        <BufferedNumber label={`Set ${index + 1} weight${allowWeight ? ` in ${set.unit === 'lb' ? 'pounds' : 'kilograms'}` : ', not used'}`}
          value={allowWeight ? set.weight : null} disabled={disabled || !allowWeight} onChange={weight => update(set.id, {
            weight, ...(weight !== null && Number.isFinite(weight) && weight > 0 && set.basis === 'bodyweight' ? { basis: 'unspecified' } : {}),
          })} />
        {allowWeight && mixedUnits && <Text style={s.rowUnit}>{set.unit}</Text>}
      </View>
      <View style={s.restActions}>
        <BufferedNumber label={`Set ${index + 1} rest seconds; blank uses ${defaultRestSeconds} seconds`}
          value={set.restSeconds} placeholder={Number.isFinite(defaultRestSeconds) ? String(defaultRestSeconds) : '—'}
          disabled={disabled} cellStyle={s.restCell} onChange={restSeconds => update(set.id, { restSeconds: restSeconds ?? undefined })} />
        <WorkoutIconButton icon="trash-outline" label={`Delete set ${index + 1}`} destructive disabled={disabled || sets.length <= 1}
          onPress={() => { if (!disabled && sets.length > 1) onChange(sets.filter(item => item.id !== set.id)); }} />
      </View>
    </View>)}
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add set" accessibilityState={{ disabled: disabled || sets.length >= 20 }}
      disabled={disabled || sets.length >= 20} onPress={add} style={[s.add, (disabled || sets.length >= 20) && s.disabled]}>
      <Text style={s.addLabel}>+ Add set</Text>
    </TouchableOpacity>
  </View>;
}

function BufferedNumber({ value, label, onChange, disabled, placeholder = '—', cellStyle }: {
  value: number | null | undefined; label: string; onChange: (value: number | null) => void;
  disabled?: boolean; placeholder?: string; cellStyle?: import('react-native').StyleProp<import('react-native').ViewStyle>;
}) {
  const s = useThemedStyles(styles);
  const color = useAppThemeColor();
  const format = (number: number | null | undefined) => number === null || number === undefined || Number.isNaN(number) ? '' : String(number);
  const [text, setText] = useState(() => format(value));
  useEffect(() => {
    setText(current => Object.is(readNumber(current), value ?? null) ? current : format(value));
  }, [value]);
  return <View style={cellStyle}>
    <TextInput accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} editable={!disabled}
      keyboardType="decimal-pad" value={text} maxLength={8} placeholder={placeholder} placeholderTextColor={color(Colors.textSecondary)}
      style={[s.input, disabled && s.disabled]} onChangeText={next => { setText(next); onChange(readNumber(next)); }} />
  </View>;
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: Colors.border, borderRadius: 14, backgroundColor: Colors.surface, paddingHorizontal: 8, paddingTop: 4 },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, paddingBottom: 4 },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  units: { flexDirection: 'row', gap: 4 },
  unit: { minWidth: 44, minHeight: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  unitLabel: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.caption, fontWeight: '600' },
  selected: { backgroundColor: Colors.surfaceLight, borderColor: Colors.primaryLight },
  columns: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, paddingVertical: 4 },
  columnLabel: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 11, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  setLabel: { fontFamily: Typography.fontFamily, width: 32, flexShrink: 0, color: Colors.text, fontSize: Typography.caption, textAlign: 'center' },
  numericCell: { minWidth: 40, flexBasis: 40, flexGrow: 1, flexShrink: 1 },
  restCell: { width: 44, flexShrink: 0 },
  restActions: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  iconSpace: { width: 44 },
  input: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: Typography.label, minHeight: 44, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, backgroundColor: Colors.background, paddingHorizontal: 4, paddingVertical: 6, textAlign: 'center' },
  rowUnit: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 11, textAlign: 'center', paddingTop: 2 },
  note: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 11, lineHeight: 16, paddingVertical: 6 },
  add: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, marginVertical: 8, borderRadius: 10, backgroundColor: Colors.primary, borderWidth: 1, borderColor: Colors.primary },
  addLabel: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.label, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});
