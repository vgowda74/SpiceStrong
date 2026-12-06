import { LIGHT_SCREEN_BACKGROUND } from '@/src/theme/screenBackground';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

type PremiumScreenProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  overlayOpacity?: number;
};

export function PremiumScreen({ children, style, overlayOpacity = 0.76 }: PremiumScreenProps) {
  const light = useAppTheme().theme === 'performance';
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  return (
    <View style={[styles.bg, light && { backgroundColor: LIGHT_SCREEN_BACKGROUND }]}>
      {!light && <View
        style={[
          StyleSheet.absoluteFillObject,
          { backgroundColor: themeColor(`rgba(13,11,9,${overlayOpacity})`) },
        ]}
      />}
      <View style={[styles.content, style]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bg: {
    flex: 1,
    backgroundColor: '#0F0F0F',
  },
  content: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
