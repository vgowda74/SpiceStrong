import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { BrandLockup } from '@/components/BrandName';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { beginOnboardingDraft, getOnboardingDraft, updateOnboardingDraft } from '@/services/onboardingDraftService';
import { prepareWorkoutStartingLoads } from '@/services/workoutStartingLoadService';
import { GOAL_LABELS, type ActivityLevel, type BodyAppearanceSelection, type FitnessGoal, type FitnessProfile, type Gender } from '@/services/fitnessProfileService';
import { BodyAppearancePicker } from '@/components/BodyAppearancePicker';
import { OnboardingNumberWheel } from '@/components/OnboardingNumberWheel';
import { WorkoutEquipmentImage } from '@/components/workouts/WorkoutEquipmentImage';
import { WORKOUT_EQUIPMENT, HOME_EQUIPMENT_OPTIONS, normalizeWorkoutEquipment } from '@/src/workouts/equipmentCatalog';
import { getWorkoutProgramArtwork } from '@/src/workouts/programArtwork';
import { ONBOARDING_ART as ART, prefetchOnboardingArtwork, prepareOnboardingArtwork, onboardingImageSource } from '@/src/workouts/onboardingArtwork';
import { EQUIPMENT_PHOTO_ASSETS } from '@/src/workouts/equipmentPhotoAssets';
import { onboardingRecommendations, type OnboardingWorkoutChoices } from '@/src/workouts/onboardingJourney';

const STEPS = ['gender', 'goal', 'age', 'height', 'weight', 'target', 'activity', 'equipment', 'days', 'duration', 'bodyfat', 'summary'] as const;
const TITLES = ["Who’s training?", 'What are you training for?', 'How old are you?', 'How tall are you?', 'What is your current weight?',
  'Do you have a target weight?', 'How active is your day?', 'What can you train with?', 'How many days work for you?',
  'How long is each session?', 'Know your body-fat range?', 'Your week, ready to explore'];
const ACTIVITIES: { id: ActivityLevel; title: string; detail: string; art: number }[] = [
  { id: 'sedentary', title: 'Mostly sitting', detail: 'Most of the day seated', art: ART.sitting },
  { id: 'lightly_active', title: 'Slightly active', detail: 'Some walking and light movement', art: ART.walking },
  { id: 'moderately_active', title: 'Moderately active', detail: 'Frequently on your feet', art: ART.moving },
  { id: 'very_active', title: 'Very active', detail: 'Physical work or movement most of the day', art: ART.working },
];
const DURATIONS = [{ minutes: 30, label: 'Under 30 min' }, { minutes: 45, label: '30–45 min' }, { minutes: 60, label: '45–60 min' },
  { minutes: 75, label: '60–75 min' }, { minutes: 90, label: '75–90 min' }];
const DEFAULT_CHOICES: OnboardingWorkoutChoices = { location: 'home', equipment: ['Bodyweight'], days: 4, minutes: 45,
  cardio: false, restrictions: [], areas: [], note: '' };
const numbers = (start: number, end: number, step = 1) => Array.from({ length: Math.round((end - start) / step) + 1 }, (_, index) => start + index * step);
const AGE_VALUES = numbers(18, 100);
const HEIGHT_CM = numbers(100, 230);
const HEIGHT_FT = numbers(3, 7);
const WEIGHT_KG = numbers(30, 250, 0.5);
const WEIGHT_LB = numbers(67, 551);

/** A dedicated guest journey. In-app Fitness Profile and workout editors are not reused or restyled. */
export default function WorkoutOnboardingScreen({ initialStep = 0 }: { initialStep?: number }) {
  const { ready, session } = useAuth();
  if (!ready) return null;
  return <WorkoutJourney key={session?.user.id ?? 'guest'} owner={session?.user.id ?? null} initialStep={initialStep} />;
}

function WorkoutJourney({ owner, initialStep }: { owner: string | null; initialStep: number }) {
  const router = useRouter();
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const light = theme === 'performance';
  const c = { background: light ? '#FFFFFF' : '#0F0F0F', ink: light ? '#172334' : '#F8F1E8', muted: light ? '#526176' : '#CDBEAF',
    accent: light ? '#1664D9' : '#A94724', highlight: light ? '#1664D9' : '#FFC09C', card: light ? '#F4F6FA' : '#1C1916',
    selected: light ? '#EAF2FF' : '#352218', border: light ? '#D7E0EC' : '#574335', error: light ? '#A51D24' : '#FFB4AB' };
  const [step, setStep] = useState(initialStep);
  const [draftId, setDraftId] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [goal, setGoal] = useState<FitnessGoal | null>(null);
  const [age, setAge] = useState(30);
  const [height, setHeight] = useState(170);
  const [weight, setWeight] = useState(70);
  const [target, setTarget] = useState<number | undefined>();
  const [activity, setActivity] = useState<ActivityLevel | null>(null);
  const [heightImperial, setHeightImperial] = useState(false);
  const [weightImperial, setWeightImperial] = useState(false);
  const [fatMode, setFatMode] = useState<'pictures' | 'number' | 'skip'>('skip');
  const [bodyFat, setBodyFat] = useState('');
  const [appearance, setAppearance] = useState<BodyAppearanceSelection>();
  const [choices, setChoices] = useState<OnboardingWorkoutChoices>(DEFAULT_CHOICES);
  const [selectedRecommendation, setSelectedRecommendation] = useState('');
  const [baseProfile, setBaseProfile] = useState<FitnessProfile>();
  const mounted = useRef(true);
  const working = useRef(false);
  const measurementValues = useRef<Partial<{ age: number; height: number; weight: number; target: number | undefined }>>({});
  const readMeasurements = () => ({ age: measurementValues.current.age ?? age, height: measurementValues.current.height ?? height,
    weight: measurementValues.current.weight ?? weight, target: 'target' in measurementValues.current ? measurementValues.current.target : target });
  const scroll = useRef<ScrollView>(null);
  const activeStep = STEPS[step];
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    // Let the small portrait/goal set load before competing equipment requests.
    void prepareOnboardingArtwork().then(() => prefetchOnboardingArtwork(Object.values(EQUIPMENT_PHOTO_ASSETS))).catch(() => {});
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    void getOnboardingDraft().then(draft => draft && (draft.ownerId === null || draft.ownerId === owner) ? draft : beginOnboardingDraft(owner)).then(async draft => {
      await prepareOnboardingArtwork();
      if (draft.workoutOnboardingStep === 7) await prepareOnboardingArtwork(Object.values(EQUIPMENT_PHOTO_ASSETS));
      if (draft.workoutOnboardingStep === 11 && draft.workoutOnboardingChoices) {
        const restored = { ...DEFAULT_CHOICES, ...draft.workoutOnboardingChoices, restrictions: [] };
        const covers = onboardingRecommendations(restored).flatMap(item => {
          const art = getWorkoutProgramArtwork(item.id);
          return art?.kind === 'cover' ? [art.source] : [];
        });
        await prepareOnboardingArtwork(covers);
      }
      if (!active) return;
      setDraftId(draft.id);
      const p = draft.workoutOnboardingInputs ? { ...draft.profile, ...draft.workoutOnboardingInputs } : draft.profile;
      if (p) {
        setBaseProfile(draft.profile); setGender(p.gender ?? null); setGoal(p.goal ?? null); setAge(p.age ?? 30); setHeight(p.heightCm ?? 170); setWeight(p.weightKg ?? 70);
        setTarget(p.targetWeightKg); setActivity(p.activityLevel ?? null); setAppearance(p.bodyAppearance);
        setBodyFat(p.bodyFatPercent === undefined ? '' : String(p.bodyFatPercent));
        setFatMode(p.bodyFatPercent !== undefined ? 'number' : p.bodyAppearance ? 'pictures' : 'skip');
      }
      const display = draft.workoutOnboardingDisplay;
      if (display) {
        setHeightImperial(display.heightImperial === true); setWeightImperial(display.weightImperial === true);
        if (display.targetSkipped) setTarget(undefined);
        if (['pictures', 'number', 'skip'].includes(display.bodyFatMode)) setFatMode(display.bodyFatMode);
      }
      const saved = draft.workoutOnboardingChoices;
      if (saved && typeof saved === 'object') setChoices({ ...DEFAULT_CHOICES, ...saved,
        location: ['home', 'gym', 'bodyweight'].includes(saved.location) ? saved.location : 'home',
        equipment: saved.location === 'bodyweight' ? ['Bodyweight'] : normalizeWorkoutEquipment(saved.equipment)
          .filter(item => saved.location !== 'home' || HOME_EQUIPMENT_OPTIONS.some(option => option.id === item)),
        days: [1, 2, 3, 4, 5, 6].includes(saved.days) ? saved.days : 4,
        minutes: DURATIONS.some(item => item.minutes === saved.minutes) ? saved.minutes : 45,
        // No exclusion questions in this onboarding; the existing in-app controls stay separate.
        restrictions: [], areas: [], note: '' });
      if (Number.isInteger(draft.workoutOnboardingStep)) setStep(Math.max(0, Math.min(STEPS.length - 1, draft.workoutOnboardingStep!)));
    }).catch(() => { if (active) setError('Could not load your onboarding. Please try again.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [owner, retry]);
  const goBack = () => {
    if (working.current) return;
    setError('');
    if (step > 0) { setStep(value => value - 1); scroll.current?.scrollTo({ y: 0, animated: false }); }
    else router.replace('/auth/welcome?preview=true');
  };
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => { goBack(); return true; });
    return () => handler.remove();
  });
  const recommendations = useMemo(() => activeStep === 'summary' || activeStep === 'bodyfat' ? onboardingRecommendations(choices) : [], [activeStep, choices]);
  useEffect(() => {
    const covers = recommendations.flatMap(item => {
      const art = getWorkoutProgramArtwork(item.id);
      return art?.kind === 'cover' ? [art.source] : [];
    });
    prefetchOnboardingArtwork(covers);
  }, [recommendations]);
  const recommendation = recommendations.find(item => item.id === selectedRecommendation) ?? recommendations[0];
  const profile = (): FitnessProfile => {
    const { age, height, weight, target } = readMeasurements();
    if (!gender || !goal || !activity) throw new Error('Please complete your profile choices first.');
    if (!Number.isFinite(age) || age < 18 || age > 100 || !Number.isFinite(height) || height < 100 || height > 230
      || !Number.isFinite(weight) || weight < 30 || weight > 250) throw new Error('Review your age, height and weight.');
    if (target !== undefined && (!Number.isFinite(target) || target < 30 || target > 250)) throw new Error('Review your target weight, or skip it.');
    const percent = bodyFat.trim() ? Number(bodyFat) : NaN;
    if (fatMode === 'number' && (!Number.isFinite(percent) || percent < 2 || percent > 75)) throw new Error('Enter a body-fat percentage between 2 and 75, or skip for now.');
    return { ...baseProfile, gender, goal, age, heightCm: height, weightKg: weight, targetWeightKg: target,
      activityLevel: activity, bodyFatPercent: fatMode === 'number' ? percent : undefined,
      bodyAppearance: fatMode === 'pictures' ? appearance : undefined, updatedAt: Date.now() };
  };
  const next = async (skipTarget = false) => {
    if (working.current || !draftId) return;
    if (activeStep === 'gender' && !gender || activeStep === 'goal' && !goal || activeStep === 'activity' && !activity) {
      setError('Choose an option to continue.'); return;
    }
    if (activeStep === 'equipment' && !choices.equipment.length) { setError('Select your equipment, or choose No equipment.'); return; }
    if (activeStep === 'bodyfat' && fatMode === 'pictures' && !appearance) { setError('Choose a reference, enter a known percentage, or skip.'); return; }
    working.current = true; setBusy(true); setError('');
    try {
      const { age, height, weight, target } = readMeasurements();
      setAge(age); setHeight(height); setWeight(weight);
      if (!skipTarget) setTarget(target);
      const inputs: Partial<FitnessProfile> = { gender: gender ?? undefined, goal: goal ?? undefined, age, heightCm: height, weightKg: weight,
        targetWeightKg: skipTarget ? undefined : target, activityLevel: activity ?? undefined,
        bodyFatPercent: fatMode === 'number' && bodyFat.trim() ? Number(bodyFat) : undefined,
        bodyAppearance: fatMode === 'pictures' ? appearance : undefined };
      const finishedProfile = gender && goal && activity ? profile() : undefined;
      if (skipTarget) { measurementValues.current.target = undefined; setTarget(undefined); if (finishedProfile) finishedProfile.targetWeightKg = undefined; }
      const display = { heightImperial, weightImperial, targetSkipped: skipTarget || target === undefined, bodyFatMode: fatMode };
      if (activeStep === 'summary') {
        if (!recommendation || !finishedProfile) throw new Error('Review your equipment and schedule to create a matching plan.');
        const workoutPlans = owner ? await prepareWorkoutStartingLoads(owner, recommendation.plans) : recommendation.plans;
        await updateOnboardingDraft({ profile: finishedProfile, workoutPlans,
          workoutOnboardingChoices: choices, workoutOnboardingStep: step, workoutOnboardingInputs: inputs, workoutOnboardingDisplay: display }, draftId);
        if (mounted.current) router.push('/auth/workout-preview');
      } else {
        if (STEPS[step + 1] === 'equipment') {
          const equipment = choices.location === 'home' ? HOME_EQUIPMENT_OPTIONS.map(option => option.id) : WORKOUT_EQUIPMENT;
          await prepareOnboardingArtwork(equipment.flatMap(item => EQUIPMENT_PHOTO_ASSETS[item] ? [EQUIPMENT_PHOTO_ASSETS[item]] : []));
        }
        if (STEPS[step + 1] === 'summary') {
          await prepareOnboardingArtwork(recommendations.flatMap(item => {
            const art = getWorkoutProgramArtwork(item.id);
            return art?.kind === 'cover' ? [art.source] : [];
          }));
        }
        await updateOnboardingDraft({ ...(finishedProfile ? { profile: finishedProfile } : {}),
          workoutOnboardingChoices: choices, workoutOnboardingStep: step + 1, workoutOnboardingInputs: inputs, workoutOnboardingDisplay: display }, draftId);
        if (mounted.current) { setStep(value => value + 1); scroll.current?.scrollTo({ y: 0, animated: false }); }
      }
    } catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : 'Could not save your preview. Please try again.'); }
    finally { working.current = false; if (mounted.current) setBusy(false); }
  };
  const changeChoices = (patch: Partial<OnboardingWorkoutChoices>) => setChoices(previous => ({ ...previous, ...patch }));
  const changeLocation = (location: OnboardingWorkoutChoices['location']) => changeChoices({ location,
    equipment: location === 'bodyweight' ? ['Bodyweight'] : location === 'home'
      ? choices.equipment.filter(item => HOME_EQUIPMENT_OPTIONS.some(option => option.id === item)) : choices.equipment });
  const heightInches = Math.round(height / 2.54);
  const heightFeet = Math.floor(heightInches / 12);
  const previewHeight = (part: 'feet' | 'inches', value: number) => {
    const inches = Math.round(readMeasurements().height / 2.54);
    measurementValues.current.height = Math.max(40, Math.min(90, part === 'feet' ? value * 12 + inches % 12 : Math.floor(inches / 12) * 12 + value)) * 2.54;
  };
  const radio = (title: string, checked: boolean, action: () => void, detail?: string, art?: number) => <TouchableOpacity key={title}
    accessibilityRole="radio" accessibilityLabel={title} accessibilityState={{ checked, disabled: busy }} disabled={busy} onPress={action}
    style={[s.option, { backgroundColor: checked ? c.selected : c.card, borderColor: checked ? c.highlight : c.border }]}>
    {art !== undefined && <Image source={onboardingImageSource(art)} cachePolicy="memory-disk" transition={0} contentFit="cover" style={s.activityPhoto} accessible={false} />}
    <View style={s.optionText}><Text style={[s.optionTitle, { color: c.ink }]}>{title}</Text>{!!detail && <Text style={[s.detail, { color: c.muted }]}>{detail}</Text>}</View>
    <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} color={checked ? c.highlight : c.muted} size={24} />
  </TouchableOpacity>;
  const photo = (title: string, checked: boolean, action: () => void, art: number, portrait = false) => <TouchableOpacity key={title}
    accessibilityRole="radio" accessibilityLabel={title} accessibilityState={{ checked, disabled: busy }} disabled={busy} onPress={action}
    style={[s.photoTile, portrait && s.portraitTile, { backgroundColor: c.card, borderColor: checked ? c.highlight : c.border }]}>
    <Image source={onboardingImageSource(art)} cachePolicy="memory-disk" transition={0} contentFit="cover" style={[s.photo, portrait && { height: 300 }]} accessible={false} />
    <View style={[s.photoCaption, { backgroundColor: checked ? c.selected : c.card }]}>
      <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} style={[s.photoLabel, { color: c.ink, flex: 1 }]}>{title}</Text>
      {checked && <Ionicons name="checkmark-circle" color={c.highlight} size={24} />}
    </View>
  </TouchableOpacity>;
  const units = (labels: readonly [string, string], imperial: boolean, change: (value: boolean) => void) => <View accessibilityRole="radiogroup" style={[s.units, { backgroundColor: c.card }]}>
    {labels.map((label, index) => <TouchableOpacity key={label} accessibilityRole="radio" accessibilityState={{ checked: imperial === !!index }}
      onPress={() => change(!!index)} style={[s.unit, { backgroundColor: imperial === !!index ? c.accent : 'transparent' }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[s.photoLabel, { color: imperial === !!index ? '#FFFFFF' : c.muted }]}>{label}</Text>
    </TouchableOpacity>)}
  </View>;
  const weightWheel = (value: number, change: (value: number) => void, label: string) => <>
    {units(['kg', 'lb'], weightImperial, setWeightImperial)}
    <View style={s.measurement}><OnboardingNumberWheel key={weightImperial ? 'lb' : 'kg'} values={weightImperial ? WEIGHT_LB : WEIGHT_KG}
      value={weightImperial ? value * 2.2046226218 : value}
      onValuePreview={nextValue => { measurementValues.current[label === 'Target weight' ? 'target' : 'weight'] = weightImperial ? nextValue / 2.2046226218 : nextValue; }}
      onChange={nextValue => change(weightImperial ? nextValue / 2.2046226218 : nextValue)}
      label={label} showLabel={false} suffix={weightImperial ? 'lb' : 'kg'} accent={c.highlight} /></View>
  </>;
  const text = (value: string) => <Text style={[s.detail, { color: c.muted }]}>{value}</Text>;
  const link = (label: string, action: () => void) => <TouchableOpacity accessibilityRole="button" onPress={action} disabled={busy} style={s.link}>
    <Text style={[s.linkText, { color: c.highlight }]}>{label}</Text>
  </TouchableOpacity>;
  const renderStep = () => {
    switch (activeStep) {
      case 'gender': return <><View accessibilityRole="radiogroup" style={s.grid}>
        {photo('Male', gender === 'male', () => setGender('male'), ART.male, true)}
        {photo('Female', gender === 'female', () => setGender('female'), ART.female, true)}
      </View>{radio('Other or prefer not to say', gender === 'other', () => setGender('other'))}</>;
      case 'goal': return <View accessibilityRole="radiogroup" style={s.grid}>
        {(['muscle_gain', 'fat_loss', 'maintenance', 'recomposition'] as const).map((item, index) => photo(GOAL_LABELS[item].label,
          goal === item, () => setGoal(item), [ART.strength, ART.running, ART.maintenance, ART.recomposition][index]))}
      </View>;
      case 'age': return <View style={s.measurement}><OnboardingNumberWheel values={AGE_VALUES} value={age} onChange={setAge} onValuePreview={value => { measurementValues.current.age = value; }} label="Age in years" showLabel={false} suffix="years" accent={c.highlight} /></View>;
      case 'height': return <>{units(['cm', 'ft / in'], heightImperial, setHeightImperial)}
        <View style={[s.measurement, heightImperial && s.heightPair]}>{heightImperial ? <>
          <OnboardingNumberWheel values={HEIGHT_FT} value={heightFeet} onValuePreview={value => previewHeight('feet', value)}
            onChange={value => { previewHeight('feet', value); setHeight(readMeasurements().height); }} label="Feet" suffix="ft" accent={c.highlight} />
          <OnboardingNumberWheel key={`inches-${heightFeet}`} values={numbers(heightFeet === 3 ? 4 : 0, heightFeet === 7 ? 6 : 11)} value={heightInches % 12}
            onValuePreview={value => previewHeight('inches', value)} onChange={value => { previewHeight('inches', value); setHeight(readMeasurements().height); }} label="Inches" suffix="in" accent={c.highlight} />
        </> : <OnboardingNumberWheel values={HEIGHT_CM} value={height} onValuePreview={value => { measurementValues.current.height = value; }}
          onChange={setHeight} label="Height in centimeters" showLabel={false} suffix="cm" accent={c.highlight} />}</View>
      </>;
      case 'weight': return weightWheel(weight, setWeight, 'Current weight');
      case 'target': return <>
        {target === undefined ? radio('Enter a target weight', false, () => { measurementValues.current.target = readMeasurements().weight; setTarget(readMeasurements().weight); }) : weightWheel(target, setTarget, 'Target weight')}
        {link('Skip for now', () => { void next(true); })}
      </>;
      case 'activity': return <>{text('Think about your usual day, outside your planned workouts.')}
        <View accessibilityRole="radiogroup" style={s.stack}>{ACTIVITIES.map(item => radio(item.title,
          activity === item.id || item.id === 'very_active' && activity === 'extremely_active', () => setActivity(item.id), item.detail, item.art))}</View>
      </>;
      case 'equipment': return <><View accessibilityRole="radiogroup" style={s.locationRow}>
        {([{ id: 'gym', label: 'Gym', icon: 'barbell-outline' }, { id: 'home', label: 'Home', icon: 'fitness-outline' },
          { id: 'bodyweight', label: 'No equipment', icon: 'body-outline' }] as const).map(item => <TouchableOpacity key={item.id}
          accessibilityRole="radio" accessibilityLabel={item.label} accessibilityState={{ checked: choices.location === item.id }}
          onPress={() => changeLocation(item.id)} style={[s.locationTile, { backgroundColor: choices.location === item.id ? c.selected : c.card, borderColor: choices.location === item.id ? c.highlight : c.border }]}>
          <Ionicons name={item.icon} size={32} color={choices.location === item.id ? c.highlight : c.muted} />
          <Text numberOfLines={2} style={[s.tileLabel, { color: c.ink }]}>{item.label}</Text>
        </TouchableOpacity>)}
      </View>
        {choices.location !== 'bodyweight' && <><Text style={[s.section, { color: c.ink }]}>Select your equipment</Text>
          {text('Scroll to see all equipment. Select only what you can use.')}
          <View style={s.grid}>{(choices.location === 'home' ? HOME_EQUIPMENT_OPTIONS.map(option => option.id) : WORKOUT_EQUIPMENT).filter(value => value !== 'Bodyweight').map(item => {
            const checked = choices.equipment.includes(item);
            return <TouchableOpacity key={item} accessibilityRole="checkbox" accessibilityLabel={item} accessibilityState={{ checked }}
              onPress={() => changeChoices({ equipment: checked ? choices.equipment.filter(value => value !== item) : [...choices.equipment, item] })}
              style={[s.equipmentTile, { backgroundColor: checked ? c.selected : c.card, borderColor: checked ? c.highlight : c.border }]}>
              <WorkoutEquipmentImage equipment={item} size={76} preparedImage={EQUIPMENT_PHOTO_ASSETS[item] ? onboardingImageSource(EQUIPMENT_PHOTO_ASSETS[item]) : undefined} /><Text style={[s.tileLabel, { color: c.ink }]}>{item}</Text>
              <View style={s.tick}><Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={checked ? c.highlight : c.muted} /></View>
            </TouchableOpacity>;
          })}</View></>}
      </>;
      case 'days': return <View accessibilityRole="radiogroup" style={s.grid}>{[1, 2, 3, 4, 5, 6].map(day => <TouchableOpacity key={day}
        accessibilityRole="radio" accessibilityLabel={`${day} training days per week`} accessibilityState={{ checked: choices.days === day }}
        onPress={() => changeChoices({ days: day })} style={[s.dayTile, { backgroundColor: choices.days === day ? c.selected : c.card, borderColor: choices.days === day ? c.highlight : c.border }]}>
        <Text style={[s.dayNumber, { color: choices.days === day ? c.highlight : c.ink }]}>{day}</Text>
        <Text style={[s.detail, { color: c.muted }]}>{day === 1 ? 'day' : 'days'}</Text>
      </TouchableOpacity>)}</View>;
      case 'duration': return <><View accessibilityRole="radiogroup" style={s.stack}>{DURATIONS.map(item => radio(item.label,
        choices.minutes === item.minutes, () => changeChoices({ minutes: item.minutes })))}</View>
        <View style={[s.switchRow, { borderColor: c.border }]}><View style={s.optionText}><Text style={[s.optionTitle, { color: c.ink }]}>Include cardio</Text>
          {text('Included in your session time.')}</View><Switch accessibilityLabel="Include cardio" value={choices.cardio}
            trackColor={{ true: c.accent }} onValueChange={cardio => changeChoices({ cardio })} /></View>
      </>;
      case 'bodyfat': return <>{text('Optional · Enter a recent measurement, choose a rough reference, or skip.')}
        {radio('Enter a known percentage', fatMode === 'number', () => setFatMode('number'))}
        {fatMode === 'number' && <TextInput accessibilityLabel="Known body-fat percentage" keyboardType="decimal-pad" placeholder="— %"
          placeholderTextColor={c.muted} value={bodyFat} maxLength={5} onChangeText={value => setBodyFat(value.replace(',', '.'))}
          style={[s.percentInput, { color: c.ink, borderColor: c.border, backgroundColor: c.card }]} />}
        {radio('Choose a picture reference', fatMode === 'pictures', () => setFatMode('pictures'), 'A rough self-estimate, not a measurement')}
        {fatMode === 'pictures' && gender && <BodyAppearancePicker gender={gender} value={appearance} onChange={setAppearance}
          accentColor={c.highlight} selectedColor={c.selected} />}
        {radio('Skip for now', fatMode === 'skip', () => { setFatMode('skip'); setAppearance(undefined); setBodyFat(''); })}
      </>;
      case 'summary': return <>{text('Matched to your available equipment and schedule. Preview only—nothing is added to an account yet.')}
        <View style={s.metrics}><Text style={[s.metric, { color: c.highlight, backgroundColor: c.selected }]}>{choices.days} days / week</Text>
          <Text style={[s.metric, { color: c.highlight, backgroundColor: c.selected }]}>{DURATIONS.find(item => item.minutes === choices.minutes)?.label} / session</Text></View>
        {!recommendation ? <>{text('No plan matches these choices yet. Review your equipment, schedule or cardio selection.')}
          {link('Review equipment', () => setStep(7))}{link('Review training days', () => setStep(8))}</> : <>
          <Text style={[s.section, { color: c.ink }]}>{recommendation.kind === 'package' ? 'Recommended starter package' : 'Your custom week'}</Text>
          {recommendation.kind === 'custom' && text('No existing package matches this setup. This is a custom week; our original packages are unchanged.')}
          <View accessibilityRole="radiogroup" style={s.stack}>{recommendations.map(item => {
            const artwork = getWorkoutProgramArtwork(item.id);
            const art = artwork?.kind === 'cover' ? artwork : undefined;
            return <TouchableOpacity key={item.id} accessibilityRole="radio" accessibilityLabel={item.name} accessibilityState={{ checked: item.id === recommendation.id }}
              onPress={() => setSelectedRecommendation(item.id)} style={[s.packageCard, { backgroundColor: item.id === recommendation.id ? c.selected : c.card, borderColor: item.id === recommendation.id ? c.highlight : c.border }]}>
              <Image source={onboardingImageSource(art?.source ?? ART.recomposition)} cachePolicy="memory-disk" transition={0} contentFit="contain" style={[s.packageArt, { backgroundColor: art?.background ?? c.card }]} accessible={false} />
              <Text numberOfLines={2} style={[s.photoLabel, { color: c.ink, flex: 1 }]}>{item.name}</Text>
              <Ionicons name={item.id === recommendation.id ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={c.highlight} />
            </TouchableOpacity>;
          })}</View>
          {text('Select a package, then open your Day 1 workout on the next screen. The other days unlock after signing in.')}
          {text('Packages keep their original sets and repetitions. Session length is a guide; actual time varies.')}
          <View style={[s.note, { backgroundColor: c.card }]}><Text style={[s.optionTitle, { color: c.ink }]}>Make it work for you</Text>
            {text('Choose exercises that suit your comfort level and physical limitations. After signing in, use Swap to choose an alternative. If you’re unsure what is suitable, seek qualified guidance.')}</View>
        </>}
      </>;
    }
  };
  const usesWheel = ['age', 'height', 'weight', 'target'].includes(activeStep);
  const stepContent = <>
    <Text accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.title, { color: c.ink }]}>{TITLES[step]}</Text>
    <View pointerEvents={busy ? 'none' : 'auto'} style={s.stack}>{renderStep()}</View>
    {!!error && <Text accessibilityRole="alert" style={[s.detail, { color: c.error }]}>{error}</Text>}
  </>;
  if (loading || !draftId) return <View style={[s.loading, { backgroundColor: c.background }]}>{loading ? <ActivityIndicator color={c.highlight} /> : <>
    <Text accessibilityRole="alert" style={[s.detail, { color: c.error }]}>{error}</Text>{link('Try again', () => setRetry(value => value + 1))}</>}</View>;
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.screen, { backgroundColor: c.background, paddingTop: insets.top }]}>
    <View style={s.header}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} disabled={busy} style={s.back}>
      <Ionicons name="chevron-back" size={25} color={c.ink} /></TouchableOpacity>
      <BrandLockup fontSize={20} style={{ flex: 1 }} />
      <Text accessibilityLabel={`Step ${step + 1} of ${STEPS.length}`} style={[s.stepLabel, { color: c.muted }]}>{step + 1} / {STEPS.length}</Text></View>
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: STEPS.length, now: step + 1 }} style={[s.progress, { backgroundColor: c.border }]}>
      <View style={[s.progressFill, { width: `${(step + 1) / STEPS.length * 100}%`, backgroundColor: c.accent }]} /></View>
    {usesWheel ? <View style={[s.content, { flex: 1 }]}>{stepContent}</View>
      : <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content} showsVerticalScrollIndicator>
        {stepContent}
      </ScrollView>}
    <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 14), backgroundColor: c.background, borderColor: c.border }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: busy || activeStep === 'summary' && !recommendation, busy }}
        disabled={busy || activeStep === 'summary' && !recommendation} onPress={() => void next()}
        style={[s.primary, { backgroundColor: c.accent, opacity: busy || activeStep === 'summary' && !recommendation ? 0.55 : 1 }]}>
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.primaryText}>{activeStep === 'summary' ? 'Show my Day 1 workout' : activeStep === 'days' ? `Continue with ${choices.days} days` : 'Continue'}</Text>}
      </TouchableOpacity>
    </View>
  </KeyboardAvoidingView>;
}

const s = StyleSheet.create({
  screen: { flex: 1 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 56, gap: 10 },
  brand: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '800' },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepLabel: { fontFamily: Typography.fontFamily, fontSize: 13 },
  progress: { height: 5, marginHorizontal: 24, borderRadius: 8, overflow: 'hidden', marginBottom: 8 },
  progressFill: { height: '100%', borderRadius: 8 },
  content: { width: '100%', maxWidth: 660, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 24, paddingBottom: 28, gap: 24, flexGrow: 1 },
  title: { fontFamily: Typography.fontFamily, fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.5 },
  photoLabel: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  heightPair: { flexDirection: 'row', gap: 16 },
  locationRow: { flexDirection: 'row', gap: 8 },
  locationTile: { flex: 1, minWidth: 0, minHeight: 106, borderWidth: 1.5, borderRadius: 14, padding: 10, alignItems: 'center', justifyContent: 'center', gap: 10 },
  packageCard: { borderWidth: 1.5, borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  packageArt: { width: 88, height: 88, borderRadius: 12 },
  stack: { gap: 14 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  option: { minHeight: 72, borderWidth: 1.5, borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  optionText: { flex: 1, minWidth: 0, gap: 5 }, optionTitle: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  detail: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 21 },
  activityPhoto: { width: 66, height: 82, borderRadius: 10, backgroundColor: '#F4F6FA' },
  photoTile: { width: '47.8%', flexGrow: 1, overflow: 'hidden', borderRadius: 18, borderWidth: 2 },
  portraitTile: { minHeight: 270 }, photo: { width: '100%', height: 165 },
  photoCaption: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 4, padding: 12 },
  measurement: { paddingVertical: 28, justifyContent: 'center', minHeight: 280 },
  units: { flexDirection: 'row', borderRadius: 14, padding: 4, alignSelf: 'flex-start', minWidth: 210 },
  unit: { flex: 1, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 12, alignItems: 'center' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center', padding: 8 },
  linkText: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 23, fontWeight: '700', textAlign: 'center' },
  section: { fontFamily: Typography.fontFamily, fontSize: 20, lineHeight: 27, fontWeight: '700', marginTop: 5 },
  equipmentTile: { width: '47.8%', flexGrow: 1, borderRadius: 14, borderWidth: 1.5, padding: 12, minHeight: 132, alignItems: 'center', gap: 8 },
  tileLabel: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  tick: { position: 'absolute', top: 8, right: 8 },
  dayTile: { width: '30%', flexGrow: 1, minHeight: 128, alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1.5, borderRadius: 18 },
  dayNumber: { fontFamily: Typography.fontFamily, fontSize: 40, fontWeight: '800' },
  switchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 18, borderTopWidth: 1, gap: 12, marginTop: 10 },
  percentInput: { fontFamily: Typography.fontFamily, fontSize: 44, fontWeight: '700', minHeight: 100, textAlign: 'center', borderWidth: 1, borderRadius: 18 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { padding: 12, borderRadius: 12, fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700' },
  previewRow: { minHeight: 68, borderWidth: 1, borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayLabel: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '700' }, note: { padding: 16, borderRadius: 16, gap: 8 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, paddingHorizontal: 24 },
  primary: { minHeight: 58, borderRadius: 16, alignItems: 'center', justifyContent: 'center', padding: 15, width: '100%', maxWidth: 612, alignSelf: 'center' },
  primaryText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 17, fontWeight: '700', textAlign: 'center' },
});
