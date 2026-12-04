import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WORKOUT_EQUIPMENT } from '@/src/workouts/equipmentCatalog';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

/** Shared entry to the same equipment selector in setup, add, and swap flows. */
export function WorkoutEquipmentField({ selected, onPress, disabled = false }: {
  selected: readonly string[]; onPress: () => void; disabled?: boolean;
}) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const count = WORKOUT_EQUIPMENT.filter(id => selected.includes(id)).length;
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Equipment, ${count} of ${WORKOUT_EQUIPMENT.length} selected`}
    accessibilityHint="Open equipment selection" disabled={disabled} accessibilityState={{ disabled }} onPress={onPress}
    style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderWidth: 1,
      borderRadius: 8, borderColor: light ? '#BCCBDE' : '#796656', backgroundColor: light ? '#F3F6FA' : '#241D17', opacity: disabled ? 0.5 : 1 }}>
    <Text style={{ fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', color: ink }}>Equipment</Text>
    <View style={{ flex: 1 }} />
    <Text style={{ fontFamily: Typography.fontFamily, fontSize: 13, color: ink }}>{count} of {WORKOUT_EQUIPMENT.length} selected</Text>
    <Ionicons name="chevron-forward" size={19} color={ink} />
  </TouchableOpacity>;
}
