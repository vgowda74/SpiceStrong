import { Typography } from '@/src/theme/typography';
import { useThemedStyles } from '@/src/theme/AppTheme';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';

export function HomeButton({ decorative = false }: { decorative?: boolean }) {
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  if (decorative) return <View style={styles.btn} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Text style={styles.icon}>🏠</Text>
  </View>;
  return (
    <TouchableOpacity
      style={styles.btn}
      accessibilityRole="button"
      accessibilityLabel="Go to SpiceStrong home"
      onPress={() => router.dismissTo('/screens/HomeHubScreen')}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      activeOpacity={0.75}
    >
      <Text style={styles.icon}>🏠</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
  },
  icon: { fontFamily: Typography.fontFamily, fontSize: 22 },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
