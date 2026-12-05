import { NUTRIENT_STYLE } from '@/src/theme/nutrition';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '@/src/theme/typography';
import type { MacroTargets } from '@/services/fitnessProfileService';

export function DailyNutritionGoals({ targets, text, muted, track, valueLabel = 'daily goal' }: {
  targets: Pick<MacroTargets, 'calories' | 'proteinG' | 'carbsG' | 'fatG'>; text: string; muted: string; track: string; valueLabel?: string;
}) {
  const c = { text, muted, blueSoft: track };
  return <View style={s.macroRow}>
              {[
                { label: 'Calories', value: targets.calories.toLocaleString(), color: c.text, icon: 'flame' as const },
                { label: 'Protein', value: `${targets.proteinG}g`, ...NUTRIENT_STYLE.proteinG },
                { label: 'Carbs', value: `${targets.carbsG}g`, ...NUTRIENT_STYLE.carbsG },
                { label: 'Fat', value: `${targets.fatG}g`, ...NUTRIENT_STYLE.fatG },
              ].map(macro => <View key={macro.label} style={s.macroBadge} accessible accessibilityLabel={`${macro.label} ${valueLabel}: ${macro.value}`}>
                <View style={[s.goalRing, { borderColor: c.blueSoft }]}>
                  <Ionicons name={macro.icon} size={24} color={macro.color} />
                </View>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[s.macroValue, { color: c.text }]}>{macro.value}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit style={[s.macroLabel, { color: c.muted }]}>{macro.label}</Text>
              </View>)}
            </View>;
}

const s = StyleSheet.create({
  macroRow: { flexDirection: 'row', gap: 4, marginTop: 4 },
  macroBadge: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 4, gap: 5 },
  goalRing: { width: 52, height: 52, borderRadius: 26, borderWidth: 5, alignItems: 'center', justifyContent: 'center' },
  macroValue: { fontFamily: Typography.fontFamily, fontSize: 22, lineHeight: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  macroLabel: { fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 16, fontWeight: '600' },
});
