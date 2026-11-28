import React, { useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BrandName } from '@/components/BrandName';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

type JourneyFeature = {
  id: string;
  title: string;
  caption: string;
  image: ImageSourcePropType;
  icon: keyof typeof Ionicons.glyphMap;
};

const FEATURES: readonly JourneyFeature[] = [
  { id: 'tracker', title: 'Cal Tracker', caption: 'Cal Tracker', icon: 'calculator-outline',
    image: require('@/assets/images/home-hub/optimized/tracker.jpg') },
  { id: 'body-scan', title: 'Body Scan 360', caption: 'Body Scan\n360', icon: 'scan-outline',
    image: require('@/assets/images/onboarding/body-scan-feature-v1.png') },
  { id: 'recipes', title: 'High-Protein Recipes', caption: 'High-Protein\nRecipes', icon: 'restaurant-outline',
    image: require('@/assets/images/home-hub/optimized/recipes.jpg') },
  { id: 'workouts', title: 'Workout Planner', caption: 'Workout\nPlanner', icon: 'barbell-outline',
    image: require('@/assets/images/workouts/optimized/my-workouts-cover.jpg') },
  { id: 'scan-label', title: 'Scan Nutrition Label', caption: 'Scan Nutrition\nLabel', icon: 'barcode-outline',
    image: require('@/assets/images/home-hub/optimized/scan-label-results.jpg') },
  { id: 'eat-out', title: 'Eat Out Smart', caption: 'Eat Out\nSmart', icon: 'storefront-outline',
    image: require('@/assets/images/home-hub/optimized/eat-out.jpg') },
];

/** A native, read-only feature illustration; labels stay crisp at every width. */
export function FitnessJourneyHero({ height }: { height: number }) {
  const { width: windowWidth } = useWindowDimensions();
  const { theme } = useAppTheme();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const width = Math.min(measuredWidth || Math.max(240, windowWidth - 42), 440);
  const canvasHeight = Math.max(264, height);
  const light = theme === 'performance';
  const palette = light
    ? { ink: '#172334', accent: '#1664D9', line: '#BED2EF', halo: '#DFEBFB', hub: '#FFFFFF', badge: '#F8FBFF' }
    : { ink: '#F8F1E8', accent: '#E6AA79', line: '#8B5B3B', halo: '#46301F', hub: '#21180F', badge: '#2E2117' };

  const captionSpace = 37;
  const outerPadding = 4;
  const nodeGap = 6;
  // Three complete photo-and-caption rows fit even in the shortest hero.
  const pictureSize = Math.min(88, Math.max(44, width * 0.26),
    (canvasHeight - 2 * outerPadding - 2 * nodeGap - 3 * captionSpace) / 3);
  const labelWidth = Math.min(100, Math.max(72, width * 0.29));
  const hubSize = Math.min(118, width * 0.35,
    canvasHeight - 2 * pictureSize - 2 * (outerPadding + captionSpace + nodeGap));
  const haloSize = hubSize + (canvasHeight < 340 ? 10 : 18);
  const logoSize = hubSize * 0.34;
  const center = { x: width / 2, y: canvasHeight / 2 };
  // Center the entire middle node, including its two-line caption. This keeps
  // its label above the bottom photos while the hub retains its own clear space.
  const topY = pictureSize / 2 + outerPadding;
  const middleY = (canvasHeight - captionSpace) / 2;
  const bottomY = canvasHeight - pictureSize / 2 - captionSpace - outerPadding;
  const sideX = labelWidth / 2 + 3;
  const positions = [
    { x: width * 0.27, y: topY },
    { x: width * 0.73, y: topY },
    { x: sideX, y: middleY },
    { x: width - sideX, y: middleY },
    { x: width * 0.27, y: bottomY },
    { x: width * 0.73, y: bottomY },
  ];

  return <View accessible accessibilityRole="image"
    accessibilityLabel={`SpiceStrong. One app for ${FEATURES.map(feature => feature.title).join(', ')}.`}
    onLayout={event => {
      const next = event.nativeEvent.layout.width;
      if (next > 0 && Math.abs(next - measuredWidth) > 0.5) setMeasuredWidth(next);
    }} style={[s.container, { height: canvasHeight }]}>
    <View importantForAccessibility="no-hide-descendants" style={[s.canvas, { width, height: canvasHeight }]}>
      <View style={[s.halo, { left: center.x - haloSize / 2, top: center.y - haloSize / 2,
        width: haloSize, height: haloSize, borderRadius: haloSize / 2, borderColor: palette.halo }]} />
      <View style={[s.hub, { left: center.x - hubSize / 2, top: center.y - hubSize / 2,
        width: hubSize, height: hubSize, borderRadius: hubSize / 2, backgroundColor: palette.hub,
        borderColor: palette.accent, shadowColor: palette.accent }]}>
        <View style={[s.logoFrame, { width: logoSize, height: logoSize, borderRadius: logoSize / 2 }]}>
          <Image source={require('@/assets/images/home-hub/optimized/header-logo.png')}
            resizeMode="contain" accessible={false} style={[s.logo, { width: logoSize, height: logoSize }]} />
        </View>
        <BrandName numberOfLines={1} maxFontSizeMultiplier={1.1}
          style={[s.brand, { fontSize: Math.min(15, Math.max(12, hubSize * 0.13)) }]} />
        <Text maxFontSizeMultiplier={1.1} style={[s.oneApp, { color: palette.accent }]}>ONE APP</Text>
      </View>
      {FEATURES.map((feature, index) => {
        const position = positions[index];
        return <View key={feature.id} style={[s.node, { left: position.x - labelWidth / 2,
          top: position.y - pictureSize / 2, width: labelWidth }]}>
          <View style={{ width: pictureSize, height: pictureSize }}>
            <View style={[s.photoFrame, { width: pictureSize, height: pictureSize,
              borderRadius: pictureSize / 2, borderColor: palette.line, backgroundColor: palette.hub }]}>
              <Image source={feature.image} resizeMode="cover" accessible={false} style={[s.photo, { borderRadius: pictureSize / 2 }]} />
            </View>
            <View style={[s.iconBadge, { backgroundColor: palette.badge, borderColor: palette.line }]}>
              <Ionicons name={feature.icon} size={13} color={palette.accent} accessible={false} />
            </View>
          </View>
          <View style={s.captionBox}><Text numberOfLines={2} maxFontSizeMultiplier={1.1}
            style={[s.caption, { color: palette.ink, fontSize: width < 300 ? 11 : 12 }]}>{feature.caption}</Text></View>
        </View>;
      })}
    </View>
  </View>;
}

const s = StyleSheet.create({
  container: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  canvas: { alignSelf: 'center' },
  halo: { position: 'absolute', borderWidth: 1 },
  hub: { position: 'absolute', zIndex: 1, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
    gap: 4, paddingHorizontal: 7, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.13, shadowRadius: 12, elevation: 2 },
  logoFrame: { overflow: 'hidden' },
  logo: { transform: [{ scale: 1.4 }] },
  brand: { fontFamily: Typography.fontFamily, fontWeight: '800', alignSelf: 'stretch', textAlign: 'center' },
  oneApp: { fontFamily: Typography.fontFamily, fontSize: 10, lineHeight: 13, fontWeight: '800', letterSpacing: 1.2 },
  node: { position: 'absolute', zIndex: 2, alignItems: 'center' },
  photoFrame: { borderWidth: 1.5, padding: 3, overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
  iconBadge: { position: 'absolute', right: -2, bottom: -2, width: 23, height: 23,
    borderRadius: 12, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  captionBox: { height: 32, marginTop: 5, alignItems: 'center', justifyContent: 'center' },
  caption: { fontFamily: Typography.fontFamily, fontWeight: '700', lineHeight: 14, textAlign: 'center' },
});
