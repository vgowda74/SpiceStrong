import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useAppTheme } from '@/src/theme/AppTheme';

export const PORTIONS = [
  { value: 0.25, text: '¼', label: 'One quarter' }, { value: 0.5, text: '½', label: 'One half' },
  { value: 0.75, text: '¾', label: 'Three quarters' }, { value: 1, text: 'Full', label: 'Full portion' },
] as const;
export type ScanPortion = typeof PORTIONS[number]['value'];

export function ScanPortionPicker({ uri, labelPhoto, multiple, portion, onSelect, onApply, onCancel, busy }: {
  uri: string; labelPhoto: boolean; multiple: boolean; portion: ScanPortion | null; busy: boolean;
  onSelect: (value: ScanPortion) => void; onApply: () => void; onCancel: () => void;
}) {
  const light = useAppTheme().theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const accent = light ? '#1664D9' : '#8F3A1F';
  return <View style={{ flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.55)' }}>
    <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 400, padding: 20, gap: 14, borderRadius: 22, backgroundColor: light ? '#FFF' : '#1D1814' }}>
      <Image source={{ uri }} contentFit="cover" style={{ width: 64, height: 64, borderRadius: 12 }} />
      <Text accessibilityRole="header" style={{ color: ink, fontWeight: '700', fontSize: 23 }}>How much did you eat?</Text>
      <Text style={{ color: ink, fontSize: 15 }}>{labelPhoto ? 'Choose a fraction of one serving on the label.'
        : multiple ? 'Choose a fraction of the whole meal shown across your photos. For a nutrition label, full means one labeled serving.'
        : 'Full means the whole meal pictured, or one labeled serving for a nutrition label.'}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Portion eaten" style={{ flexDirection: 'row', gap: 6 }}>
        {PORTIONS.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityLabel={option.label}
          accessibilityState={{ checked: portion === option.value }} disabled={busy} onPress={() => onSelect(option.value)}
          style={{ flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
            backgroundColor: portion === option.value ? accent : light ? '#EDF1F5' : '#352C25' }}>
          <Text style={{ color: portion === option.value ? '#FFF' : ink, fontWeight: '700', fontSize: 20 }}>{option.text}</Text>
        </TouchableOpacity>)}
      </View>
      <TouchableOpacity accessibilityRole="button" disabled={!portion || busy} onPress={onApply}
        style={{ minHeight: 48, backgroundColor: accent, opacity: portion ? 1 : 0.5, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? <ActivityIndicator accessibilityLabel="Analyzing photo" color="#FFF" /> : <Text style={{ color: '#FFF', fontSize: 16, fontWeight: '700' }}>Apply &amp; Analyze</Text>}
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onCancel} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: ink }}>Cancel</Text>
      </TouchableOpacity>
    </View>
  </View>;
}
