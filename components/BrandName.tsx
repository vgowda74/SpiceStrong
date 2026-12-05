import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme } from '@/src/theme/AppTheme';
import { cardDepth, cardPressedDepth } from '@/src/theme/cardDepth';
import { BRAND_HEADER_NARROW, BRAND_LAYOUT, BRAND_ROLES, type BrandRole } from '@/src/theme/brand';
import { Typography } from '@/src/theme/typography';

// Keep the chili red independent of the app's accent palette.
export const BRAND_SPICE_RED = '#A51D24';



export function BrandName({ style, theme: themeOverride, numberOfLines, maxFontSizeMultiplier }: { style?: StyleProp<TextStyle>; theme?: 'classic' | 'performance'; numberOfLines?: number; maxFontSizeMultiplier?: number }) {
  const { theme } = useAppTheme();
  return (
    <Text style={style} numberOfLines={numberOfLines} adjustsFontSizeToFit={numberOfLines === 1} minimumFontScale={0.8} maxFontSizeMultiplier={maxFontSizeMultiplier}>
      <Text style={{ color: BRAND_SPICE_RED }}>Spice</Text>
      <Text style={{ color: (themeOverride ?? theme) === 'performance' ? '#747D88' : '#C0C6CE' }}>Strong</Text>
    </Text>
  );
}

export function BrandLockup({ variant = 'header', style, theme: themeOverride }: { variant?: BrandRole; style?: StyleProp<ViewStyle>; theme?: 'classic' | 'performance' }) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const { width } = useWindowDimensions();
  const { theme: appTheme } = useAppTheme();
  const theme = themeOverride ?? appTheme;
  const light = theme === 'performance';
  const [illuminated, setIlluminated] = useState(true);
  const interactive = variant !== 'preview' && variant !== 'export';
  const { fontSize, logoSize } = variant === 'header' && width < 370 ? BRAND_HEADER_NARROW : BRAND_ROLES[variant];
  const frameStyle: StyleProp<ViewStyle> = [{
    ...cardDepth(theme, selectedCardStyle),
    alignSelf: variant === 'header' ? 'flex-start' : 'auto',
    flexShrink: 1, minWidth: variant === 'header' ? Math.min(252, Math.max(0, width - 156)) : 0,
    maxWidth: '100%', paddingHorizontal: 12, paddingVertical: 2,
    backgroundColor: light ? '#F3F6FA' : '#1D1814',
  }, style];
  const contents = <>
    <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { overflow: 'hidden', borderRadius: selectedCardStyle === 'rounded' ? 21 : 5 }]}>
      <LinearGradient colors={illuminated && selectedCardStyle === 'glass'
        ? ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.02)', 'rgba(255,255,255,0.06)']
        : ['transparent', 'transparent']}
        locations={illuminated && selectedCardStyle === 'glass' ? [0, 0.48, 1] : [0, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFillObject} />
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: BRAND_LAYOUT.gap, minWidth: 0 }}>
      {/* Preserve the wide chili and dumbbell instead of clipping them to a circle.
          The source's white matte stays outside this rounded-square tile. */}
      <View style={{ width: logoSize, height: logoSize, borderRadius: logoSize * 0.2, overflow: 'hidden', flexShrink: 0, backgroundColor: '#26100B', borderWidth: 1, borderColor: light ? '#B8C3D1' : '#96715C' }}>
        <Image
          source={require('@/assets/images/home-hub/optimized/header-logo.png')}
          style={{ width: '100%', height: '100%', transform: [{ scale: BRAND_LAYOUT.cropScale }] }}
          resizeMode="contain"
          accessible={false}
        />
      </View>
      <BrandName theme={theme} numberOfLines={1} style={{ fontFamily: Typography.fontFamily, fontSize, fontWeight: BRAND_LAYOUT.weight, flexShrink: 1 }} />
    </View>
  </>;
  return interactive ? <Pressable accessibilityRole="switch" accessibilityLabel="SpiceStrong display light"
    accessibilityHint="Turns the glass frame light on or off" accessibilityState={{ checked: illuminated }}
    onPress={() => setIlluminated(value => !value)}
    style={({ pressed }) => [frameStyle, pressed && cardPressedDepth(selectedCardStyle)]}>
    {contents}
  </Pressable> : <View style={frameStyle}>{contents}</View>;
}

export function BrandCopy({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const parts = children.split('SpiceStrong');
  return <Text style={style}>{parts.map((part, index) => (
    <React.Fragment key={index}>{index > 0 && <BrandName />}{part}</React.Fragment>
  ))}</Text>;
}
