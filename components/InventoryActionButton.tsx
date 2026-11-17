import { Typography } from '@/src/theme/typography';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const BUTTONS = {
  nutrition: { title: 'Nutrition IQ', emoji: '🧠', trailing: '✨', colors: ['#6844C9', '#8C3DAA', '#C94373'] as const, base: '#45257D' },
  receipt: { title: 'Scan Receipt', emoji: '🧾', trailing: '📷', colors: ['#087C79', '#087C92', '#2464BA'] as const, base: '#07505E' },
};

/** A short, raised action with a visible press-down state in both app themes. */
export function InventoryActionButton({ kind, disabled = false, onPress }: {
  kind: keyof typeof BUTTONS;
  disabled?: boolean;
  onPress: () => void;
}) {
  const button = BUTTONS[kind];
  return <Pressable accessibilityRole="button" accessibilityLabel={button.title}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.base, { backgroundColor: button.base, opacity: disabled ? 0.5 : 1 }, pressed && styles.pressed]}>
    <LinearGradient colors={button.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.face}>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.emojiBubble}>
        <Text style={styles.emoji}>{button.emoji}</Text>
      </View>
      <Text style={styles.title}>{button.title}</Text>
      <Text accessible={false} accessibilityElementsHidden importantForAccessibility="no" style={styles.emoji}>{button.trailing}</Text>
    </LinearGradient>
  </Pressable>;
}

const styles = StyleSheet.create({
  base: { marginBottom: 14, paddingBottom: 5, borderRadius: 20, shadowColor: '#152337', shadowOpacity: 0.18, shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  pressed: { transform: [{ translateY: 3 }], paddingBottom: 2, marginBottom: 17, shadowOpacity: 0.08, elevation: 1 },
  face: { minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 19, borderWidth: 1, borderColor: '#FFFFFF44', flexDirection: 'row', alignItems: 'center', gap: 10 },
  emojiBubble: { width: 32, height: 32, borderRadius: 11, backgroundColor: '#FFFFFF26', alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 21 },
  title: { fontFamily: Typography.fontFamily, flex: 1, flexShrink: 1, color: '#FFFFFF', fontSize: Typography.sectionTitle, fontWeight: '700', textAlign: 'center', textShadowColor: '#00000033', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
});
