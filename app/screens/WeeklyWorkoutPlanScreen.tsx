import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/auth/AuthProvider';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';
import { createRecommendedWorkout } from '@/src/workouts/recommendations';
import { MUSCLE_FOCUS_OPTIONS, type MuscleFocusId } from '@/src/workouts/muscleFocus';
import { HOME_WORKOUT_EQUIPMENT, WORKOUT_DURATIONS, type WorkoutIntensity } from '@/src/workouts/setup';
import { CARDIO_TRAINING_OPTIONS, HEALTH_RESTRICTION_OPTIONS, type CardioPreferenceId, type HealthRestrictionId } from '@/src/workouts/preferences';
import { getSavedWorkoutEquipment } from '@/services/workoutSetupPreferences';
import { saveWorkoutPlan } from '@/services/workoutPlannerService';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKLY_SPLITS: Record<number, { title: string; area: 'full' | 'upper' | 'lower'; muscles: MuscleFocusId[] }[]> = {
  3: Array.from({ length: 3 }, () => ({ title: 'Full body', area: 'full' as const, muscles: MUSCLE_FOCUS_OPTIONS.map(item => item.id) })),
  4: [
    { title: 'Upper body', area: 'upper', muscles: ['shoulders', 'chest', 'back', 'biceps', 'triceps', 'forearms'] },
    { title: 'Lower body', area: 'lower', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
    { title: 'Upper body', area: 'upper', muscles: ['shoulders', 'chest', 'back', 'biceps', 'triceps', 'forearms'] },
    { title: 'Lower body', area: 'lower', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
  ],
  5: [
    { title: 'Push', area: 'upper', muscles: ['chest', 'shoulders', 'triceps'] },
    { title: 'Pull', area: 'upper', muscles: ['back', 'biceps', 'forearms'] },
    { title: 'Legs', area: 'lower', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
    { title: 'Upper body', area: 'upper', muscles: ['shoulders', 'chest', 'back', 'biceps', 'triceps'] },
    { title: 'Lower body', area: 'lower', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
  ],
  6: [
    { title: 'Push', area: 'upper', muscles: ['chest', 'shoulders', 'triceps'] },
    { title: 'Pull', area: 'upper', muscles: ['back', 'biceps', 'forearms'] },
    { title: 'Legs', area: 'lower', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
    { title: 'Push', area: 'upper', muscles: ['chest', 'shoulders', 'triceps'] },
    { title: 'Pull', area: 'upper', muscles: ['back', 'biceps', 'forearms'] },
    { title: 'Legs', area: 'lower', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
  ],
};

export default function WeeklyWorkoutPlanScreen() {
  const owner = useAuth().session?.user.id;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = { bg: light ? '#FFFFFF' : '#0F0F0F', text: light ? '#172334' : '#F8F1E8', muted: light ? '#65758A' : '#C5B5A5', card: light ? '#F0F4FA' : '#231D18', border: light ? '#D7E0EC' : '#49382D', accent: light ? '#1664D9' : '#A94724' };
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]);
  const [minutes, setMinutes] = useState(25);
  const [intensity, setIntensity] = useState<WorkoutIntensity>('basic');
  const [equipment, setEquipment] = useState<string[]>(['Bodyweight', 'Dumbbells']);
  const [cardio, setCardio] = useState<CardioPreferenceId[]>([]);
  const [restrictions, setRestrictions] = useState<HealthRestrictionId[]>([]);
  const [equipmentReady, setEquipmentReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!owner) { setEquipmentReady(true); return; }
    let active = true;
    void getSavedWorkoutEquipment(owner).then(saved => {
      if (active && saved?.length) setEquipment(saved);
    }).catch(() => {}).finally(() => { if (active) setEquipmentReady(true); });
    return () => { active = false; };
  }, [owner]);

  const chooseDays = (count: number) => {
    setDaysPerWeek(count);
    const preferred: Record<number, number[]> = { 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] };
    setWeekdays(preferred[count]);
  };
  const toggleWeekday = (day: number) => setWeekdays(current => current.includes(day)
    ? current.length > 1 ? current.filter(value => value !== day) : current
    : current.length < daysPerWeek ? [...current, day].sort((a, b) => a - b) : current);
  const toggleEquipment = (item: string) => setEquipment(current => current.includes(item)
    ? current.length > 1 ? current.filter(value => value !== item) : current
    : [...current, item]);
  const generate = async () => {
    if (!owner || saving || weekdays.length !== daysPerWeek || !equipment.length) return;
    setSaving(true); setError('');
    try {
      const split = WEEKLY_SPLITS[daysPerWeek];
      const assignments = weekdays.map((weekday, index) => {
        const focus = split[index % split.length];
        const recommendation = createRecommendedWorkout({ location: 'home', targetMinutes: minutes, intensity,
          availableEquipment: equipment, area: focus.area, targetMuscles: focus.muscles,
          cardioPreferences: cardio, healthRestrictions: restrictions });
        return { ...recommendation.plan, name: `${focus.title} · ${minutes} min`, weekdays: [weekday], updatedAt: new Date().toISOString() };
      });
      for (const plan of assignments) await saveWorkoutPlan(owner, plan);
      router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(weekdays[0]), selection: String(Date.now()) } });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not create your weekly plan. Please try again.');
    } finally { setSaving(false); }
  };

  const chip = (selected: boolean) => [s.chip, { backgroundColor: selected ? c.accent : c.card, borderColor: selected ? c.accent : c.border }];
  return <View style={[s.screen, { backgroundColor: c.bg, paddingTop: insets.top }]}>
    <View style={s.header}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={s.icon}><Ionicons name="arrow-back" size={25} color={c.text} /></TouchableOpacity><Text style={[s.title, { color: c.text }]}>Create My Workout Plan</Text><HomeButton /></View>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <Text style={[s.intro, { color: c.muted }]}>Tell us your schedule and what equipment you have. SpiceStrong will assign a balanced workout split for you.</Text>
      <Text style={[s.section, { color: c.text }]}>How many days each week?</Text>
      <View style={s.row}>{[3, 4, 5, 6].map(count => <TouchableOpacity key={count} accessibilityRole="radio" accessibilityState={{ checked: daysPerWeek === count }} onPress={() => chooseDays(count)} style={[...chip(daysPerWeek === count), { flex: 1 }]}><Text style={[s.chipText, { color: daysPerWeek === count ? '#FFF' : c.text }]}>{count} days</Text></TouchableOpacity>)}</View>
      <Text style={[s.section, { color: c.text }]}>Choose your training days ({weekdays.length}/{daysPerWeek})</Text>
      <View style={s.row}>{DAYS.map((day, index) => { const selected = weekdays.includes(index); return <TouchableOpacity key={day} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => toggleWeekday(index)} style={[...chip(selected), { flex: 1, paddingHorizontal: 3 }]}><Text style={[s.chipText, { color: selected ? '#FFF' : c.text }]}>{day}</Text></TouchableOpacity>; })}</View>
      <Text style={[s.section, { color: c.text }]}>Session length</Text>
      <View style={s.rowWrap}>{WORKOUT_DURATIONS.map(value => <TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{ checked: minutes === value }} onPress={() => setMinutes(value)} style={[...chip(minutes === value), { minWidth: '30%' }]}><Text style={[s.chipText, { color: minutes === value ? '#FFF' : c.text }]}>{value} min</Text></TouchableOpacity>)}</View>
      <Text style={[s.section, { color: c.text }]}>Experience</Text>
      <View style={s.row}>{([{ value: 'basic', label: 'Beginner' }, { value: 'moderate', label: 'Intermediate' }, { value: 'high', label: 'Advanced' }] as const).map(option => <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityState={{ checked: intensity === option.value }} onPress={() => setIntensity(option.value)} style={[...chip(intensity === option.value), { flex: 1, paddingHorizontal: 4 }]}><Text style={[s.chipText, { color: intensity === option.value ? '#FFF' : c.text }]}>{option.label}</Text></TouchableOpacity>)}</View>
      <Text style={[s.section, { color: c.text }]}>Available equipment</Text>
      {equipmentReady ? <View style={s.rowWrap}>{HOME_WORKOUT_EQUIPMENT.map(item => { const selected = equipment.includes(item); return <TouchableOpacity key={item} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => toggleEquipment(item)} style={[...chip(selected), { minWidth: '30%' }]}><Text style={[s.chipText, { color: selected ? '#FFF' : c.text }]}>{item}</Text></TouchableOpacity>; })}</View> : <ActivityIndicator color={c.accent} />}
      <Text style={[s.section, { color: c.text }]}>Movements to avoid <Text style={{ color: c.muted, fontSize: Typography.caption, fontWeight: '400' }}>(optional)</Text></Text>
      <View style={s.rowWrap}>{HEALTH_RESTRICTION_OPTIONS.map(option => { const selected = restrictions.includes(option.id); return <TouchableOpacity key={option.id} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setRestrictions(current => selected ? current.filter(value => value !== option.id) : [...current, option.id])} style={[...chip(selected), { minWidth: '46%' }]}><Text style={[s.chipText, { color: selected ? '#FFF' : c.text }]}>{option.label}</Text></TouchableOpacity>; })}</View>
      <Text style={[s.section, { color: c.text }]}>Add a short cardio finisher <Text style={{ color: c.muted, fontSize: Typography.caption, fontWeight: '400' }}>(optional)</Text></Text>
      <View style={s.rowWrap}>{CARDIO_TRAINING_OPTIONS.map(option => { const selected = cardio.includes(option.id); return <TouchableOpacity key={option.id} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setCardio(current => selected ? current.filter(value => value !== option.id) : [...current, option.id])} style={[...chip(selected), { minWidth: '30%' }]}><Text style={[s.chipText, { color: selected ? '#FFF' : c.text }]}>{option.label}</Text></TouchableOpacity>; })}</View>
      <Text style={[s.note, { color: c.muted }]}>We assign the muscle groups and exercises. Your plan repeats on the weekdays you selected; you can edit or delete any workout later.</Text>
      {!!error && <Text accessibilityRole="alert" style={{ color: c.accent }}>{error}</Text>}
      <TouchableOpacity accessibilityRole="button" disabled={!owner || saving || !equipmentReady || weekdays.length !== daysPerWeek || !equipment.length} onPress={() => void generate()} style={[s.submit, { backgroundColor: c.accent, opacity: !owner || saving || weekdays.length !== daysPerWeek ? 0.55 : 1 }]}>
        {saving ? <ActivityIndicator color="#FFF" /> : <><Ionicons name="sparkles" size={20} color="#FFF" /><Text style={s.submitText}>Create and schedule my plan</Text></>}
      </TouchableOpacity>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({ screen: { flex: 1 }, header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }, icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '800' }, content: { padding: 16, gap: 13 }, intro: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 21, marginBottom: 4 }, section: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '800', marginTop: 4 }, row: { flexDirection: 'row', gap: 7 }, rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, chip: { minHeight: 44, borderRadius: 14, borderWidth: 1, paddingHorizontal: 10, justifyContent: 'center', alignItems: 'center' }, chipText: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, textAlign: 'center', fontWeight: '700' }, note: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18, marginTop: 2 }, submit: { minHeight: 52, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 6 }, submitText: { color: '#FFF', fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '800' } });
