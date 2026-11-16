import React, { useCallback, useState } from 'react';
import { BackHandler, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';
import { HOME_WORKOUT_EQUIPMENT, WORKOUT_DURATIONS, WORKOUT_INTENSITIES, WORKOUT_LOCATIONS, type WorkoutIntensity } from '@/src/workouts/setup';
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
  const [minutes, setMinutes] = useState(25);
  const [intensity, setIntensity] = useState<WorkoutIntensity>('basic');
  const [equipment, setEquipment] = useState<string[]>(['Bodyweight']);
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
  // Replacing setup keeps Save/Back from
  // returning to a stale setup form after the new routine opens in My Workouts.
  const startCreating = () => router.replace({
    pathname: '/screens/WorkoutBuilderScreen',
    params: { location: 'home', minutes: String(minutes), intensity, equipment: equipment.join(','),
      area: focus.area, muscles: focus.targetMuscles.join(','), fromSetup: '1', recommend: '1' },
  });

  const changeArea = (area: WorkoutArea) => setFocus(current => current.area === area ? current : parseWorkoutFocus(area, undefined));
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
      <Text style={[s.title, { color: colors.text }]}>Create My Workout</Text>
      <Text style={[s.subtitle, { color: colors.muted }]}>Set up your strength workout.</Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/screens/WorkoutPlannerScreen')}
        style={[s.saved, { borderColor: colors.border }]}>
        <Ionicons name="calendar-outline" size={20} color={colors.selected} />
        <Text style={[s.savedText, { color: colors.text }]}>My Workouts, History & Progress</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </TouchableOpacity>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Location</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Workout location" style={s.row}>
          {WORKOUT_LOCATIONS.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio"
            accessibilityLabel={option.value === 'gym' ? 'Gym, coming soon' : option.label}
            accessibilityState={{ checked: option.value === 'home', disabled: option.value === 'gym' }}
            disabled={option.value === 'gym'} activeOpacity={0.8}
            style={[...choiceStyle(option.value === 'home'), { flex: 1, opacity: option.value === 'gym' ? 0.4 : 1 }]}>
            <Text style={[s.choiceText, { color: option.value === 'home' ? '#FFFFFF' : colors.text }]}>{option.label}{option.value === 'gym' ? '\nComing soon' : ''}</Text>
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
        <Text style={[s.helper, { color: colors.muted }]}>HIIT, Calisthenics, Stretching and Recovery are coming later.</Text>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Intensity</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Workout intensity" style={[s.row, s.timeGrid]}>
          {WORKOUT_INTENSITIES.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio"
            accessibilityState={{ checked: intensity === option.value }} onPress={() => setIntensity(option.value)}
            style={[...choiceStyle(intensity === option.value), { width: timeWidth }]}>
            <Text style={[s.choiceText, { color: intensity === option.value ? '#FFFFFF' : colors.text }]}>{option.label}</Text>
          </TouchableOpacity>)}
        </View>
        <Text style={[s.helper, { color: colors.muted }]}>Changes suggested reps and hold times. Sets adapt to your target time. You choose your own weight and can edit every target.</Text>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Available Equipment</Text>
        <View style={[s.row, s.timeGrid]}>
          {HOME_WORKOUT_EQUIPMENT.filter(value => value === 'Bodyweight' || value === 'Dumbbells').map(value => {
            const checked = equipment.includes(value);
            const disabled = checked && equipment.length === 1;
            return <TouchableOpacity key={value} accessibilityRole="checkbox" accessibilityLabel={value}
              accessibilityState={{ checked, disabled }} disabled={disabled}
              onPress={() => setEquipment(current => checked ? current.filter(item => item !== value) : [...current, value])}
              style={choiceStyle(checked)}>
              <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={21} color={checked ? '#FFFFFF' : colors.muted} />
              <Text style={[s.choiceText, { color: checked ? '#FFFFFF' : colors.text }]}>{value}</Text>
            </TouchableOpacity>;
          })}
        </View>
        <Text style={[s.helper, { color: colors.muted }]}>Choose at least one. Recommendations currently support bodyweight and dumbbells.</Text>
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
  saved: { minHeight: 48, paddingVertical: 10, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  savedText: { flex: 1, fontSize: 14, fontWeight: '700' },
  footer: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, gap: 10 },
  next: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  create: { minHeight: 58, borderRadius: 19, padding: 16, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  createText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
});
