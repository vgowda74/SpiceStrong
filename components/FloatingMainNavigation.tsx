import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { ProfileMenu } from './ProfileMenu';

const DESTINATIONS = [
  { label: 'Recipes', icon: 'restaurant', outline: 'restaurant-outline', route: '/screens/ProteinSelectionScreen' },
  { label: 'Progress', icon: 'stats-chart', outline: 'stats-chart-outline', route: '/screens/ProgressReportScreen' },
  { label: 'Nutrition', icon: 'nutrition', outline: 'nutrition-outline', route: '/screens/MealPlanScreen' },
  { label: 'Workouts', icon: 'barbell', outline: 'barbell-outline', route: '/screens/WorkoutPlannerScreen' },
] as const;

export const MAIN_NAVIGATION_ROUTES: readonly string[] = [
  ...DESTINATIONS.map(item => item.route),
  '/screens/HomeHubScreen', '/screens/RecipeListScreen', '/screens/CreateRecipeScreen',
];

export function FloatingMainNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (keyboardVisible) return null;
  const activeInk = light ? '#1664D9' : '#E8A87C';
  const muted = light ? '#657080' : '#B6A99B';
  const selectedBackground = light ? '#E5EDF8' : '#38251C';
  const item = (label: string, icon: keyof typeof Ionicons.glyphMap, selected: boolean, onPress: () => void) =>
    <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label}
      accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [styles.item, selected && { backgroundColor: selectedBackground }, pressed && { opacity: 0.7, transform: [{ scale: 0.97 }] }]}>
      <Ionicons name={icon} size={24} color={selected ? activeInk : muted} accessible={false} />
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.4}
        style={[styles.label, { color: selected ? activeInk : muted, fontWeight: selected ? '800' : '600' }]}>{label}</Text>
    </Pressable>;
  return <View style={[styles.footer, { paddingBottom: Math.max(8, bottom) }]}>
    <View accessibilityRole="tablist" accessibilityLabel="Main navigation" style={[styles.glass, {
      backgroundColor: light ? 'rgba(255,255,255,0.94)' : 'rgba(29,24,20,0.96)',
      borderColor: light ? '#D9DEE5' : '#584332', shadowColor: '#000000',
    }]}>
      <View pointerEvents="none" style={styles.sheen}>
        <LinearGradient colors={light ? ['rgba(255,255,255,0.95)', 'rgba(243,246,250,0.2)', 'rgba(226,232,240,0.35)']
          : ['rgba(255,255,255,0.1)', 'rgba(255,255,255,0.01)', 'rgba(0,0,0,0.12)']}
          locations={[0, 0.45, 1]} style={StyleSheet.absoluteFillObject} />
      </View>
      {DESTINATIONS.map(destination => {
        const selected = pathname === destination.route || (destination.label === 'Recipes'
          && ['/screens/RecipeListScreen', '/screens/CreateRecipeScreen'].includes(pathname));
        return item(destination.label, selected ? destination.icon : destination.outline, selected,
          () => { if (pathname !== destination.route) router.navigate(destination.route); });
      })}
      <View style={styles.profile}>
        <ProfileMenu renderTrigger={(open, isOpen) => item('Profile', isOpen ? 'person-circle' : 'person-circle-outline', isOpen, open)} />
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: 12, paddingTop: 6, alignItems: 'center' },
  glass: { width: '100%', maxWidth: 640, flexDirection: 'row', alignItems: 'stretch', padding: 5,
    borderWidth: 1, borderRadius: 38, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.13, shadowRadius: 10, elevation: 5 },
  sheen: { ...StyleSheet.absoluteFillObject, borderRadius: 37, overflow: 'hidden' },
  item: { flex: 1, minWidth: 0, minHeight: 58, paddingVertical: 6, paddingHorizontal: 2, borderRadius: 30,
    alignItems: 'center', justifyContent: 'center', gap: 3 },
  profile: { flex: 1, minWidth: 0 },
  label: { fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 15, textAlign: 'center' },
});
