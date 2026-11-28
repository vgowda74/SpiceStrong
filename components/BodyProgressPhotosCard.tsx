import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import type { ProgressPhoto } from '@/services/progressPhotoService';

type Props = { photos: readonly ProgressPhoto[]; addingPhoto?: boolean; onAdd: () => void };
const photoDate = (photo: ProgressPhoto) => {
  const date = new Date(`${photo.date}T12:00:00`);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : photo.date;
};

export function BodyProgressPhotosCard({ photos, addingPhoto = false, onAdd }: Props) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = light
    ? { card: '#FFFFFF', ink: '#172334', muted: '#526273', line: '#CBD5E1', surface: '#EDF2F7', accent: '#1664D9', accentSoft: '#E3EEFF' }
    : { card: '#171E27', ink: '#F8F1E8', muted: '#A8B5C1', line: '#344351', surface: '#101820', accent: '#F2B58F', accentSoft: '#33261F' };
  // The storage order breaks same-day ties without inventing a capture time.
  const ordered = photos.map((photo, index) => ({ photo, index }))
    .sort((a, b) => a.photo.date.localeCompare(b.photo.date) || a.index - b.index).map(item => item.photo);
  const before = ordered.length >= 2 ? ordered[ordered.length - 2] : ordered[0];
  const after = ordered.length >= 2 ? ordered[ordered.length - 1] : undefined;

  return <View style={[s.card, { backgroundColor: c.card, borderColor: c.line }]}>
    <View style={s.header}>
      <View style={s.headingCopy}><Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>Before &amp; after</Text>
        <Text style={[s.subtitle, { color: c.muted }]}>{ordered.length >= 2 ? 'Your two most recent photos'
          : ordered.length === 1 ? 'Add your next photo to compare' : 'Your photo timeline starts here'}</Text></View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add progress photo" accessibilityState={{ disabled: addingPhoto, busy: addingPhoto }}
        disabled={addingPhoto} onPress={onAdd} style={[s.add, { backgroundColor: c.accentSoft }, addingPhoto && s.disabled]}>
        {addingPhoto ? <ActivityIndicator size="small" color={c.accent} /> : <Ionicons name="camera-outline" size={19} color={c.accent} />}
        <Text style={[s.addLabel, { color: c.accent }]}>{addingPhoto ? 'Saving…' : 'Add photo'}</Text>
      </TouchableOpacity>
    </View>
    <View style={s.comparison}>
      {([{ label: 'Before', photo: before }, { label: 'After', photo: after }] as const).map(({ label, photo }) => <View key={label} style={s.column}>
        <View style={s.paneHeading}><View style={[s.dot, { backgroundColor: label === 'After' ? c.accent : c.muted }]} />
          <Text style={[s.paneLabel, { color: c.ink }]}>{label}</Text></View>
        <View style={[s.photoFrame, { backgroundColor: c.surface, borderColor: c.line }]}>
          {photo ? <Image source={{ uri: photo.uri }} cachePolicy="none" contentFit="contain" style={StyleSheet.absoluteFill}
            accessibilityLabel={`${label} progress photo, ${photoDate(photo)}`} />
            : <View style={s.placeholder}><Ionicons name={label === 'Before' ? 'camera-outline' : 'images-outline'} size={31} color={c.muted} />
              <Text style={[s.placeholderLabel, { color: c.muted }]}>{label === 'Before' ? 'Your first photo' : 'Your next photo'}</Text></View>}
        </View>
        <Text style={[s.date, { color: photo ? c.ink : c.muted }]}>{photo ? photoDate(photo) : label === 'Before' ? 'Add a photo to begin' : 'Add another to compare'}</Text>
      </View>)}
    </View>
    <View style={[s.footer, { borderTopColor: c.line }]}><Ionicons name="scan-outline" size={16} color={c.muted} />
      <Text style={[s.hint, { color: c.muted }]}>Similar lighting and framing make comparisons easier.</Text></View>
  </View>;
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, padding: 14, marginBottom: 16, gap: 15 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headingCopy: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontFamily: Typography.fontFamily, fontSize: 18, lineHeight: 24, fontWeight: '800' },
  subtitle: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 17 },
  add: { minHeight: 44, paddingHorizontal: 11, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  addLabel: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  disabled: { opacity: 0.55 },
  comparison: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  column: { flex: 1, minWidth: 0, gap: 8 },
  paneHeading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  paneLabel: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, fontWeight: '800' },
  photoFrame: { width: '100%', aspectRatio: 3 / 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, overflow: 'hidden' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, gap: 10 },
  placeholderLabel: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  date: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, textAlign: 'center', fontVariant: ['tabular-nums'] },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 11, flexDirection: 'row', alignItems: 'center', gap: 7 },
  hint: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 16 },
});
