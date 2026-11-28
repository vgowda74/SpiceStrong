import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { getWorkoutProgramArtwork } from '@/src/workouts/programArtwork';

/** Plan artwork stays distinct from the exercise demonstrations inside a plan. */
export function WorkoutPlanCover({ programId, running = false, width, height, borderRadius = 10 }: {
  programId?: string;
  running?: boolean;
  width: number;
  height: number;
  borderRadius?: number;
}) {
  const { theme } = useAppTheme();
  const artwork = getWorkoutProgramArtwork(programId);
  const light = theme === 'performance';
  const frame = { width, height, borderRadius };
  if (running || artwork?.kind !== 'title') {
    const source = running ? require('@/assets/images/workouts/running-session.png')
      : artwork?.kind === 'cover' ? artwork.source : require('@/assets/images/workouts/optimized/my-workouts-cover.jpg');
    return <Image source={source} accessible={false}
      contentFit={!running && artwork?.kind === 'cover' ? 'contain' : 'cover'}
      style={[frame, artwork?.kind === 'cover' && !running && { backgroundColor: artwork.background }]} />;
  }
  const fontSize = Math.min(20, Math.max(9, Math.min(width * 0.11, height * 0.2)));
  const padding = Math.min(12, Math.max(4, Math.min(width, height) * 0.08));
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[s.titleCover, frame, { padding, backgroundColor: light ? '#EAF1FC' : '#21180F', borderColor: light ? '#BED2EF' : '#8B5B3B' }]}>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.1}
      style={[s.brand, { fontSize: Math.max(6, fontSize * 0.65), color: light ? '#1664D9' : '#E6AA79' }]}>SPICESTRONG</Text>
    <Text numberOfLines={height < 72 ? 2 : 3} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1}
      style={[s.title, { fontSize, lineHeight: fontSize * 1.2, color: light ? '#172334' : '#F8F1E8' }]}>{artwork.title}</Text>
  </View>;
}

const s = StyleSheet.create({
  titleCover: { overflow: 'hidden', borderWidth: 1, justifyContent: 'center', alignItems: 'center', gap: 3 },
  brand: { fontFamily: Typography.fontFamily, fontWeight: '900', letterSpacing: 0.6, textAlign: 'center' },
  title: { fontFamily: Typography.fontFamily, fontWeight: '800', textAlign: 'center' },
});
