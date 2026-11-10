import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { SERVING_COUNTS, servingLabel } from '@/src/utils/recipeServings';

export function ServingSelector({ value, onChange, label = 'Servings', disabled = false }: { value: number; onChange: (count: number) => void; label?: string; disabled?: boolean }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const accent = light ? '#1664D9' : '#8F3A1F';
  return <View style={{ gap: 10, marginVertical: 12 }}>
    <Text style={{ color: ink, fontSize: 16, fontWeight: '800' }}>{label} · {servingLabel(value)}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {SERVING_COUNTS.map(count => <TouchableOpacity key={count} accessibilityRole="radio" accessibilityLabel={servingLabel(count)} accessibilityState={{ checked: count === value, disabled }} disabled={disabled} onPress={() => onChange(count)}
        style={{ minWidth: 44, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: count === value ? accent : light ? '#D7E0EC' : '#49382D', backgroundColor: count === value ? accent : light ? '#F3F6FA' : '#1D1814', opacity: disabled ? 0.6 : 1 }}>
        <Text style={{ color: count === value ? '#FFFFFF' : ink, fontSize: 16, fontWeight: '800' }}>{count}</Text>
      </TouchableOpacity>)}
    </View>
  </View>;
}
