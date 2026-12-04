import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme } from '@/src/theme/AppTheme';
import { cardAccent } from '@/src/theme/cardDepth';
import { BRAND_HEADER_NARROW, BRAND_LAYOUT, BRAND_ROLES, type BrandRole } from '@/src/theme/brand';
import { Typography } from '@/src/theme/typography';

// Keep the chili red independent of the app's accent palette.
export const BRAND_SPICE_RED = '#A51D24';

const FRAME_COLORS = [
  { name: 'Blue', accent: '#1664D9', light: '#EAF2FF', dark: '#15243D' },
  { name: 'Copper', accent: '#B85A2B', light: '#FFF0E6', dark: '#38251C' },
  { name: 'Teal', accent: '#087F80', light: '#E4F7F5', dark: '#15332F' },
  { name: 'Violet', accent: '#8157C5', light: '#F2EAFF', dark: '#2C203E' },
  { name: 'Rose', accent: '#C54C7A', light: '#FCE9F0', dark: '#3D2030' },
  { name: 'Amber', accent: '#B67C13', light: '#FFF4D9', dark: '#382D16' },
  { name: 'Cyan', accent: '#147FAD', light: '#E3F5FC', dark: '#15303D' },
  { name: 'Emerald', accent: '#21845E', light: '#E7F7EC', dark: '#183326' },
] as const;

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
  const { width } = useWindowDimensions();
  const { theme: appTheme } = useAppTheme();
  const theme = themeOverride ?? appTheme;
  const light = theme === 'performance';
  const [illuminated, setIlluminated] = useState(true);
  const [colorIndex, setColorIndex] = useState(theme === 'performance' ? 0 : 1);
  const interactive = variant !== 'preview' && variant !== 'export';
  const frameColor = FRAME_COLORS[colorIndex];
  const accent = interactive ? frameColor.accent : cardAccent(theme);
  const { fontSize, logoSize } = variant === 'header' && width < 370 ? BRAND_HEADER_NARROW : BRAND_ROLES[variant];
  const frameStyle: StyleProp<ViewStyle> = [{
    flexShrink: 1, minWidth: variant === 'header' ? Math.min(252, Math.max(0, width - 156)) : 0,
    maxWidth: '100%', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6,
    borderWidth: 1, borderBottomWidth: 3,
    borderColor: illuminated ? accent + '88' : light ? '#D7E0EC' : '#49382D',
    borderTopColor: illuminated ? light ? '#FFFFFF' : accent + 'CC' : light ? '#D7E0EC' : '#49382D',
    borderBottomColor: illuminated ? accent : light ? '#CBD5E1' : '#352C25',
    backgroundColor: interactive ? light ? frameColor.light : frameColor.dark : light ? '#F3F6FA' : '#1D1814',
    shadowColor: illuminated ? accent : '#000000',
    shadowOffset: { width: 0, height: illuminated ? 2 : 1 },
    shadowOpacity: illuminated ? light ? 0.32 : 0.6 : 0.1,
    shadowRadius: illuminated ? 9 : 2, elevation: illuminated ? 7 : 1,
  }, style];
  const contents = <>
    <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { overflow: 'hidden', borderRadius: 5 }]}>
      <LinearGradient colors={illuminated
        ? light ? ['rgba(255,255,255,0.8)', accent + '14', 'rgba(255,255,255,0.2)']
          : [accent + '40', accent + '08', accent + '20']
        : ['transparent', 'transparent']}
        locations={illuminated ? [0, 0.48, 1] : [0, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFillObject} />
      <View style={{ position: 'absolute', top: 0, left: 8, right: 8, height: 2, borderRadius: 1,
        backgroundColor: illuminated ? light ? '#FFFFFF' : accent + 'DD' : 'transparent' }} />
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: BRAND_LAYOUT.gap, minWidth: 0 }}>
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
  </>;
  return interactive ? <Pressable accessibilityRole="button" accessibilityLabel={`SpiceStrong glass frame. ${frameColor.name}. Light ${illuminated ? 'on' : 'off'}`}
    accessibilityHint="Tap for the next color. Press and hold to turn the light on or off."
    onPress={() => { setColorIndex(value => (value + 1) % FRAME_COLORS.length); setIlluminated(true); }}
    onLongPress={() => setIlluminated(value => !value)}
    accessibilityActions={[{ name: 'activate', label: 'Next frame color' }, { name: 'longpress', label: 'Toggle display light' }]}
    onAccessibilityAction={event => {
      if (event.nativeEvent.actionName === 'longpress') setIlluminated(value => !value);
      else if (event.nativeEvent.actionName === 'activate') { setColorIndex(value => (value + 1) % FRAME_COLORS.length); setIlluminated(true); }
    }}
    style={({ pressed }) => [frameStyle, pressed && { transform: [{ translateY: 1 }], shadowRadius: 3 }]}>
    {contents}
  </Pressable> : <View style={frameStyle}>{contents}</View>;
}

export function BrandCopy({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const parts = children.split('SpiceStrong');
  return <Text style={style}>{parts.map((part, index) => (
    <React.Fragment key={index}>{index > 0 && <BrandName />}{part}</React.Fragment>
  ))}</Text>;
}
