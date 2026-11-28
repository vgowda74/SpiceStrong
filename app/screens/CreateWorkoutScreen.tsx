import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/auth/AuthProvider';
import { getSavedWorkoutEquipment, saveWorkoutEquipment } from '@/services/workoutSetupPreferences';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';
import { DEFAULT_WORKOUT_DURATION, WORKOUT_DURATIONS, WORKOUT_LOCATIONS, type WorkoutIntensity, type WorkoutLocation } from '@/src/workouts/setup';
import type { CardioPreferenceId, HealthRestrictionId } from '@/src/workouts/preferences';
import { parseWorkoutFocus, type MuscleFocusId } from '@/src/workouts/muscleFocus';
import { WorkoutMuscleFocusFields } from '@/components/workouts/WorkoutMuscleFocusStep';
import type { WorkoutArea } from '@/src/workouts/types';

export default function CreateWorkoutScreen() {
  const { session } = useAuth();
  const owner = session?.user.id;
  return <CreateWorkoutContent key={owner ?? 'signed-out'} owner={owner} />;
}

function CreateWorkoutContent({ owner }: { owner: string | undefined }) {
  const router = useRouter();
  const { day } = useLocalSearchParams<{ day?: string }>();
  const selectedDay = typeof day === 'string' && /^[0-6]$/.test(day) ? day : undefined;
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const colors = light
    ? { background: '#FFFFFF', text: '#172334', muted: '#65758A', surface: '#F0F4FA', border: '#D7E0EC', selected: '#1664D9' }
    : { background: '#0F0F0F', text: '#F8F1E8', muted: '#C5B5A5', surface: '#231D18', border: '#49382D', selected: '#A94724' };
  const [minutes, setMinutes] = useState(DEFAULT_WORKOUT_DURATION);
  const [location, setLocation] = useState<WorkoutLocation>('home');
  const [createBlank, setCreateBlank] = useState(false);
  const [intensity, setIntensity] = useState<WorkoutIntensity>('basic');
  const [equipment, setEquipment] = useState<string[]>(['Bodyweight']);
  const [equipmentLoading, setEquipmentLoading] = useState(!!owner);
  const [equipmentError, setEquipmentError] = useState('');
  const equipmentEdited = useRef(false); const mounted = useRef(false);
  const equipmentWrites = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    mounted.current = true;
    let active = true;
    if (owner) {
      void getSavedWorkoutEquipment(owner).then(saved => {
        if (active && !equipmentEdited.current && saved) setEquipment(saved);
      }).catch(() => {
        if (active && !equipmentEdited.current) setEquipmentError('Could not load saved equipment. Select your equipment below.');
      }).finally(() => { if (active) setEquipmentLoading(false); });
    }
    return () => { active = false; mounted.current = false; };
  }, [owner]);
  const changeEquipment = (values: string[]) => {
    equipmentEdited.current = true; setEquipment(values); setEquipmentError('');
    if (!owner) return;
    // Serialize Done selections so an older write cannot overwrite a newer one.
    const write = equipmentWrites.current.then(() => saveWorkoutEquipment(owner, [...values]));
    equipmentWrites.current = write.catch(() => {});
    void write.catch(() => {
      if (mounted.current) setEquipmentError('Could not remember this equipment selection. Select your equipment again to retry.');
    });
  };

  const [cardioPreferences, setCardioPreferences] = useState<CardioPreferenceId[]>([]);
  const [healthRestrictions, setHealthRestrictions] = useState<HealthRestrictionId[]>([]);
  const [focus, setFocus] = useState(() => parseWorkoutFocus('full', undefined));
  const canCreate = focus.targetMuscles.length > 0 && (createBlank || (!equipmentLoading && equipment.length > 0));
  const choiceStyle = (selected: boolean) => [
    s.choice, { backgroundColor: selected ? colors.selected : colors.surface, borderColor: selected ? colors.selected : colors.border },
  ];
  // Back from review keeps these choices. Saving dismisses both screens to the calendar.
  const startCreating = (emptyTemplate = false) => {
    if (!canCreate) return;
    Alert.alert(
      emptyTemplate ? 'Create Empty Template' : 'Create Custom Workout',
      emptyTemplate
        ? 'Create one blank exercise box for each selected muscle group. Add your own exercise names, videos and set details. Duration will not determine the template.'
        : 'SpiceStrong will choose exercises based on your selected muscle groups, equipment, workout time, and intensity. You can review and edit the plan before saving.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Okay', onPress: () => router.push({
          pathname: '/screens/WorkoutBuilderScreen',
          params: { location, minutes: String(minutes), intensity, equipment: emptyTemplate ? 'Bodyweight' : equipment.join(','),
            cardio: cardioPreferences.join(','), restrictions: healthRestrictions.join(','),
            ...(selectedDay !== undefined ? { day: selectedDay } : {}),
            area: focus.area, muscles: focus.targetMuscles.join(','), fromSetup: '1',
            ...(emptyTemplate ? { template: '1' } : { recommend: '1' }) },
        }) },
      ],
    );
  };

  const changeArea = (area: WorkoutArea) => setFocus(current => current.area === area ? current : parseWorkoutFocus(area, undefined));
  const toggleMuscle = (muscle: MuscleFocusId) => setFocus(current => ({ ...current,
    targetMuscles: current.targetMuscles.includes(muscle) ? current.targetMuscles.filter(id => id !== muscle) : [...current.targetMuscles, muscle],
  }));
  return <View style={[s.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close workout setup" onPress={() => router.back()}
        style={[s.close, { backgroundColor: colors.surface }]}>
        <Ionicons name="close" size={22} color={colors.text} />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={[s.title, { color: colors.text }]}>Create Custom Workout</Text>
      <HomeButton />
    </View>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: 24 }]}>
      <View style={[s.section, { marginBottom: 2 }]}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>How do you want to start?</Text>
        <View style={s.row}>
          {[{ id: false, title: 'Build my workout', subtitle: 'Choose exercises now' }, { id: true, title: 'Blank template', subtitle: 'Choose exercises later' }].map(option => <TouchableOpacity key={String(option.id)} accessibilityRole="radio" accessibilityState={{ checked: createBlank === option.id }} onPress={() => setCreateBlank(option.id)} style={[...choiceStyle(createBlank === option.id), { flex: 1, minHeight: 74, flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Text style={[s.choiceText, { color: createBlank === option.id ? '#FFFFFF' : colors.text }]}>{option.title}</Text>
            <Text style={[s.helper, { color: createBlank === option.id ? '#FFFFFF' : colors.muted }]}>{option.subtitle}</Text>
          </TouchableOpacity>)}
        </View>
      </View>
      <Text style={[s.subtitle, { color: colors.muted }]}>Set up your custom strength workout.</Text>
      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Location</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Workout location" style={s.row}>
          {WORKOUT_LOCATIONS.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: location === option.value }}
            onPress={() => setLocation(option.value)} activeOpacity={0.8}
            style={[...choiceStyle(location === option.value), { flex: 1 }]}>
            <Text style={[s.choiceText, { color: location === option.value ? '#FFFFFF' : colors.text }]}>{option.label}</Text>
          </TouchableOpacity>)}
        </View>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Workout Type</Text>
        <View accessibilityRole="text" accessibilityLabel="Workout type: Strength Training" style={choiceStyle(true)}>
          <Ionicons name="barbell-outline" size={20} color="#FFFFFF" />
          <Text style={[s.choiceText, { color: '#FFFFFF' }]}>Strength Training</Text>
          <Ionicons name="checkmark-circle" size={19} color="#FFFFFF" />
        </View>
        <Text style={[s.helper, { color: colors.muted }]}>Create custom strength-training workouts.</Text>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Target Time</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Target workout duration" style={s.timeGrid}>
          {[WORKOUT_DURATIONS.slice(0, 2), WORKOUT_DURATIONS.slice(2, 4)].map((row, index) => <View key={index} style={s.row}>
            {row.map(value => <TouchableOpacity key={value} accessibilityRole="radio"
              accessibilityLabel={`${value} minutes`} accessibilityState={{ checked: minutes === value }}
              onPress={() => setMinutes(value)} activeOpacity={0.8}
              style={[...choiceStyle(minutes === value), { flex: 1, minWidth: 0 }]}>
              <Text style={[s.choiceText, { color: minutes === value ? '#FFFFFF' : colors.text }]}>{value} min</Text>
            </TouchableOpacity>)}
          </View>)}
        </View>
        <Text style={[s.helper, { color: colors.muted }]}>Your target time helps you plan. Session length depends on your exercises and rest.</Text>
      </View>
      {!createBlank && equipmentLoading && <Text accessibilityLiveRegion="polite" style={[s.helper, { color: colors.muted }]}>Loading your saved equipment...</Text>}
      {!createBlank && !!equipmentError && <Text accessibilityRole="alert" style={[s.helper, { color: colors.text }]}>{equipmentError}</Text>}
      <WorkoutMuscleFocusFields area={focus.area} selectedMuscles={focus.targetMuscles}
        showEquipment={!createBlank}
        intensity={intensity} onIntensityChange={setIntensity} equipment={equipment} onEquipmentChange={changeEquipment}
        cardioPreferences={cardioPreferences} onCardioChange={setCardioPreferences}
        healthRestrictions={healthRestrictions} onRestrictionsChange={setHealthRestrictions}
        onAreaChange={changeArea} onToggleMuscle={toggleMuscle} />
    </ScrollView>
    <View style={[s.footer, { backgroundColor: colors.background, paddingBottom: insets.bottom + 14 }]}>
      <Text accessibilityLiveRegion="polite" style={[s.summary, { color: colors.muted }]}>{!focus.targetMuscles.length
        ? 'Select at least one muscle group.' : !createBlank && !equipment.length ? 'Select at least one equipment option.'
          : `${focus.targetMuscles.length} muscle group${focus.targetMuscles.length === 1 ? '' : 's'} · ${minutes} min target`}</Text>
      <Text style={[s.actionHint, { color: colors.muted }]}>{createBlank ? 'A starter box will be created for each selected muscle group.' : 'Get suggested exercises for the selected muscle groups.'}</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={createBlank ? 'Create Blank Template' : 'Build Custom Workout'} accessibilityHint={createBlank ? 'Create empty exercise boxes for your selected muscle groups.' : 'Generate an editable workout to review.'}
        accessibilityState={{ disabled: !canCreate }} disabled={!canCreate} onPress={() => startCreating(createBlank)} activeOpacity={0.85}
        style={[s.create, { backgroundColor: colors.selected, opacity: canCreate ? 1 : 0.45 }]}>
        <Text style={s.createText}>{createBlank ? 'Create Blank Template' : 'Build Custom Workout'}</Text>
        <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', gap: 10, alignItems: 'center' },
  close: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 12, paddingTop: 10, gap: 20 },
  title: { flex: 1, minWidth: 0, fontSize: Typography.sectionTitle, lineHeight: 26, fontWeight: '700', fontFamily: Typography.fontFamily },
  subtitle: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 20 },
  section: { gap: 10 },
  sectionTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, lineHeight: 24, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  timeGrid: { gap: 10 },
  choice: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 11, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' },
  choiceText: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  helper: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18 },
  footer: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 12, paddingTop: 10, gap: 5 },
  summary: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 17, textAlign: 'center' },
  actionHint: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 16, textAlign: 'center' },
  create: { minHeight: 50, borderRadius: 15, padding: 12, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  createText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  template: { minHeight: 46, borderRadius: 15, padding: 10, borderWidth: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  templateText: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
});
