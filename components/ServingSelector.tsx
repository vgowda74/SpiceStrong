import { Typography } from '@/src/theme/typography';
import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { servingCount, servingLabel } from '@/src/utils/recipeServings';

export function ServingSelector({ value, onChange, label = 'Serving Size', disabled = false }: { value: number; onChange: (count: number) => void; label?: string; disabled?: boolean }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#28231F' : '#F8F1E8';
  const border = light ? '#DDD6CE' : '#604B3C';
  const count = servingCount(value);
  const circle = { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: border, alignItems: 'center' as const, justifyContent: 'center' as const };
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 86, padding: 16, marginVertical: 12, borderWidth: 1, borderColor: border, borderRadius: 20, backgroundColor: light ? '#FFFFFF' : '#1D1814' }}>
    <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: Typography.fontFamily, flex: 1, color: light ? '#756E67' : '#D8C8B8', fontSize: 17, fontWeight: '600' }}>{label}</Text>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Decrease serving size" accessibilityState={{ disabled: disabled || count === 1 }} disabled={disabled || count === 1} onPress={() => onChange(Math.max(1, count - 1))} style={[circle, { opacity: disabled || count === 1 ? 0.35 : 1 }]}>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 30, lineHeight: 34 }}>−</Text>
      </TouchableOpacity>
      <Text accessibilityLiveRegion="polite" accessibilityLabel={servingLabel(count)} style={{ minWidth: 30, textAlign: 'center', color: light ? '#AF401D' : '#E8A87C', fontSize: 36, fontWeight: '700', fontFamily: Typography.fontFamily }}>{count}</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Increase serving size" accessibilityState={{ disabled: disabled || count === 10 }} disabled={disabled || count === 10} onPress={() => onChange(Math.min(10, count + 1))} style={[circle, { opacity: disabled || count === 10 ? 0.35 : 1 }]}>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 30, lineHeight: 34 }}>+</Text>
      </TouchableOpacity>
    </View>
  </View>;
}
