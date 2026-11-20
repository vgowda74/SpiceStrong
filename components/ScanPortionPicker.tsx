import { Typography } from '@/src/theme/typography';
import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useAppTheme } from '@/src/theme/AppTheme';

export const PORTIONS = [
  { value: 0.25, text: '¼', label: 'One quarter' }, { value: 0.5, text: '½', label: 'One half' },
  { value: 0.75, text: '¾', label: 'Three quarters' }, { value: 1, text: 'Full', label: 'Full portion' },
] as const;
export type ScanPortion = typeof PORTIONS[number]['value'] | 2 | 3 | 4;

export function ScanPortionPicker({ uri, labelPhoto, portion, onSelect, onApply, onCancel, busy }: {
  uri: string; labelPhoto: boolean; portion: ScanPortion | null; busy: boolean;
  onSelect: (value: ScanPortion) => void; onApply: () => void; onCancel: () => void;
}) {
  const light = useAppTheme().theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const accent = light ? '#1664D9' : '#8F3A1F';
  return <View style={{ flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.55)' }}>
    <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 400, padding: 20, gap: 14, borderRadius: 22, backgroundColor: light ? '#FFF' : '#1D1814' }}>
      <Image source={{ uri }} contentFit="cover" style={{ width: 64, height: 64, borderRadius: 12 }} />
      <Text accessibilityRole="header" style={{ fontFamily: Typography.fontFamily, color: ink, fontWeight: '700', fontSize: 23 }}>How much did you eat?</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 15 }}>{labelPhoto ? 'Start at 1×. Tap to add another labeled serving.'
        : 'Full means the whole meal pictured, or one labeled serving for a nutrition label.'}</Text>
      {labelPhoto ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Currently ${portion ?? 1} times. Tap for ${((portion ?? 1) % 4) + 1} times.`}
        accessibilityHint="Cycles through one, two, three and four labeled servings."
        disabled={busy} onPress={() => onSelect((((portion ?? 1) % 4) + 1) as ScanPortion)}
        style={{ minHeight: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 2,
          backgroundColor: accent }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: '#FFF', fontWeight: '800', fontSize: 24 }}>{portion ?? 1}×</Text>
        <Text style={{ fontFamily: Typography.fontFamily, color: '#FFF', fontSize: 12, fontWeight: '600' }}>Tap for {((portion ?? 1) % 4) + 1}×</Text>
      </TouchableOpacity> : <View accessibilityRole="radiogroup" accessibilityLabel="Portion eaten" style={{ flexDirection: 'row', gap: 6 }}>
        {PORTIONS.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityLabel={option.label}
          accessibilityState={{ checked: portion === option.value }} disabled={busy} onPress={() => onSelect(option.value)}
          style={{ flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
            backgroundColor: portion === option.value ? accent : light ? '#EDF1F5' : '#352C25' }}>
          <Text style={{ fontFamily: Typography.fontFamily, color: portion === option.value ? '#FFF' : ink, fontWeight: '700', fontSize: Typography.sectionTitle }}>{option.text}</Text>
        </TouchableOpacity>)}
      </View>}
      <TouchableOpacity accessibilityRole="button" disabled={!portion || busy} onPress={onApply}
        style={{ minHeight: 48, backgroundColor: accent, opacity: portion ? 1 : 0.5, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? <ActivityIndicator accessibilityLabel="Analyzing photo" color="#FFF" /> : <Text style={{ fontFamily: Typography.fontFamily, color: '#FFF', fontSize: Typography.body, fontWeight: '700' }}>Apply &amp; Analyze</Text>}
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onCancel} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: ink }}>Cancel</Text>
      </TouchableOpacity>
    </View>
  </View>;
}
