import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '@/src/theme/typography';
import { WORKOUT_IMPORT_CATEGORIES, type WorkoutVideoCategory } from '@/services/workoutVideoLibraryService';

type Props = {
  value: WorkoutVideoCategory | null;
  onChange: (category: WorkoutVideoCategory) => void;
  disabled?: boolean;
  colors: { text: string; secondary: string; primary: string; border: string; card: string };
};

export function WorkoutCategoryDropdown({ value, onChange, disabled = false, colors }: Props) {
  const [open, setOpen] = useState(false);
  const selected = WORKOUT_IMPORT_CATEGORIES.find(option => option.category === value);
  return <View style={styles.field}>
    <Text style={[styles.label, { color: colors.text }]}>Workout group</Text>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Workout group, ${selected?.name ?? 'not selected'}`}
      accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={() => setOpen(previous => !previous)}
      style={[styles.trigger, { borderColor: colors.border, backgroundColor: colors.card, opacity: disabled ? 0.6 : 1 }]}>
      <Text style={[styles.value, { color: selected ? colors.text : colors.secondary }]}>{selected?.name ?? 'Select a group'}</Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.secondary} />
    </TouchableOpacity>
    {open && !disabled && <View accessibilityRole="radiogroup" accessibilityLabel="Workout groups"
      style={[styles.options, { borderColor: colors.border, backgroundColor: colors.card }]}>
      {WORKOUT_IMPORT_CATEGORIES.map(option => {
        const checked = option.category === value;
        return <TouchableOpacity key={option.id} accessibilityRole="radio" accessibilityState={{ checked }}
          onPress={() => { onChange(option.category); setOpen(false); }}
          style={[styles.option, checked && { backgroundColor: colors.primary }]}>
          <Text style={[styles.optionLabel, { color: checked ? '#FFFFFF' : colors.text }]}>{option.name}</Text>
          {checked && <Ionicons name="checkmark" size={19} color="#FFFFFF" />}
        </TouchableOpacity>;
      })}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600', marginTop: 6 },
  trigger: { minHeight: 54, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  value: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.body },
  options: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  option: { minHeight: 46, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  optionLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.label },
});
