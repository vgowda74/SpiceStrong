import React from 'react';
import { Image, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';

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

export function BrandLockup({ fontSize = 24, logoSize: customLogoSize, style, theme, circularLogo = false }: { fontSize?: number; logoSize?: number; style?: StyleProp<ViewStyle>; theme?: 'classic' | 'performance'; circularLogo?: boolean }) {
  const logoSize = customLogoSize ?? Math.round(fontSize * 1.65);
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: Math.max(4, fontSize * 0.2), flexShrink: 1 }, style]}>
      {/* The source has ~14% white padding. Zoom into its rounded dark tile,
          then clip its corners so the white matte never shows on either theme. */}
      <View style={{ width: logoSize, height: logoSize, borderRadius: logoSize * (circularLogo ? 0.5 : 0.28), overflow: 'hidden', flexShrink: 0 }}>
        <Image
          source={require('@/assets/images/home-hub/optimized/header-logo.png')}
          style={{ width: logoSize, height: logoSize, transform: [{ scale: 1.4 }] }}
          resizeMode="contain"
          accessible={false}
        />
      </View>
      <BrandName theme={theme} numberOfLines={1} style={{ fontSize, fontWeight: '800', flexShrink: 1 }} />
    </View>
  );
}

export function BrandCopy({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const parts = children.split('SpiceStrong');
  return <Text style={style}>{parts.map((part, index) => (
    <React.Fragment key={index}>{index > 0 && <BrandName />}{part}</React.Fragment>
  ))}</Text>;
}
