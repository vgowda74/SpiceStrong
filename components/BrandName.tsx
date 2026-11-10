import React from 'react';
import { Image, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';

// Keep the chili red independent of the app's accent palette.
export const BRAND_SPICE_RED = '#A51D24';

export function BrandName({ style, theme: themeOverride }: { style?: StyleProp<TextStyle>; theme?: 'classic' | 'performance' }) {
  const { theme } = useAppTheme();
  return (
    <Text style={style}>
      <Text style={{ color: BRAND_SPICE_RED }}>Spice</Text>
      <Text style={{ color: (themeOverride ?? theme) === 'performance' ? '#747D88' : '#C0C6CE' }}>Strong</Text>
    </Text>
  );
}

export function BrandLockup({ fontSize = 24, style, theme }: { fontSize?: number; style?: StyleProp<ViewStyle>; theme?: 'classic' | 'performance' }) {
  const logoSize = Math.round(fontSize * 1.65);
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: Math.max(4, fontSize * 0.2), flexShrink: 1 }, style]}>
      <Image
        source={require('@/assets/images/icon_resized.png')}
        style={{ width: logoSize, height: logoSize }}
        resizeMode="contain"
        accessible={false}
      />
      <BrandName theme={theme} style={{ fontSize, fontWeight: '800', flexShrink: 1 }} />
    </View>
  );
}

export function BrandCopy({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const parts = children.split('SpiceStrong');
  return <Text style={style}>{parts.map((part, index) => (
    <React.Fragment key={index}>{index > 0 && <BrandName />}{part}</React.Fragment>
  ))}</Text>;
}
