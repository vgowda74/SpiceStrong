import React from 'react';
import { Image, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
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

export function BrandLockup({ variant = 'header', style, theme }: { variant?: BrandRole; style?: StyleProp<ViewStyle>; theme?: 'classic' | 'performance' }) {
  const { width } = useWindowDimensions();
  const { fontSize, logoSize } = variant === 'header' && width < 370 ? BRAND_HEADER_NARROW : BRAND_ROLES[variant];
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: BRAND_LAYOUT.gap, flexShrink: 1, minWidth: 0 }, style]}>
      {/* The source has ~14% white padding. Zoom into its rounded dark tile,
          then clip its corners so the white matte never shows on either theme. */}
      <View style={{ width: logoSize, height: logoSize, borderRadius: logoSize / 2, overflow: 'hidden', flexShrink: 0 }}>
        <Image
          source={require('@/assets/images/home-hub/optimized/header-logo.png')}
          style={{ width: logoSize, height: logoSize, transform: [{ scale: BRAND_LAYOUT.cropScale }] }}
          resizeMode="contain"
          accessible={false}
        />
      </View>
      <BrandName theme={theme} numberOfLines={1} style={{ fontFamily: Typography.fontFamily, fontSize, fontWeight: BRAND_LAYOUT.weight, flexShrink: 1 }} />
    </View>
  );
}

export function BrandCopy({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const parts = children.split('SpiceStrong');
  return <Text style={style}>{parts.map((part, index) => (
    <React.Fragment key={index}>{index > 0 && <BrandName />}{part}</React.Fragment>
  ))}</Text>;
}
