import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BodyAppearanceSelection, Gender } from '@/services/fitnessProfileService';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

// Illustrations are generated references, not a validated visual measurement model.
// Adult ranges: historical ACE chart reproduced in TomTom's official manual:
// https://download.tomtom.com/open/manuals/band/html/en-us/ACEBodyCompositionPercentageChart-Ibiza.htm
const REFERENCE_IMAGES = {
  male: require('@/assets/images/fitness-profile/body-reference-male-four.jpg'),
  female: require('@/assets/images/fitness-profile/body-reference-female-four.jpg'),
} as const;
const SHAPES = [
  { shape: 'slender', label: 'Range 1', male: { min: 6, max: 13 }, female: { min: 14, max: 20 } },
  { shape: 'fit', label: 'Range 2', male: { min: 14, max: 17 }, female: { min: 21, max: 24 } },
  { shape: 'medium', label: 'Range 3', male: { min: 18, max: 24 }, female: { min: 25, max: 31 } },
  { shape: 'fuller', label: 'Range 4', male: { min: 25, max: null }, female: { min: 32, max: null } },
] as const;

function rangeLabel(min: number, max: number | null) {
  return max === null ? `${min}%+` : `${min}–${max}%`;
}

function ReferencePicture({ reference, index, label }: { reference: BodyAppearanceSelection['reference']; index: number; label: string }) {
  const [width, setWidth] = useState(0);
  const source = REFERENCE_IMAGES[reference];
  const imageSize = Image.resolveAssetSource(source);
  const scale = width > 0 ? Math.min(width / (imageSize.width / 2), width / (imageSize.height / 2)) : 0;
  const tileWidth = imageSize.width / 2 * scale;
  const tileHeight = imageSize.height / 2 * scale;
  return <View accessible={false} importantForAccessibility="no-hide-descendants"
    onLayout={event => setWidth(event.nativeEvent.layout.width)}
    style={{ width: '100%', aspectRatio: 1, overflow: 'hidden', backgroundColor: '#F7EFE6' }}>
    {width > 0 && <View style={{ position: 'absolute', overflow: 'hidden', width: tileWidth, height: tileHeight, left: (width - tileWidth) / 2, top: (width - tileHeight) / 2 }}>
      <Image source={source} accessible={false} resizeMode="stretch"
        style={{ position: 'absolute', width: tileWidth * 2, height: tileHeight * 2, left: -(index % 2) * tileWidth, top: -Math.floor(index / 2) * tileHeight }} />
    </View>}
    <View pointerEvents="none" style={[s.pictureRangeBadge, { backgroundColor: ['#164F96', '#176158', '#63409A', '#984122'][index] }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={s.pictureRangeText}>{label}</Text>
    </View>
  </View>;
}

export function BodyAppearancePicker({ gender, value, onChange, showUnsure = true, compact = false, accentColor, selectedColor }: {
  gender: Gender;
  value?: BodyAppearanceSelection;
  onChange: (value: BodyAppearanceSelection | undefined) => void;
  showUnsure?: boolean;
  compact?: boolean;
  accentColor?: string;
  selectedColor?: string;
}) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const colors = {
    text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D8C8B8',
    card: light ? '#FFFFFF' : '#231D18',
    border: light ? '#D7E0EC' : '#584335',
    selected: selectedColor ?? (light ? '#FFF0E6' : '#3B2418'),
    accent: accentColor ?? (light ? '#A94724' : '#E8A87C'),
  };
  // No additional sex question. Undisclosed profiles can use either reference set.
  const references: BodyAppearanceSelection['reference'][] = gender === 'other' ? ['male', 'female'] : [gender];
  const selectedOption = value && references.includes(value.reference) ? SHAPES.find(option => value.shape === option.shape
    && value.bodyFatEstimate?.source === 'self_reported_reference'
    && value.bodyFatEstimate.minPercent === option[value.reference].min
    && value.bodyFatEstimate.maxPercent === option[value.reference].max) : undefined;
  return <View style={[s.container, compact && { gap: 8 }]}>
    {!compact && <Text style={[s.note, { color: colors.muted }]}>Choose your best estimate. Illustrations are references, not measurements.</Text>}
    {references.map(reference => <View key={reference} style={s.group}>
      {references.length > 1 && <Text style={[s.groupLabel, { color: colors.muted }]}>
        {reference === 'male' ? 'Male references' : 'Female references'}
      </Text>}
      <View accessibilityRole="radiogroup" accessibilityLabel={`${reference} body appearance references`} style={s.grid}>
        {[0, 2].map(start => <View key={start} style={s.row}>
        {SHAPES.slice(start, start + 2).map((option, column) => {
          const range = option[reference];
          const selected = value?.reference === reference && selectedOption?.shape === option.shape;
          return <TouchableOpacity key={option.shape} activeOpacity={0.85}
            accessibilityRole="radio" accessibilityState={{ checked: selected }}
            accessibilityLabel={`${reference === 'male' ? 'Male' : 'Female'} reference, ${option.label.toLowerCase()}, ${rangeLabel(range.min, range.max)} estimated body fat`}
            accessibilityHint="Saves your self-reported reference range, not a measured body-fat reading."
            onPress={() => onChange({ reference, shape: option.shape, bodyFatEstimate: {
              minPercent: range.min, maxPercent: range.max, source: 'self_reported_reference', selectedAt: Date.now(),
            } })}
            style={[s.card, { backgroundColor: selected ? colors.selected : colors.card, borderColor: selected ? colors.accent : colors.border }]}>
            <ReferencePicture reference={reference} index={start + column} label={rangeLabel(range.min, range.max)} />
            {compact && selected && <View pointerEvents="none" style={[s.selectionBadge, { backgroundColor: colors.accent }]}>
              <Ionicons name="checkmark" size={21} color="#FFFFFF" />
            </View>}
            {!compact && <View style={s.caption}>
              <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={selected ? colors.accent : colors.muted} />
              <Text style={[s.rangeName, { color: colors.muted }]}>{option.label}</Text>
            </View>}
          </TouchableOpacity>;
        })}</View>)}
      </View>
    </View>)}
    {!compact && selectedOption && value && <Text accessibilityLiveRegion="polite" style={[s.selectedRange, { color: colors.text, backgroundColor: colors.selected }]}>
      Your estimate: {rangeLabel(selectedOption[value.reference].min, selectedOption[value.reference].max)} · self-reported
    </Text>}
    {showUnsure && <TouchableOpacity accessibilityRole="radio" accessibilityState={{ checked: !value }}
      onPress={() => onChange(undefined)} activeOpacity={0.8}
      style={[s.unsure, { backgroundColor: !value ? colors.selected : colors.card, borderColor: !value ? colors.accent : colors.border }]}>
      <Ionicons name={!value ? 'checkmark-circle' : 'help-circle-outline'} size={23} color={colors.accent} />
      <Text style={[s.unsureLabel, { color: colors.text }]}>Not sure / none of these</Text>
    </TouchableOpacity>}
    <Text style={[s.note, { color: colors.muted }]}>{compact ? 'Visual estimates, not measurements.' : 'Adult reference ranges. Your selection does not replace a measured reading.'}</Text>
  </View>;
}

const s = StyleSheet.create({
  container: { gap: 16 },
  group: { gap: 10 },
  grid: { gap: 12 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  card: { flex: 1, minWidth: 0, borderWidth: 2, borderRadius: 6, overflow: 'hidden' },
  selectionBadge: { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  caption: { flex: 1, flexDirection: 'row', paddingHorizontal: 6, paddingVertical: 9, gap: 6, alignItems: 'center', justifyContent: 'center' },
  pictureRangeBadge: { position: 'absolute', bottom: 8, right: 8, maxWidth: '92%', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 5 },
  pictureRangeText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 18, lineHeight: 25, fontWeight: '700' },
  rangeName: { fontFamily: Typography.fontFamily, fontSize: 12 },
  selectedRange: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 21, padding: 12, borderRadius: 6, fontWeight: '600' },
  groupLabel: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '600' },
  unsure: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderWidth: 1, borderRadius: 6 },
  unsureLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600' },
  note: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19 },
});
