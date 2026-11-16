import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FeatureTile } from '@/components/FeatureTile';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';

export default function ExploreWorkoutsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const colors = light
    ? { background: '#FFFFFF', text: '#172334', muted: '#65758A', surface: '#F0F4FA', border: '#D7E0EC', accent: '#1664D9' }
    : { background: '#0F0F0F', text: '#F8F1E8', muted: '#C5B5A5', surface: '#231D18', border: '#49382D', accent: '#E8A87C' };
  const stackCards = width < 350 || fontScale > 1.25;
  const available = Math.min(width, 720) - 40;
  const cardWidth = stackCards ? available : (available - 14) / 2;

  return <View style={[s.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={s.back}>
        <Ionicons name="arrow-back" size={26} color={colors.text} />
      </TouchableOpacity>
      <Text style={[s.title, { color: colors.text }]}>Explore Workouts</Text>
      <HomeButton />
    </View>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <Text style={[s.heading, { color: colors.text }]}>How will you move today?</Text>
      <View style={[s.cards, { flexDirection: stackCards ? 'column' : 'row' }]}>
        <FeatureTile title="Create Your Workout" image={require('@/assets/images/home-hub/profile.png')}
          width={cardWidth} height={136} tone="plum" accent={light ? '#1664D9' : undefined}
          onPress={() => router.push('/screens/CreateWorkoutScreen' as Href)} />
        <FeatureTile title="Discover Workouts" image={require('@/assets/images/home-hub/workouts.png')}
          width={cardWidth} height={136} tone="teal" accent={light ? '#1B7770' : undefined}
          onPress={() => router.push('/screens/DiscoverWorkoutsScreen' as Href)} />
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open my saved workouts and weekly schedule"
        onPress={() => router.push('/screens/WorkoutPlannerScreen' as Href)} activeOpacity={0.8}
        style={[s.saved, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Ionicons name="calendar-outline" size={25} color={colors.accent} />
        <View style={s.savedText}>
          <Text style={[s.savedTitle, { color: colors.text }]}>My Workouts & Schedule</Text>
          <Text style={[s.savedHint, { color: colors.muted }]}>Your routines, history, and progress</Text>
        </View>
        <Ionicons name="chevron-forward" size={22} color={colors.accent} />
      </TouchableOpacity>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 10 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 22, fontWeight: '800', fontFamily: Platform.select({ ios: 'PlayfairDisplay_700Bold', android: 'serif', default: 'serif' }) },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 20, gap: 22 },
  heading: { fontSize: 26, lineHeight: 34, fontWeight: '800' },
  cards: { gap: 14 },
  saved: { flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: 1, borderRadius: 19, minHeight: 78, padding: 16 },
  savedText: { flex: 1, gap: 4 },
  savedTitle: { fontSize: 16, fontWeight: '800' },
  savedHint: { fontSize: 13, lineHeight: 18 },
});
