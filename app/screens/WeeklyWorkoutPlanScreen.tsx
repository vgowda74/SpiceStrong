import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/auth/AuthProvider';
import { HomeButton } from '@/components/HomeButton';
import { useAppTheme } from '@/src/theme/AppTheme';
import { createRecommendedWorkout } from '@/src/workouts/recommendations';
import { validatePlan } from '@/src/workouts/domain';
import { MUSCLE_FOCUS_OPTIONS, type MuscleFocusId } from '@/src/workouts/muscleFocus';
import { DEFAULT_WORKOUT_DURATION, WORKOUT_DURATIONS, type WorkoutIntensity } from '@/src/workouts/setup';
import { WORKOUT_EQUIPMENT, HOME_EQUIPMENT_OPTIONS } from '@/src/workouts/equipmentCatalog';
import { CARDIO_TRAINING_OPTIONS, HEALTH_RESTRICTION_OPTIONS, type CardioPreferenceId, type HealthRestrictionId } from '@/src/workouts/preferences';
import { getSavedWorkoutEquipment } from '@/services/workoutSetupPreferences';
import { getWorkoutPlan, saveWorkoutPlan } from '@/services/workoutPlannerService';
import { getOnboardingDraft, updateOnboardingDraft } from '@/services/onboardingDraftService';
import { createRunningPlan, RUNNING_PRESETS } from '@/src/workouts/running';
import type { WorkoutPlan } from '@/src/workouts/types';
import { WorkoutEquipmentSelector } from '@/components/workouts/WorkoutEquipmentSelector';
import { WorkoutPreferenceSelector } from '@/components/workouts/WorkoutPreferenceSelector';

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
};

export default function WeeklyWorkoutPlanScreen() {
  const owner = useAuth().session?.user.id;
  const { id, onboarding } = useLocalSearchParams<{ id?: string; onboarding?: string }>();
  const pathname = usePathname();
  const isOnboarding = pathname === '/auth/workout-plan' || (onboarding === 'true' && !id);
  const hasPlanId = !!id && !isOnboarding;
  const router = useRouter();
  const goBack = () => {
    if (isOnboarding) router.replace('/auth/meal-choice');
    else router.back();
  };
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = { bg: light ? '#FFFFFF' : '#0F0F0F', text: light ? '#172334' : '#F8F1E8', muted: light ? '#65758A' : '#C5B5A5', card: light ? '#F0F4FA' : '#231D18', border: light ? '#D7E0EC' : '#49382D', accent: light ? '#1664D9' : '#A94724' };
  const tones = [
    { fill: '#1D5AA9', ink: light ? '#164F96' : '#B3D3FF', soft: light ? '#EDF4FF' : '#1B2A40', border: light ? '#C8DAF5' : '#3C5676' },
    { fill: '#176F68', ink: light ? '#145E58' : '#A3E4D7', soft: light ? '#EBF8F4' : '#17332E', border: light ? '#BDE2D7' : '#365C52' },
    { fill: '#6845A6', ink: light ? '#623C9D' : '#DCC7FF', soft: light ? '#F4EFFF' : '#2A203A', border: light ? '#DDCDF5' : '#58456E' },
    { fill: '#A14726', ink: light ? '#8E3D21' : '#FFC7AC', soft: light ? '#FFF2EA' : '#38251C', border: light ? '#F0D1BF' : '#6A4936' },
  ];
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [workoutType, setWorkoutType] = useState<'strength' | 'running' | null>(null);
  const [editing, setEditing] = useState<WorkoutPlan | null>(null);
  const [runSettings, setRunSettings] = useState<NonNullable<WorkoutPlan['running']>>({ level: 'beginner', runSeconds: 60, walkSeconds: 90, autoProgress: true, revision: 0, changedAt: new Date().toISOString() });
  const [planReady, setPlanReady] = useState(!id && !isOnboarding);
  const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]);
  const [minutes, setMinutes] = useState(DEFAULT_WORKOUT_DURATION);
  const [intensity, setIntensity] = useState<WorkoutIntensity>('basic');
  const [equipment, setEquipment] = useState<string[]>(['Bodyweight', 'Dumbbells']);
  const [cardio, setCardio] = useState<CardioPreferenceId[]>([]);
  const [restrictions, setRestrictions] = useState<HealthRestrictionId[]>([]);
  const [equipmentReady, setEquipmentReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [selector, setSelector] = useState<'equipment' | 'cardio' | 'restrictions' | null>(null);

  useEffect(() => {
    if (isOnboarding || !owner || !id) return;
    let current = true;
    void getWorkoutPlan(owner, id).then(plan => {
      if (!current) return;
      if (!plan || plan.workoutType !== 'running') throw new Error('This running plan is unavailable.');
      setEditing(plan); setWorkoutType('running'); setWeekdays(plan.weekdays);
      setDaysPerWeek(plan.weekdays.length); setMinutes(plan.targetMinutes ?? 25); setPlanReady(true);
      if (plan.running) setRunSettings(plan.running);
    }).catch(failure => { if (current) setError(failure instanceof Error ? failure.message : 'Could not load your plan.'); });
    return () => { current = false; };
  }, [owner, id, isOnboarding]);

  useEffect(() => {
    if (!isOnboarding) return;
    let active = true;
    setPlanReady(false);
    void getOnboardingDraft().then(draft => {
      if (!active) return;
      const plans = draft?.workoutPlans;
      const first = plans?.[0];
      if (!first) return;
      const days = [...new Set(plans!.flatMap(plan => plan.weekdays))].sort((a, b) => a - b);
      const type = first.workoutType === 'running' ? 'running' : 'strength';
      if ((type === 'strength' ? [3, 4, 5] : [3, 4, 5, 6]).includes(days.length)) {
        setDaysPerWeek(days.length); setWeekdays(days);
      }
      setWorkoutType(type);
      setMinutes(first.targetMinutes ?? DEFAULT_WORKOUT_DURATION);
      if (first.running) setRunSettings(first.running);
      if (first.intensity) setIntensity(first.intensity);
      if (first.availableEquipment?.length) setEquipment(first.availableEquipment);
      setCardio(first.cardioPreferences ?? []);
      setRestrictions(first.healthRestrictions ?? []);
    }).catch(() => { if (active) setError('Could not load your workout preview. You can choose your preferences again.'); })
      .finally(() => { if (active) setPlanReady(true); });
    return () => { active = false; };
  }, [isOnboarding]);

  useEffect(() => {
    if (isOnboarding || !owner) { setEquipmentReady(true); return; }
    let active = true;
    void getSavedWorkoutEquipment(owner).then(saved => {
      if (active && saved?.length) setEquipment(saved);
    }).catch(() => {}).finally(() => { if (active) setEquipmentReady(true); });
    return () => { active = false; };
  }, [owner, isOnboarding]);

  const chooseDays = (count: number) => {
    setDaysPerWeek(count);
    const preferred: Record<number, number[]> = { 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] };
    setWeekdays(preferred[count]);
  };
  const toggleWeekday = (day: number) => setWeekdays(current => current.includes(day)
    ? current.length > 1 ? current.filter(value => value !== day) : current
    : current.length < daysPerWeek ? [...current, day].sort((a, b) => a - b) : current);
  const preferenceRow = (label: string, detail: string, onPress: () => void) => <TouchableOpacity accessibilityRole="button"
    accessibilityLabel={`${label}: ${detail}`} onPress={onPress} style={[s.preferenceRow, { borderBottomColor: c.border }, isOnboarding && visual.onboardingPreference]}>
    {isOnboarding && <View style={[visual.preferenceIcon, { backgroundColor: tones[3].soft }]}><Ionicons name={label === 'Available equipment' ? 'barbell-outline' : label === 'Movements to avoid' ? 'shield-checkmark-outline' : 'heart-outline'} size={20} color={tones[3].ink} /></View>}
    <Text style={[s.preferenceLabel, { color: c.text }]}>{label}</Text>
    <Text style={[s.preferenceDetail, { color: c.muted }]}>{detail}</Text>
    <Ionicons name="chevron-forward" size={18} color={c.text} />
  </TouchableOpacity>;
  const generate = async () => {
    if ((!isOnboarding && !owner) || saving || !planReady || !workoutType || weekdays.length !== daysPerWeek || (workoutType === 'strength' && !equipment.length)) return;
    setSaving(true); setError('');
    try {
      let previewId: string | undefined;
      if (isOnboarding) {
        const draft = await getOnboardingDraft();
        if (!draft?.profile) throw new Error('Complete your fitness goals before creating your workout preview.');
        previewId = draft.id;
      }
      if (workoutType === 'running') {
        const plan = createRunningPlan(weekdays, minutes);
        const runningPlan: WorkoutPlan = { ...plan, running: { ...runSettings, revision: (editing?.running?.revision ?? -1) + 1,
          changedAt: new Date().toISOString(), progressionNote: undefined }, ...(editing ? { id: editing.id, oneTimeDate: editing.oneTimeDate } : {}) };
        if (isOnboarding) {
          await updateOnboardingDraft({ workoutPlans: [validatePlan(runningPlan, { requireWeights: false })] }, previewId);
          router.replace('/auth/workout-preview');
          return;
        }
        if (!owner) return;
        await saveWorkoutPlan(owner, runningPlan);
        router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(weekdays[0]), selection: String(Date.now()) } });
        return;
      }
      const split = WEEKLY_SPLITS[daysPerWeek];
      if (!split) throw new Error('Choose three, four or five training days.');
      const assignments = weekdays.map((weekday, index) => {
        const focus = split[index % split.length];
        const location = equipment.some(value => !HOME_EQUIPMENT_OPTIONS.some(option => option.id === value)) ? 'gym' : 'home';
        const recommendation = createRecommendedWorkout({ location, targetMinutes: minutes, intensity,
          availableEquipment: equipment, area: focus.area, targetMuscles: focus.muscles,
          cardioPreferences: cardio, healthRestrictions: restrictions });
        return { ...recommendation.plan, name: `${focus.title} · ${minutes} min`, weekdays: [weekday], updatedAt: new Date().toISOString() };
      });
      if (isOnboarding) {
        await updateOnboardingDraft({ workoutPlans: assignments.map(plan => validatePlan(plan, { requireWeights: false })) }, previewId);
        router.replace('/auth/workout-preview');
        return;
      }
      if (!owner) return;
      for (const plan of assignments) await saveWorkoutPlan(owner, plan);
      router.dismissTo({ pathname: '/screens/WorkoutPlannerScreen', params: { day: String(weekdays[0]), selection: String(Date.now()) } });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not create your weekly plan. Please try again.');
    } finally { setSaving(false); }
  };

  const chip = (selected: boolean, tone = 0) => [s.chip, {
    backgroundColor: selected ? isOnboarding ? tones[tone].fill : c.accent : isOnboarding ? tones[tone].soft : c.card,
    borderColor: selected ? isOnboarding ? tones[tone].fill : c.accent : isOnboarding ? tones[tone].border : c.border,
  }];
  const question = (number: number, icon: React.ComponentProps<typeof Ionicons>['name'], title: string, children: React.ReactNode) => {
    if (!isOnboarding) return <><Text style={[s.section, { color: c.text }]}>{number === 4 ? 'Experience' : number === 5 ? 'More preferences' : title}</Text>{children}</>;
    const tone = tones[(number - 1) % tones.length];
    return <View style={[visual.questionCard, { backgroundColor: light ? '#FFFFFF' : '#1A1714', borderColor: tone.border }]}>
      <View style={visual.questionHeader}>
        <View style={[visual.questionIcon, { backgroundColor: tone.soft }]}><Ionicons name={icon} size={23} color={tone.ink} /></View>
        <Text accessibilityRole="header" style={[visual.questionTitle, { color: c.text }]}>{title}</Text>
        <Text style={[visual.questionNumber, { color: tone.ink }]}>{String(number).padStart(2, '0')}</Text>
      </View>
      {children}
    </View>;
  };
  return <View style={[s.screen, { backgroundColor: c.bg, paddingTop: insets.top }]}>
    <View style={s.header}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" disabled={isOnboarding && saving} onPress={goBack} style={s.icon}><Ionicons name="arrow-back" size={25} color={c.text} /></TouchableOpacity><Text style={[s.title, { color: c.text }]}>{isOnboarding ? 'Your Workout Plan' : 'Create My Workout Plan'}</Text>{!isOnboarding && <HomeButton />}</View>
    <ScrollView contentContainerStyle={[s.content, isOnboarding && { gap: 17, backgroundColor: light ? '#F7F8FB' : '#100E0C' }, { paddingBottom: insets.bottom + 24 }]}>
      {isOnboarding && <>
        <Text accessibilityRole="header" style={[s.title, { color: c.text, fontSize: 26, lineHeight: 33 }]}>Let's build your workout plan</Text>
        <Text style={[s.intro, { color: c.muted }]}>Choose your training style, schedule, and experience. Preview your plan before creating an account.</Text>
      </>}
      {!planReady && <ActivityIndicator accessibilityLabel="Loading workout preferences" color={c.accent} />}
      {question(1, 'fitness-outline', 'What would you like to plan?', <View style={s.row}>{([{ value: 'strength', label: 'Strength Training', icon: 'barbell-outline', description: 'Build strength', image: require('@/assets/images/workouts/strength-training-model.jpg') }, { value: 'running', label: 'Running', icon: 'walk-outline', description: 'Build endurance', image: require('@/assets/images/workouts/running-model.jpg') }] as const).map(option =>
        <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityState={{ checked: workoutType === option.value, disabled: hasPlanId || saving || !planReady }} disabled={hasPlanId || saving || !planReady}
          onPress={() => { setWorkoutType(option.value); setMinutes(option.value === 'running' ? 30 : DEFAULT_WORKOUT_DURATION); if (option.value === 'strength' && !WEEKLY_SPLITS[daysPerWeek]) chooseDays(3); setError(''); }} style={[...chip(workoutType === option.value), { flex: 1, paddingVertical: 16, gap: 8 }, isOnboarding && visual.typeTile]}>
          {isOnboarding ? <>
            <View style={visual.typePhoto}><Image accessible={false} source={option.image} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
              <View style={[visual.typePhotoIcon, { backgroundColor: tones[0].fill }]}><Ionicons name={option.icon} size={20} color="#FFFFFF" /></View>
              {workoutType === option.value && <View style={visual.typeSelected}><Ionicons name="checkmark-circle" size={23} color={tones[0].fill} /></View>}
            </View>
            <View style={visual.typeCopy}><Text style={[visual.typeName, { color: workoutType === option.value ? '#FFFFFF' : c.text }]}>{option.label}</Text><Text style={[visual.typeDescription, { color: workoutType === option.value ? '#E2EDFF' : c.muted }]}>{option.description}</Text></View>
          </> : <><Ionicons name={option.icon} size={28} color={workoutType === option.value ? '#FFF' : c.text} /><Text style={[s.chipText, { color: workoutType === option.value ? '#FFF' : c.text }]}>{option.label}</Text></>}
        </TouchableOpacity>)}</View>)}
      {!!error && <Text accessibilityRole="alert" style={{ color: c.accent }}>{error}</Text>}
      {workoutType && planReady && <>
      <Text style={[s.intro, { color: c.muted }]}>{workoutType === 'running' ? 'Choose your schedule and experience. We’ll set your run and recovery intervals and guide each session.' : 'Tell us your schedule and what equipment you have. SpiceStrong will assign a balanced workout split for you.'}</Text>
      {question(2, 'calendar-outline', 'How many days each week?', <>
      <View style={s.row}>{(workoutType === 'running' ? [3, 4, 5, 6] : [3, 4, 5]).map(count => <TouchableOpacity key={count} accessibilityRole="radio" accessibilityState={{ checked: daysPerWeek === count }} onPress={() => chooseDays(count)} style={[...chip(daysPerWeek === count, 1), { flex: 1 }, isOnboarding && { minHeight: 58, gap: 2 }]}>{isOnboarding ? <><Text style={[visual.countValue, { color: daysPerWeek === count ? '#FFFFFF' : tones[1].ink }]}>{count}</Text><Text style={[s.chipText, { color: daysPerWeek === count ? '#FFFFFF' : c.muted }]}>days</Text></> : <Text style={[s.chipText, { color: daysPerWeek === count ? '#FFF' : c.text }]}>{count} days</Text>}</TouchableOpacity>)}</View>
      <Text style={[s.section, { color: c.text }]}>Choose your training days ({weekdays.length}/{daysPerWeek})</Text>
      <View style={s.row}>{DAYS.map((day, index) => { const selected = weekdays.includes(index); return <TouchableOpacity key={day} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => toggleWeekday(index)} style={[...chip(selected, 1), { flex: 1, paddingHorizontal: 3 }, isOnboarding && { borderRadius: 10 }]}><Text style={[s.chipText, { color: selected ? '#FFF' : c.text }]}>{day}</Text></TouchableOpacity>; })}</View>
      </>)}
      {question(3, 'time-outline', 'Session length', <View style={s.rowWrap}>{(workoutType === 'running' ? [10, 15, 20, 25, 30, 35, 45, 60] : WORKOUT_DURATIONS).map(value => <TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{ checked: minutes === value }} onPress={() => setMinutes(value)} style={[...chip(minutes === value, 2), { minWidth: workoutType === 'running' ? '30%' : '45%', flexGrow: workoutType === 'running' ? 0 : 1 }]}>{isOnboarding && <Ionicons name="timer-outline" size={17} color={minutes === value ? '#FFFFFF' : tones[2].ink} />}<Text style={[s.chipText, { color: minutes === value ? '#FFF' : c.text }]}>{value} min</Text></TouchableOpacity>)}</View>)}
      {workoutType === 'running' && <>
        {question(4, 'trending-up-outline', 'Your experience', <View style={s.rowWrap}>{RUNNING_PRESETS.map(preset => <TouchableOpacity key={preset.level} accessibilityRole="radio" accessibilityState={{ checked: runSettings.level === preset.level }}
          onPress={() => setRunSettings(current => ({ ...current, level: preset.level, runSeconds: preset.runSeconds, walkSeconds: preset.walkSeconds }))} style={chip(runSettings.level === preset.level, 3)}>
          <Text style={[s.chipText, { color: runSettings.level === preset.level ? '#FFF' : c.text }]}>{preset.label}</Text>
        </TouchableOpacity>)}</View>)}
        <Text style={[s.note, { color: c.muted }]}>{RUNNING_PRESETS.find(item => item.level === runSettings.level)?.detail ?? 'Personal running intervals'}. Your feedback helps us gradually adjust future sessions. Beginners: aim for three nonconsecutive running days.</Text>
      </>}
      {workoutType === 'strength' && <>
      {question(4, 'trending-up-outline', 'Your experience', <View style={s.row}>{([{ value: 'basic', label: 'Beginner', icon: 'leaf-outline' }, { value: 'moderate', label: 'Intermediate', icon: 'flame-outline' }, { value: 'high', label: 'Advanced', icon: 'trophy-outline' }] as const).map(option => <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityState={{ checked: intensity === option.value }} onPress={() => setIntensity(option.value)} style={[...chip(intensity === option.value, 3), { flex: 1, paddingHorizontal: 4 }, isOnboarding && { minHeight: 70, gap: 6 }]}>{isOnboarding && <Ionicons name={option.icon} size={21} color={intensity === option.value ? '#FFFFFF' : tones[3].ink} />}<Text style={[s.chipText, { color: intensity === option.value ? '#FFF' : c.text }]}>{option.label}</Text></TouchableOpacity>)}</View>)}
      {question(5, 'options-outline', 'Make it yours', equipmentReady ? <View style={[s.preferences, { borderTopColor: isOnboarding ? 'transparent' : c.border }]}>
        {preferenceRow('Available equipment', `${equipment.length} selected`, () => setSelector('equipment'))}
        {preferenceRow('Movements to avoid', restrictions.length ? `${restrictions.length} selected` : 'None', () => setSelector('restrictions'))}
        {preferenceRow('Cardio finisher', cardio.length ? `${cardio.length} selected` : 'None', () => setSelector('cardio'))}
      </View> : <ActivityIndicator color={c.accent} />)}
      </>}
      <Text style={[s.note, { color: c.muted }]}>{isOnboarding ? 'This creates a preview only. Nothing is scheduled and no workout starts.' : workoutType === 'running' ? 'Your plan repeats on the selected days. Voice cues guide run and recovery intervals until your session ends.' : 'We assign the muscle groups and exercises. Your plan repeats on the weekdays you selected; you can edit or delete any workout later.'}</Text>
      <TouchableOpacity accessibilityRole="button" disabled={(!isOnboarding && !owner) || saving || (workoutType === 'strength' && (!equipmentReady || !equipment.length)) || weekdays.length !== daysPerWeek} onPress={() => void generate()} style={[s.submit, { backgroundColor: c.accent, opacity: (!isOnboarding && !owner) || saving || weekdays.length !== daysPerWeek ? 0.55 : 1 }]}>
        {saving ? <ActivityIndicator color="#FFF" /> : <><Ionicons name={isOnboarding ? 'eye-outline' : 'calendar-outline'} size={20} color="#FFF" /><Text style={s.submitText}>{isOnboarding ? 'Preview my workout plan' : editing ? 'Save running schedule' : workoutType === 'running' ? 'Create My Running Plan' : 'Create and schedule my plan'}</Text></>}
      </TouchableOpacity>
      </>}
    </ScrollView>
    {selector === 'equipment' && <WorkoutEquipmentSelector selected={equipment}
      onClose={() => setSelector(null)} onApply={values => {
        const supported = WORKOUT_EQUIPMENT.filter(value => values.includes(value));
        if (supported.length) setEquipment(supported);
        setSelector(null);
      }} />}
    {selector === 'restrictions' && <WorkoutPreferenceSelector title="Movements to Avoid" options={HEALTH_RESTRICTION_OPTIONS}
      selected={restrictions} description="Choose movements to exclude from your plan. Leave all unchecked if you have none to avoid."
      onClose={() => setSelector(null)} onApply={values => {
        setRestrictions(HEALTH_RESTRICTION_OPTIONS.filter(option => values.includes(option.id)).map(option => option.id)); setSelector(null);
      }} />}
    {selector === 'cardio' && <WorkoutPreferenceSelector title="Cardio Finisher" options={CARDIO_TRAINING_OPTIONS}
      selected={cardio} description="Choose any cardio movements you want included. Leave all unchecked for no cardio."
      onClose={() => setSelector(null)} onApply={values => {
        setCardio(CARDIO_TRAINING_OPTIONS.filter(option => values.includes(option.id)).map(option => option.id)); setSelector(null);
      }} />}
  </View>;
}

const visual = StyleSheet.create({
  questionCard: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 14 },
  questionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  questionIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  questionTitle: { flex: 1, minWidth: 0, fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 24, fontWeight: '700' },
  questionNumber: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '700' },
  typeTile: { paddingHorizontal: 0, paddingVertical: 0, gap: 0, borderRadius: 15, overflow: 'hidden', alignItems: 'stretch' },
  typePhoto: { height: 104, width: '100%', overflow: 'hidden' },
  typePhotoIcon: { position: 'absolute', left: 8, bottom: 8, width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  typeSelected: { position: 'absolute', top: 7, right: 7, borderRadius: 15, backgroundColor: '#FFFFFF' },
  typeCopy: { paddingHorizontal: 10, paddingVertical: 12, gap: 4 },
  typeName: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  typeDescription: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18 },
  countValue: { fontFamily: Typography.fontFamily, fontSize: 22, lineHeight: 27, fontWeight: '700' },
  preferenceIcon: { width: 34, height: 34, borderRadius: 11, justifyContent: 'center', alignItems: 'center' },
  onboardingPreference: { minHeight: 64 },
});

const s = StyleSheet.create({ screen: { flex: 1 }, header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }, icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '800' }, content: { padding: 16, gap: 13 }, intro: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 21, marginBottom: 4 }, section: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '800', marginTop: 4 }, row: { flexDirection: 'row', gap: 7 }, rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, chip: { minHeight: 44, borderRadius: 14, borderWidth: 1, paddingHorizontal: 10, justifyContent: 'center', alignItems: 'center' }, chipText: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, textAlign: 'center', fontWeight: '700' }, preferences: { borderTopWidth: StyleSheet.hairlineWidth }, preferenceRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth }, preferenceLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 20, fontWeight: '700' }, preferenceDetail: { fontFamily: Typography.fontFamily, fontSize: 13 }, note: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 18, marginTop: 2 }, submit: { minHeight: 52, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 6 }, submitText: { color: '#FFF', fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '800' } });
