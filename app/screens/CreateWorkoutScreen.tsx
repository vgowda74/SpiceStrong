import React, { useCallback, useState } from 'react';
import { BackHandler, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';
import { WORKOUT_DURATIONS, WORKOUT_LOCATIONS, type WorkoutLocation } from '@/src/workouts/setup';
import { parseWorkoutFocus, type MuscleFocusId } from '@/src/workouts/muscleFocus';
import { WorkoutMuscleFocusStep } from '@/components/workouts/WorkoutMuscleFocusStep';
import type { WorkoutArea } from '@/src/workouts/types';

export default function CreateWorkoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const colors = light
    ? { background: '#FFFFFF', text: '#172334', muted: '#65758A', surface: '#F0F4FA', border: '#D7E0EC', selected: '#1664D9' }
    : { background: '#0F0F0F', text: '#F8F1E8', muted: '#C5B5A5', surface: '#231D18', border: '#49382D', selected: '#A94724' };
  const [location, setLocation] = useState<WorkoutLocation>('home');
  const [minutes, setMinutes] = useState(25);
  const [step, setStep] = useState<'setup' | 'muscles'>('setup');
  const [focus, setFocus] = useState(() => parseWorkoutFocus('full', undefined));
  useFocusEffect(useCallback(() => {
    if (step !== 'muscles') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { setStep('setup'); return true; });
    return () => subscription.remove();
  }, [step]));
  const contentWidth = Math.min(width, 720) - 40;
  const columns = fontScale > 1.75 ? 1 : width < 350 || fontScale > 1.25 ? 2 : 3;
  const timeWidth = (contentWidth - 12 * (columns - 1)) / columns;
  const choiceStyle = (selected: boolean) => [
    s.choice, { backgroundColor: selected ? colors.selected : colors.surface, borderColor: selected ? colors.selected : colors.border },
  ];
  // The builder can edit both choices. Replacing setup keeps Save/Back from
  // returning to a stale setup form after the new routine opens in My Workouts.
  const startCreating = () => router.replace({
    pathname: '/screens/WorkoutBuilderScreen',
    params: { location, minutes: String(minutes), area: focus.area, muscles: focus.targetMuscles.join(','), fromSetup: '1' },
  });

  const changeArea = (area: WorkoutArea) => setFocus(parseWorkoutFocus(area, undefined));
  const toggleMuscle = (muscle: MuscleFocusId) => setFocus(current => ({ ...current,
    targetMuscles: current.targetMuscles.includes(muscle) ? current.targetMuscles.filter(id => id !== muscle) : [...current.targetMuscles, muscle],
  }));
  if (step === 'muscles') return <WorkoutMuscleFocusStep area={focus.area} selectedMuscles={focus.targetMuscles}
    onAreaChange={changeArea} onToggleMuscle={toggleMuscle} onBack={() => setStep('setup')} onContinue={startCreating} />;

  return <View style={[s.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close workout setup" onPress={() => router.back()}
        style={[s.close, { backgroundColor: colors.surface }]}>
        <Ionicons name="close" size={25} color={colors.text} />
      </TouchableOpacity>
      <HomeButton />
    </View>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: 24 }]}>
      <Text style={[s.title, { color: colors.text }]}>Create Your Workout</Text>
      <Text style={[s.subtitle, { color: colors.muted }]}>Set up your strength workout.</Text>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Location</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Workout location" style={s.row}>
          {WORKOUT_LOCATIONS.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio"
            accessibilityLabel={option.label} accessibilityState={{ checked: location === option.value }}
            onPress={() => setLocation(option.value)} activeOpacity={0.8}
            style={[...choiceStyle(location === option.value), { flex: 1 }]}>
            <Text style={[s.choiceText, { color: location === option.value ? '#FFFFFF' : colors.text }]}>{option.label}</Text>
          </TouchableOpacity>)}
        </View>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Workout Type</Text>
        <View accessibilityRole="text" accessibilityLabel="Workout type: Strength Training" style={choiceStyle(true)}>
          <Ionicons name="barbell-outline" size={23} color="#FFFFFF" />
          <Text style={[s.choiceText, { color: '#FFFFFF' }]}>Strength Training</Text>
          <Ionicons name="checkmark-circle" size={21} color="#FFFFFF" />
        </View>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Target Time</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Target workout duration" style={[s.row, s.timeGrid]}>
          {WORKOUT_DURATIONS.map(value => <TouchableOpacity key={value} accessibilityRole="radio"
            accessibilityLabel={`${value} minutes`} accessibilityState={{ checked: minutes === value }}
            onPress={() => setMinutes(value)} activeOpacity={0.8}
            style={[...choiceStyle(minutes === value), { width: timeWidth }]}>
            <Text style={[s.choiceText, { color: minutes === value ? '#FFFFFF' : colors.text }]}>{value} min</Text>
          </TouchableOpacity>)}
        </View>
        <Text style={[s.helper, { color: colors.muted }]}>Your target time helps you plan. Session length depends on your exercises and rest.</Text>
      </View>
    </ScrollView>
    <View style={[s.footer, { backgroundColor: colors.background, paddingBottom: insets.bottom + 14 }]}>
      <Text style={[s.next, { color: colors.muted }]}>Next: choose your muscle focus.</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Continue to muscle focus" onPress={() => setStep('muscles')} activeOpacity={0.85}
        style={[s.create, { backgroundColor: colors.selected }]}>
        <Text style={s.createText}>Continue</Text>
        <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  close: { width: 46, height: 46, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 14, gap: 28 },
  title: { fontSize: 31, lineHeight: 39, fontWeight: '800', fontFamily: Platform.select({ ios: 'PlayfairDisplay_700Bold', android: 'serif', default: 'serif' }) },
  subtitle: { fontSize: 16, lineHeight: 23, marginTop: -14 },
  section: { gap: 14 },
  sectionTitle: { fontSize: 23, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 12 },
  timeGrid: { flexWrap: 'wrap' },
  choice: { minHeight: 60, borderRadius: 19, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 16, flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center' },
  choiceText: { fontSize: 17, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  helper: { fontSize: 13, lineHeight: 19 },
  footer: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, gap: 10 },
  next: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  create: { minHeight: 58, borderRadius: 19, padding: 16, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  createText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
});
