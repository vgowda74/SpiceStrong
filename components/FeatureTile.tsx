import { Typography } from '@/src/theme/typography';
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme } from '@/src/theme/AppTheme';
import { cardDepth } from '@/src/theme/cardDepth';

const TILE_TONES = {
  copper: { wash: 'rgba(113,54,21,0.13)', bottom: 'rgba(49,22,9,0.91)', edge: '#B77B52', glow: '#AD652E', base: '#382013' },
  burgundy: { wash: 'rgba(105,33,46,0.14)', bottom: 'rgba(49,17,26,0.91)', edge: '#B17C7B', glow: '#A34F63', base: '#351A24' },
  sage: { wash: 'rgba(56,83,47,0.14)', bottom: 'rgba(22,36,18,0.91)', edge: '#95A176', glow: '#738D59', base: '#222D1C' },
  teal: { wash: 'rgba(28,88,79,0.14)', bottom: 'rgba(12,38,33,0.91)', edge: '#78A393', glow: '#4D8C7D', base: '#182E29' },
  slate: { wash: 'rgba(43,63,94,0.14)', bottom: 'rgba(20,29,46,0.91)', edge: '#8596AD', glow: '#667FA6', base: '#202938' },
  plum: { wash: 'rgba(86,48,94,0.14)', bottom: 'rgba(38,20,45,0.91)', edge: '#A38BAA', glow: '#93729D', base: '#302036' },
  ochre: { wash: 'rgba(112,82,22,0.14)', bottom: 'rgba(46,34,11,0.91)', edge: '#B69B63', glow: '#A78A43', base: '#342A16' },
  mocha: { wash: 'rgba(92,61,46,0.14)', bottom: 'rgba(40,25,20,0.91)', edge: '#AC8A77', glow: '#A17A60', base: '#32241E' },
} as const;
export type FeatureTileTone = keyof typeof TILE_TONES;
type TileArtwork = { source: ImageSourcePropType; sourceWidth: number; sourceHeight: number; x: number; y: number; width: number; height: number };

export function FeatureTile({ title, image, artwork, width, height = 158, tone = 'copper', accent, screenImage, preview = false, onPress }: {
  title: string; image: ImageSourcePropType; artwork?: TileArtwork; width: number; height?: number; tone?: FeatureTileTone; accent?: string; screenImage?: ImageSourcePropType; preview?: boolean; onPress: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const { theme, cardStyle } = useAppTheme();
  const rounded = cardStyle === 'rounded';
  const colors = TILE_TONES[tone];
  const scale = artwork ? Math.max(width / artwork.width, (height - 2) / artwork.height) : 1;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
    style={({ pressed }) => [styles.raised, { width, minHeight: height, backgroundColor: accent || colors.base, shadowColor: accent || colors.glow }, rounded && cardDepth(theme, cardStyle), rounded && { paddingBottom: 0 }, pressed && styles.pressed]}>
    <View style={[styles.face, { minHeight: height - 2, borderColor: accent || colors.edge, backgroundColor: accent || colors.base }, rounded && { borderRadius: 21, borderWidth: 0 }]}>
      {screenImage ? <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { alignItems: 'center', paddingTop: 6, paddingBottom: 31 }]}>
        <View style={{ height: '100%', aspectRatio: 0.49, borderRadius: 6, borderWidth: 3, borderColor: '#152032', overflow: 'hidden', backgroundColor: '#FFFFFF', transform: [{ rotate: '-4deg' }] }}>
          <Image source={screenImage} cachePolicy="memory-disk" contentFit="cover" contentPosition="top" accessible={false} style={{ width: '100%', height: '100%' }} />
        </View>
      </View> : artwork ? <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { overflow: 'hidden' }]}>
        <View style={{ position: 'absolute', overflow: 'hidden', width: artwork.width * scale, height: artwork.height * scale,
          left: (width - artwork.width * scale) / 2, top: (height - 2 - artwork.height * scale) / 2 }}>
          <Image source={artwork.source} cachePolicy="memory-disk" contentFit="fill" accessible={false} style={{ position: 'absolute',
            width: artwork.sourceWidth * scale, height: artwork.sourceHeight * scale, left: -artwork.x * scale, top: -artwork.y * scale }} />
        </View>
      </View> : <>
        <Image source={image} cachePolicy="memory-disk" style={StyleSheet.absoluteFillObject} contentFit="cover" accessible={false} />
        {!accent && <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: colors.wash }]} />}
      </>}
      <LinearGradient pointerEvents="none" colors={['transparent', 'transparent', accent ? '#071426B8' : colors.bottom]} locations={[0, 0.64, 1]} style={StyleSheet.absoluteFillObject} />
      {accent && <View pointerEvents="none" style={{ position: 'absolute', top: 9, left: 9, width: 23, height: 4, borderRadius: 6, backgroundColor: accent }} />}
      {preview && <Text style={{ fontFamily: Typography.fontFamily, position: 'absolute', top: 8, right: 7, color: '#FFFFFF', backgroundColor: '#152032CC', paddingHorizontal: 4, fontSize: 9 }}>Example result</Text>}
      <Text style={styles.title} numberOfLines={fontScale > 1.25 ? 2 : 1} adjustsFontSizeToFit={fontScale <= 1.25} minimumFontScale={0.85}>{title}</Text>
      {!rounded && <View pointerEvents="none" style={[styles.bevel, { borderBottomColor: (accent || colors.edge) + '55' }]} />}
    </View>
  </Pressable>;
}
const styles = StyleSheet.create({
  raised: { borderRadius: 6, backgroundColor: '#28180F', paddingBottom: 2, shadowColor: '#8F4D24', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 5 },
  pressed: { transform: [{ translateY: 4 }, { scale: 0.985 }], shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 2, elevation: 1 },
  face: { overflow: 'hidden', borderRadius: 6, backgroundColor: '#2A1C14', borderWidth: 1, borderColor: '#AD7857', justifyContent: 'flex-end', paddingHorizontal: 10, paddingTop: 38, paddingBottom: 12 },
  title: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, lineHeight: 21, fontWeight: '700', textAlign: 'left', textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  bevel: { ...StyleSheet.absoluteFillObject, borderWidth: 1, borderTopColor: 'rgba(255,255,255,0.65)', borderLeftColor: 'rgba(255,255,255,0.18)', borderRightColor: 'rgba(255,255,255,0.12)', borderBottomColor: 'rgba(255,200,130,0.18)', borderRadius: 6 },
});
