import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Colors } from '@/src/theme';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { readNumber } from '@/src/workouts/domain';
import type { WeightBasis, WeightUnit } from '@/src/workouts/types';
import { WorkoutSetWheelPicker } from './WorkoutSetWheelPicker';

export interface ReviewSetValues {
  setNumber: number; reps: number | null; weight: number | null; seconds: number | null;
  unit: WeightUnit | null; basis?: WeightBasis | null; restSeconds?: number | null;
}

export type ReviewSetPatch = Partial<Pick<ReviewSetValues, 'reps' | 'weight' | 'seconds' | 'unit' | 'restSeconds'>>;

function NumberBox({ value, label, placeholder, disabled, onChange }: {
  value: number | null; label: string; placeholder: string; disabled: boolean; onChange: (value: number | null) => void;
}) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const [text, setText] = useState(value !== null && Number.isFinite(value) ? String(value) : '');
  useEffect(() => {
    if (!Object.is(readNumber(text), value)) setText(value !== null && Number.isFinite(value) ? String(value) : '');
  }, [value]);
  return <TextInput accessibilityLabel={label} keyboardType="decimal-pad" editable={!disabled} maxLength={8}
    value={text} placeholder={placeholder} placeholderTextColor={color(Colors.textSecondary)} style={[s.input, disabled && s.disabled]}
    onChangeText={next => { setText(next); onChange(readNumber(next)); }} />;
}

/** One editable row per reviewed set, with no separate edit screen. */
export function WorkoutSetReviewRow({ row, exerciseName = 'Workout set', disabled = false, showWeight = true, onChange }: {
  row: ReviewSetValues; exerciseName?: string; disabled?: boolean; showWeight?: boolean; onChange: (patch: ReviewSetPatch) => void;
}) {
  const s = useThemedStyles(styles);
  const [pickerOpen, setPickerOpen] = useState(false);
  const timed = row.reps === null && row.seconds !== null;
  const changeUnit = (unit: WeightUnit) => {
    const weight = row.weight !== null && Number.isFinite(row.weight) && row.unit && row.unit !== unit
      ? Math.round((unit === 'kg' ? row.weight / 2.2046226218487757 : row.weight * 2.2046226218487757) * 1000) / 1000
      : row.weight;
    onChange({ unit, weight });
  };
  // Unknown voice-note units must be chosen explicitly before editing both wheels.
  const useWheels = !timed && (!showWeight || row.unit !== null);
  return <><View style={s.row}>
    <Text style={s.label}>Set {row.setNumber}</Text>
    <View style={s.field}>
      {useWheels ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Set ${row.setNumber}, ${row.reps ?? 'choose'} reps. Adjust ${showWeight ? 'reps and weight' : 'repetitions'}`}
        disabled={disabled} onPress={() => setPickerOpen(true)} style={[s.input, s.pickerField, disabled && s.disabled]}>
        <Text style={row.reps === null ? s.placeholder : s.pickerValue}>{row.reps ?? 'Reps'}</Text>
      </TouchableOpacity> : <NumberBox value={timed ? row.seconds : row.reps} label={`Set ${row.setNumber} ${timed ? 'seconds' : 'reps'}`}
        placeholder={timed ? 'Seconds' : 'Reps'} disabled={disabled} onChange={value => onChange(timed ? { seconds: value } : { reps: value })} />}
      <Text style={s.suffix}>{timed ? 'sec' : 'reps'}</Text>
    </View>
    {showWeight ? <View style={s.field}>
      {useWheels ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Set ${row.setNumber}, ${row.weight ?? 'choose'} ${row.unit ?? ''}. Adjust reps and weight`}
        disabled={disabled} onPress={() => setPickerOpen(true)} style={[s.input, s.pickerField, disabled && s.disabled]}>
        <Text style={row.weight === null ? s.placeholder : s.pickerValue}>{row.weight ?? 'Weight'}</Text>
      </TouchableOpacity> : <NumberBox value={row.weight} label={`Set ${row.setNumber} weight`} placeholder="Weight" disabled={disabled} onChange={weight => onChange({ weight })} />}
      {row.unit ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Set ${row.setNumber} unit ${row.unit}. Change unit`}
        disabled={disabled} onPress={() => changeUnit(row.unit === 'lb' ? 'kg' : 'lb')} style={s.unit}>
        <Text style={s.suffix}>{row.unit}</Text>
      </TouchableOpacity> : <View style={s.units}>{(['lb', 'kg'] as const).map(unit => <TouchableOpacity key={unit}
        accessibilityRole="button" accessibilityLabel={`Set ${row.setNumber} use ${unit}`} disabled={disabled}
        onPress={() => changeUnit(unit)} style={s.unit}><Text style={s.suffix}>{unit}</Text></TouchableOpacity>)}</View>}
    </View> : <View accessibilityLabel={`Set ${row.setNumber} weight not used`} style={[s.field, s.disabledField]}>
      <Text style={s.disabledText}>Weight</Text><Text style={s.disabledText}>—</Text>
    </View>}
    {row.reps !== null && row.seconds !== null && <View style={s.field}>
      <NumberBox value={row.seconds} label={`Set ${row.setNumber} seconds`} placeholder="Seconds" disabled={disabled} onChange={seconds => onChange({ seconds })} />
      <Text style={s.suffix}>sec</Text>
    </View>}
    {row.restSeconds !== undefined && row.restSeconds !== null && <View style={s.field}>
      <NumberBox value={row.restSeconds} label={`Set ${row.setNumber} rest seconds`} placeholder="Rest" disabled={disabled} onChange={restSeconds => onChange({ restSeconds })} />
      <Text style={s.suffix}>rest sec</Text>
    </View>}
  </View>
    <WorkoutSetWheelPicker visible={pickerOpen && useWheels} exerciseName={exerciseName} setNumber={row.setNumber}
      reps={row.reps} weight={row.weight} unit={row.unit ?? 'lb'} showWeight={showWeight} disabled={disabled}
      onClose={() => setPickerOpen(false)} onSave={values => {
        onChange({ reps: values.reps, ...(showWeight ? { weight: values.weight, unit: values.unit } : {}) });
        setPickerOpen(false);
      }} />
  </>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingVertical: 0 },
  label: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '600', minWidth: 40 },
  field: { flex: 1, flexBasis: 90, minWidth: 80, flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border, borderRadius: 9, backgroundColor: Colors.background },
  input: { fontFamily: Typography.fontFamily, color: Colors.text, minHeight: 44, minWidth: 36, flex: 1, paddingHorizontal: 8, paddingVertical: 6, fontSize: 15 },
  pickerField: { justifyContent: 'center' },
  pickerValue: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 15 },
  placeholder: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 15 },
  disabled: { opacity: 0.45 },
  disabledField: { minHeight: 44, justifyContent: 'space-between', paddingHorizontal: 8, backgroundColor: Colors.surfaceLight, opacity: 0.6 },
  disabledText: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: Typography.caption },
  suffix: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: Typography.caption, paddingRight: 6 },
  unit: { minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  units: { flexDirection: 'row' },
});
