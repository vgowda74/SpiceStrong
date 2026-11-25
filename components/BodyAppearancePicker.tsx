import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BodyAppearanceSelection, Gender } from '@/services/fitnessProfileService';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

// Original generated illustration atlas: three builds per row, male then female.
// These illustrations have no validated mapping to body-fat percentages.
const REFERENCE_IMAGE = require('@/assets/images/fitness-profile/body-shape-reference.png');
const imageSize = Image.resolveAssetSource(REFERENCE_IMAGE);
const CELL_ASPECT_RATIO = (imageSize.width / 3) / (imageSize.height / 2);
const SHAPES = [
  { shape: 'slender', label: 'Slender build' },
  { shape: 'medium', label: 'Medium build' },
  { shape: 'fuller', label: 'Fuller build' },
] as const;

function ReferencePicture({ column, row }: { column: number; row: number }) {
  const [width, setWidth] = useState(0);
  const height = width / CELL_ASPECT_RATIO;
  return <View accessible={false} importantForAccessibility="no-hide-descendants"
    onLayout={event => setWidth(event.nativeEvent.layout.width)}
    style={{ width: '100%', aspectRatio: CELL_ASPECT_RATIO, overflow: 'hidden', backgroundColor: '#F7EFE6' }}>
    {width > 0 && <Image source={REFERENCE_IMAGE} accessible={false} resizeMode="stretch"
      style={{ position: 'absolute', width: width * 3, height: height * 2, left: -column * width, top: -row * height }} />}
  </View>;
}

export function BodyAppearancePicker({ gender, value, onChange }: {
  gender: Gender;
  value?: BodyAppearanceSelection;
  onChange: (value: BodyAppearanceSelection | undefined) => void;
}) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const colors = {
    text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D8C8B8',
    card: light ? '#FFFFFF' : '#231D18',
    border: light ? '#D7E0EC' : '#584335',
    selected: light ? '#FFF0E6' : '#3B2418',
    accent: light ? '#A94724' : '#E8A87C',
  };
  // No additional sex question. Undisclosed profiles can use either reference set.
  const references: BodyAppearanceSelection['reference'][] = gender === 'other' ? ['male', 'female'] : [gender];
  return <View style={s.container}>
    {references.map(reference => <View key={reference} style={s.group}>
      {references.length > 1 && <Text style={[s.groupLabel, { color: colors.muted }]}>
        {reference === 'male' ? 'Male references' : 'Female references'}
      </Text>}
      <View accessibilityRole="radiogroup" accessibilityLabel={`${reference} body appearance references`} style={s.row}>
        {SHAPES.map((option, column) => {
          const selected = value?.reference === reference && value.shape === option.shape;
          return <TouchableOpacity key={option.shape} activeOpacity={0.85}
            accessibilityRole="radio" accessibilityState={{ checked: selected }}
            accessibilityLabel={`${reference === 'male' ? 'Male' : 'Female'} reference, ${option.label.toLowerCase()}`}
            accessibilityHint="Saves a self-described body shape, not a body-fat percentage."
            onPress={() => onChange({ reference, shape: option.shape })}
            style={[s.card, { backgroundColor: selected ? colors.selected : colors.card, borderColor: selected ? colors.accent : colors.border }]}>
            <ReferencePicture column={column} row={reference === 'male' ? 0 : 1} />
            <View style={s.caption}>
              <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={selected ? colors.accent : colors.muted} />
              <Text style={[s.label, { color: colors.text }]}>{option.label}</Text>
            </View>
          </TouchableOpacity>;
        })}
      </View>
    </View>)}
    <TouchableOpacity accessibilityRole="radio" accessibilityState={{ checked: !value }}
      onPress={() => onChange(undefined)} activeOpacity={0.8}
      style={[s.unsure, { backgroundColor: !value ? colors.selected : colors.card, borderColor: !value ? colors.accent : colors.border }]}>
      <Ionicons name={!value ? 'checkmark-circle' : 'help-circle-outline'} size={23} color={colors.accent} />
      <Text style={[s.unsureLabel, { color: colors.text }]}>Not sure / none of these</Text>
    </TouchableOpacity>
    <Text style={[s.note, { color: colors.muted }]}>A visual reference only. This choice does not measure your body-fat percentage.</Text>
  </View>;
}

const s = StyleSheet.create({
  container: { gap: 16 },
  group: { gap: 10 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  card: { flex: 1, minWidth: 0, borderWidth: 2, borderRadius: 16, overflow: 'hidden' },
  caption: { flex: 1, paddingHorizontal: 5, paddingVertical: 12, gap: 6, alignItems: 'center' },
  label: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  groupLabel: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '600' },
  unsure: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderWidth: 1, borderRadius: 14 },
  unsureLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600' },
  note: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19 },
});
