import { Typography } from '@/src/theme/typography';
import { useThemedStyles, useAppTheme, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * AutoMealPlanScreen.tsx — SpiceStrong
 * Wizard for auto-generating a 7-day meal plan.
 *
 * Step 1: Meal preferences and saved Fitness Profile targets
 * Step 2: Select which meal slots to fill
 * Step 3: Generating (progress screen)
 * Step 4: Done → Meal Plan, or a read-only onboarding preview
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import { generateAutoMealPlan, type AutoPlanPreferences } from '../../services/autoMealPlanService';
import { calculateMacroTargets, getSavedMacroTargets, type MacroTargets } from '../../services/fitnessProfileService';
import { getOnboardingDraft, updateOnboardingDraft, type OnboardingDraft } from '../../services/onboardingDraftService';
import { generateOnboardingMealPlan } from '../../services/onboardingMealPlanService';
import type { DietaryRestrictions } from '../../services/dietaryService';
import type { DietPreference } from '../../src/utils/dietPreference';
import { assertAccount } from '@/services/accountData';
import { useAuth } from '@/src/auth/AuthProvider';
import { getMealsForRange, type MealSlot } from '../../services/mealPlanService';
import { assertMealPlanStartDate, getMealPlanDates, mealPlanDateKey, parseMealPlanDate } from '@/src/utils/mealPlanDates';
import { checkLimit, recordUsage, type LimitCheck } from '../../services/subscriptionService';
import { trackEvent } from '../../services/analyticsService';
import { maybeShowRatingPrompt } from '../../services/appRatingPromptService';
import PaywallModal from '../../components/PaywallModal';
import { PremiumScreen } from '../../components/PremiumScreen';
import { HomeButton } from '../../components/HomeButton';
import { ProcessingRing } from '../../components/ProcessingRing';

const ORANGE = '#8F3A1F';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';

type Step = 'targets' | 'slots' | 'generating' | 'done';

interface SlotOption {
  slot: MealSlot;
  label: string;
  emoji: string;
  description: string;
}

const SLOT_OPTIONS: SlotOption[] = [
  { slot: 'breakfast', label: 'Breakfast', emoji: '', description: '~25% of daily calories' },
  { slot: 'lunch_dinner', label: 'Lunch', emoji: '', description: '~30% of daily calories' },
  { slot: 'lunch_dinner', label: 'Dinner', emoji: '', description: '~30% of daily calories' },
  { slot: 'snack_dessert', label: 'Snack / Dessert', emoji: '', description: '~15% of daily calories' },
];

const CUISINE_OPTIONS = [
  'Any', 'Indian', 'South Indian', 'Thai', 'Chinese', 'Korean',
  'Japanese', 'Mediterranean', 'Italian', 'Greek', 'American', 'Mexican',
];

const COOK_TIME_OPTIONS: { key: AutoPlanPreferences['cookTimeOption'] | 'any'; label: string }[] = [
  { key: 'any', label: 'Any time' },
  { key: 'under15', label: 'Under 15 min' },
  { key: '15to30', label: '15-30 min' },
  { key: '30to60', label: '30-60 min' },
  { key: '60plus', label: '1 hour+' },
];
const ONBOARDING_DIETARY_TAGS = ['High protein', 'Low fat', 'Low carb', 'Keto', 'Low calorie'];
const ONBOARDING_ALLERGEN_TAGS = ['Vegan', 'Gluten free', 'Dairy free', 'Egg free', 'Nut free', 'Soy free', 'Shellfish free'];
const ONBOARDING_SLOT_ICONS = ['sunny-outline', 'restaurant-outline', 'moon-outline', 'cafe-outline'] as const;

function movePlanDate(key: string, days: number): string {
  const date = parseMealPlanDate(key);
  if (!date) throw new Error('Choose a valid meal-plan start date.');
  date.setDate(date.getDate() + days);
  return mealPlanDateKey(date);
}

function planDateLabel(key: string, weekday = false): string {
  const date = parseMealPlanDate(key);
  if (!date) return key;
  return date.toLocaleDateString(undefined, { ...(weekday ? { weekday: 'short' as const } : {}), month: 'short', day: 'numeric',
    ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {}) });
}

export default function AutoMealPlanScreen() {
  const owner = useAuth().session?.user.id;
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const pathname = usePathname();
  const isOnboarding = pathname === '/auth/meal-plan' || onboarding === 'true';
  return <AutoMealPlanContent key={`${owner ?? 'signed-out'}:${isOnboarding ? 'onboarding' : 'normal'}`} owner={owner} isOnboarding={isOnboarding} />;
}

function AutoMealPlanContent({ owner, isOnboarding }: { owner: string | undefined; isOnboarding: boolean }) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const questionTones = [
    { ink: light ? '#174B9C' : '#B6D2FF', surface: light ? '#EEF5FF' : '#14243A', border: light ? '#B5CDF3' : '#3E6292', choice: light ? '#FFFFFF' : '#1D314B', active: '#235DC8' },
    { ink: light ? '#0A6259' : '#A4E7D7', surface: light ? '#EDFAF5' : '#132F2A', border: light ? '#A4DCCD' : '#3E7569', choice: light ? '#FFFFFF' : '#1C3C35', active: '#08796B' },
    { ink: light ? '#653C9C' : '#DBC4FF', surface: light ? '#F5EFFF' : '#2D213F', border: light ? '#D3BCEE' : '#755991', choice: light ? '#FFFFFF' : '#3A2A50', active: '#7145AC' },
    { ink: light ? '#8C3E20' : '#FFC6A5', surface: light ? '#FFF1E7' : '#38251C', border: light ? '#E6B79D' : '#8B5B40', choice: light ? '#FFFFFF' : '#4A3023', active: '#A84A24' },
  ];
  const questionCard = (index: number) => isOnboarding ? { backgroundColor: questionTones[index].surface, borderColor: questionTones[index].border, borderLeftWidth: 4 } : undefined;
  const questionLabel = (index: number) => isOnboarding ? { color: questionTones[index].ink } : undefined;
  const questionChoice = (index: number, selected: boolean) => isOnboarding ? {
    backgroundColor: selected ? questionTones[index].active : questionTones[index].choice,
    borderColor: selected ? questionTones[index].active : questionTones[index].border,
    minHeight: 44, justifyContent: 'center' as const,
  } : undefined;
  const questionChoiceLabel = (index: number, selected: boolean) => isOnboarding ? { color: selected ? '#FFFFFF' : questionTones[index].ink } : undefined;
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState<Step>('targets');
  const goBack = () => {
    if (isOnboarding && step !== 'generating') router.replace('/auth/meal-choice');
    else router.back();
  };
  const draftRef = useRef<OnboardingDraft | null>(null);
  const previewBusy = useRef(false);
  const generationBusy = useRef(false);
  const confirmReplacement = useRef<((confirmed: boolean) => void) | null>(null);
  const [checkingPlan, setCheckingPlan] = useState(false);
  const [calendarToday, setCalendarToday] = useState(() => mealPlanDateKey(new Date()));
  const [selectedStartDate, setSelectedStartDate] = useState(() => movePlanDate(mealPlanDateKey(new Date()), 1));
  const [visibleWeekStart, setVisibleWeekStart] = useState(() => mealPlanDateKey(new Date()));
  const [generatedRange, setGeneratedRange] = useState<string[]>([]);
  const operation = useRef(0);
  useEffect(() => () => { operation.current += 1; confirmReplacement.current?.(false); }, []);
  useEffect(() => {
    if (isOnboarding) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refreshDay = () => {
      clearTimeout(timer);
      const now = new Date();
      const today = mealPlanDateKey(now);
      setCalendarToday(today);
      setVisibleWeekStart(current => current < today ? today : current);
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refreshDay, Math.max(1000, midnight.getTime() - now.getTime() + 100));
    };
    refreshDay();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refreshDay(); });
    return () => { clearTimeout(timer); listener.remove(); };
  }, [isOnboarding]);
  const [dietPreference, setDietPreference] = useState<DietPreference>('nonveg');
  const [dietaryRestrictions, setDietaryRestrictions] = useState<DietaryRestrictions>({ dietaryTags: [], allergenTags: [] });
  const [hasDraftPantry, setHasDraftPantry] = useState(false);

  // Targets are read-only here. Fitness Profile is the source for all four values.
  const [savedTargets, setSavedTargets] = useState<MacroTargets | null>(null);
  const [targetsStatus, setTargetsStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [targetsRetry, setTargetsRetry] = useState(0);
  const targetsReady = targetsStatus === 'ready' && savedTargets !== null;
  const [servingCount, setServingCount] = useState(2);

  // Refresh after returning from Fitness Profile; ignore late reads after leaving.
  useFocusEffect(useCallback(() => {
    let active = true;
    setSavedTargets(null);
    setTargetsStatus('loading');
    void (async () => {
      let targets: MacroTargets | null;
      if (isOnboarding) {
        const draft = await getOnboardingDraft();
        if (!active) return;
        draftRef.current = draft;
        setDietPreference(draft?.dietPreference ?? 'nonveg');
        setDietaryRestrictions(draft?.dietaryRestrictions ?? { dietaryTags: [], allergenTags: [] });
        setHasDraftPantry(!!draft?.pantryNames?.length);
        targets = draft?.profile ? calculateMacroTargets(draft.profile) : null;
      } else {
        await assertAccount(owner);
        targets = await getSavedMacroTargets();
        await assertAccount(owner);
      }
      if (!active) return;
      if (targets && (!Number.isFinite(targets.calories) || targets.calories <= 0
        || ![targets.proteinG, targets.carbsG, targets.fatG].every(value => Number.isFinite(value) && value >= 0))) {
        setTargetsStatus('missing');
        return;
      }
      setSavedTargets(targets);
      setTargetsStatus(targets ? 'ready' : 'missing');
    })().catch(() => { if (active) setTargetsStatus('error'); });
    return () => { active = false; };
  }, [owner, targetsRetry, isOnboarding]));

  // Step 2: Slots + options
  const [selectedSlots, setSelectedSlots] = useState<Set<number>>(new Set([0, 1, 2])); // breakfast, lunch, dinner default
  const [samePlanEveryDay, setSamePlanEveryDay] = useState(true);
  const [pantryOnly, setPantryOnly] = useState(false);
  const [mealPrepOnly, setMealPrepOnly] = useState(false);
  const [cuisineStyle, setCuisineStyle] = useState('Any');
  const [cookTimeOption, setCookTimeOption] = useState<AutoPlanPreferences['cookTimeOption'] | 'any'>('any');

  // Step 3: Generating
  const [genProgress, setGenProgress] = useState('');
  const [genResult, setGenResult] = useState<{ totalFilled: number; fromLibrary: number; aiGenerated: number } | null>(null);

  const toggleSlot = (idx: number) => {
    setSelectedSlots((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const [paywallVisible, setPaywallVisible] = useState(false);
  const [paywallCheck, setPaywallCheck] = useState<LimitCheck | null>(null);

  const continueToWorkouts = async () => {
    if (previewBusy.current) return;
    const current = ++operation.current;
    try {
      const draft = await getOnboardingDraft();
      if (current !== operation.current) return;
      if (!draft || draft.id !== draftRef.current?.id) throw new Error('Please reopen onboarding to continue your preview.');
      await updateOnboardingDraft({ dietPreference, dietaryRestrictions }, draft.id);
      if (current === operation.current) router.replace('/auth/workout-plan');
    } catch (error) {
      if (current === operation.current) Alert.alert('Could not continue', error instanceof Error ? error.message : 'Please try again.');
    }
  };

  const toggleRestriction = (group: keyof DietaryRestrictions, tag: string) => setDietaryRestrictions(value => ({
    ...value, [group]: value[group].includes(tag) ? value[group].filter(item => item !== tag) : [...value[group], tag],
  }));

  const startPreview = async () => {
    if (previewBusy.current) return;
    if (!targetsReady) { setStep('targets'); return; }
    const slots: MealSlot[] = [...selectedSlots].sort((a, b) => a - b).map(index => index === 1 ? 'lunch' : index === 2 ? 'dinner' : SLOT_OPTIONS[index].slot);
    if (!slots.length) { Alert.alert('No meals selected', 'Please select at least one meal slot.'); return; }
    previewBusy.current = true;
    const current = ++operation.current;
    setStep('generating');
    setGenProgress('Matching recipes to your daily targets…');
    try {
      const draft = await getOnboardingDraft();
      if (current !== operation.current) return;
      if (!draft?.profile || draft.id !== draftRef.current?.id) throw new Error('Complete your daily targets before building this preview.');
      const profileSnapshot = JSON.stringify(draft.profile);
      const targets = calculateMacroTargets(draft.profile);
      await updateOnboardingDraft({ dietPreference, dietaryRestrictions, mealPlan: undefined }, draft.id);
      if (current !== operation.current) return;
      const today = new Date();
      const startDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const result = await generateOnboardingMealPlan({
        dailyCalories: targets.calories, dailyProteinG: targets.proteinG, dailyCarbsG: targets.carbsG, dailyFatG: targets.fatG,
        slots, startDate, samePlanEveryDay, pantryOnly, mealPrepOnly, servingCount,
        cuisineStyle: cuisineStyle === 'Any' ? null : cuisineStyle, cookTimeOption: cookTimeOption === 'any' ? null : cookTimeOption,
      }, message => { if (current === operation.current) setGenProgress(message); });
      if (current !== operation.current) return;
      if (!result.mealPlan || result.totalFilled === 0) {
        setGenResult(null); setStep('slots');
        Alert.alert('No meal preview created', result.errors[0] || 'Try different meal choices or continue to your workout plan.');
        return;
      }
      const latest = await getOnboardingDraft();
      if (current !== operation.current) return;
      if (latest?.id !== draft.id || JSON.stringify(latest.profile) !== profileSnapshot) throw new Error('Your daily targets changed. Please build the preview again.');
      await updateOnboardingDraft({ mealPlan: result.mealPlan }, draft.id);
      if (current !== operation.current) return;
      setGenResult(result); setStep('done');
    } catch (error) {
      if (current === operation.current) {
        setStep('slots');
        Alert.alert('Could not create preview', error instanceof Error ? error.message : 'Please try again.');
      }
    } finally { previewBusy.current = false; }
  };

  const startGeneration = async () => {
    // Onboarding previews never use account gates, paid generation, or schedules.
    if (isOnboarding) { await startPreview(); return; }
    if (generationBusy.current) return;
    if (!savedTargets || targetsStatus !== 'ready') {
      setStep('targets');
      return;
    }
    generationBusy.current = true;
    setCheckingPlan(true);
    const current = ++operation.current;
    const targets = savedTargets;
    const startDate = selectedStartDate;
    let generationStarted = false;
    try {
      assertMealPlanStartDate(startDate);
      const dates = getMealPlanDates(startDate);
      await assertAccount(owner);
      const limitResult = await checkLimit('meal_plan');
      await assertAccount(owner);
      if (current !== operation.current) return;
      if (!limitResult.allowed) { setPaywallCheck(limitResult); setPaywallVisible(true); return; }

      const slots: MealSlot[] = [...selectedSlots].sort((a, b) => a - b).map(index => SLOT_OPTIONS[index].slot);
      if (slots.length === 0) {
        Alert.alert('No meals selected', 'Please select at least one meal slot.');
        return;
      }
      const existing = await getMealsForRange(dates[0], dates[6], { includePhotos: false });
      await assertAccount(owner);
      if (current !== operation.current) return;
      if (existing.length) {
        const confirmed = await new Promise<boolean>(resolve => {
          const finish = (value: boolean) => {
            if (confirmReplacement.current !== finish) return;
            confirmReplacement.current = null;
            resolve(value);
          };
          confirmReplacement.current = finish;
          Alert.alert('Replace saved meals?',
            `${existing.length} saved meal ${existing.length === 1 ? 'entry already exists' : 'entries already exist'} from ${planDateLabel(dates[0])} to ${planDateLabel(dates[6])}. Replacing this range removes its planned and logged meals${startDate === mealPlanDateKey(new Date()) ? ', including today’s entries' : ''}. Meals outside these dates stay unchanged.`,
            [{ text: 'Cancel', style: 'cancel', onPress: () => finish(false) },
              { text: 'Replace meals', style: 'destructive', onPress: () => finish(true) }],
            { cancelable: true, onDismiss: () => finish(false) });
        });
        if (!confirmed || current !== operation.current) return;
      }
      // A warning may stay open across midnight. Revalidate the chosen day.
      assertMealPlanStartDate(startDate);
      await assertAccount(owner);
      if (current !== operation.current) return;
      const prefs: AutoPlanPreferences = {
        dailyCalories: targets.calories, dailyProteinG: targets.proteinG,
        dailyCarbsG: targets.carbsG, dailyFatG: targets.fatG,
        slots, startDate, samePlanEveryDay, pantryOnly, mealPrepOnly, servingCount,
        cuisineStyle: cuisineStyle === 'Any' ? null : cuisineStyle,
        cookTimeOption: cookTimeOption === 'any' ? null : cookTimeOption,
      };
      generationStarted = true;
      setStep('generating'); setGenProgress('Getting ready...');
      trackEvent('auto_meal_plan_generated', { screen: 'AutoMealPlanScreen',
        metadata: { slots: slots.length, startDate, servingCount, pantryOnly, mealPrepOnly, cuisineStyle, cookTimeOption } });
      const result = await generateAutoMealPlan(prefs,
        message => { if (current === operation.current) setGenProgress(message); },
        { replacementConfirmedIds: existing.map(entry => entry.id) });
      if (current !== operation.current) return;
      if (result.totalFilled === 0) {
        Alert.alert('No meal plan created', result.errors.join('\n\n') || 'Try different meal slots or preferences. Your existing meals have not been replaced.');
        setStep('slots'); return;
      }
      if (result.errors.length) Alert.alert('Plan Generated with Issues', result.errors.join('\n\n'));
      setGeneratedRange(dates); setGenResult(result); setStep('done');
      maybeShowRatingPrompt(router, { eventName: 'auto_meal_plan_generated',
        eventOptions: { screen: 'AutoMealPlanScreen', metadata: { slots: slots.length } } }).catch(() => {});
      try { await recordUsage('meal_plan'); }
      catch (error) { if (current === operation.current) Alert.alert('Could not record plan usage', error instanceof Error ? error.message : 'Please try again.'); }
    } catch (error) {
      if (current === operation.current) {
        Alert.alert('Could not start meal plan', error instanceof Error ? error.message : 'Check your connection and try again.');
        if (generationStarted) setStep('slots');
      }
    } finally {
      generationBusy.current = false;
      if (current === operation.current) setCheckingPlan(false);
    }
  };

  const visibleDates = getMealPlanDates(visibleWeekStart);
  const selectedDates = getMealPlanDates(selectedStartDate);
  const selectedDateIsPast = selectedStartDate < calendarToday;

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={[styles.header, isOnboarding && { borderBottomColor: questionTones[0].border }]}>
        <TouchableOpacity style={[styles.headerBackBtn, isOnboarding && { backgroundColor: questionTones[0].surface, borderColor: questionTones[0].border }]} disabled={checkingPlan} onPress={goBack} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Text style={[styles.back, questionLabel(0)]}>←</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, questionLabel(0)]}>{isOnboarding ? 'Your meal preview' : 'Auto Meal Plan'}</Text>
        {isOnboarding || checkingPlan ? <View style={{ width: 46 }} /> : <HomeButton />}
      </View>

      {/* Step 1: Preferences and saved targets */}
      {step === 'targets' && (
        <View style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + (isOnboarding ? 160 : 100) }]}
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.targetsIntro, isOnboarding && styles.onboardingQuestionCard, questionCard(0)]}>
              <Text style={[styles.targetsIntroText, questionLabel(0)]}>
                {targetsReady ? isOnboarding ? 'Preview the next 7 days around your daily targets:' : 'Meal plan based on your daily targets:'
                  : targetsStatus === 'loading' ? 'Loading your saved daily targets…'
                  : targetsStatus === 'missing' ? 'Complete your Fitness Profile so we can plan meals around your daily targets.'
                  : 'Could not load your saved targets. Please try again.'}
              </Text>
              {targetsReady && savedTargets && <View style={styles.targetsSummary}>
                <Text style={[styles.targetCalories, { color: light ? '#19191D' : '#F8F1E8' }, questionLabel(0)]}
                  accessibilityLabel={`${savedTargets.calories.toLocaleString()} calories daily target`}>
                  {savedTargets.calories.toLocaleString()} kcal
                </Text>
                <View style={styles.targetMacros}>
                  {[
                    { label: 'P', name: 'Protein', value: savedTargets.proteinG, color: light ? '#A93250' : '#FF9AAF', background: light ? '#FCECF0' : '#45232D' },
                    { label: 'C', name: 'Carbs', value: savedTargets.carbsG, color: light ? '#866014' : '#F1C676', background: light ? '#FBF2DE' : '#3D311C' },
                    { label: 'F', name: 'Fat', value: savedTargets.fatG, color: light ? '#235CA3' : '#9DC6FF', background: light ? '#EAF2FC' : '#20334B' },
                  ].map(macro => <Text key={macro.label}
                    accessibilityLabel={`${macro.name}: ${macro.value.toLocaleString()} grams daily target`}
                    style={[styles.targetMacroBadge, { color: macro.color, backgroundColor: macro.background }]}>
                    {macro.value.toLocaleString()}g {macro.label}
                  </Text>)}
                </View>
              </View>}
              {(targetsStatus === 'missing' || targetsStatus === 'error') && <TouchableOpacity accessibilityRole="button" style={styles.profileAction}
                onPress={() => targetsStatus === 'error' ? setTargetsRetry(value => value + 1) : isOnboarding ? router.replace('/auth/fitness-profile') : router.push('/screens/FitnessProfileScreen')}>
                <Text style={[styles.profileActionText, questionLabel(0)]}>{targetsStatus === 'error' ? 'Retry' : 'Set Up Fitness Profile'}</Text>
              </TouchableOpacity>}
            </View>

            {!isOnboarding && <View style={styles.preferenceCard}>
              <Text style={styles.stepTitle}>When should your meal plan start?</Text>
              <View style={styles.calendarNavigation}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Earlier dates"
                  accessibilityState={{ disabled: checkingPlan || visibleWeekStart <= calendarToday }} disabled={checkingPlan || visibleWeekStart <= calendarToday}
                  onPress={() => setVisibleWeekStart(current => {
                    const previous = movePlanDate(current, -7);
                    return previous < calendarToday ? calendarToday : previous;
                  })} style={[styles.calendarNavigationButton, visibleWeekStart <= calendarToday && styles.disabled]}>
                  <Text style={[styles.calendarNavigationText, { color: light ? '#1664D9' : '#E8A87C' }]}>‹ Earlier</Text>
                </TouchableOpacity>
                <Text style={[styles.calendarWeekLabel, { color: light ? '#46566B' : '#D8C8B8' }]}>{planDateLabel(visibleDates[0])} – {planDateLabel(visibleDates[6])}</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next seven dates" disabled={checkingPlan}
                  onPress={() => setVisibleWeekStart(current => movePlanDate(current, 7))} style={styles.calendarNavigationButton}>
                  <Text style={[styles.calendarNavigationText, { color: light ? '#1664D9' : '#E8A87C' }]}>Later ›</Text>
                </TouchableOpacity>
              </View>
              <View accessibilityRole="radiogroup" accessibilityLabel="Meal plan start date" style={styles.calendarDates}>
                {visibleDates.map(key => {
                  const date = parseMealPlanDate(key)!;
                  const selected = key === selectedStartDate;
                  const past = key < calendarToday;
                  const disabled = checkingPlan || past;
                  return <TouchableOpacity key={key} accessibilityRole="radio" accessibilityState={{ selected, checked: selected, disabled }} disabled={disabled}
                    accessibilityLabel={`${planDateLabel(key, true)}${key === calendarToday ? ', today' : key === movePlanDate(calendarToday, 1) ? ', tomorrow' : ''}`}
                    onPress={() => setSelectedStartDate(key)}
                    style={[styles.calendarDate, { backgroundColor: selected ? themeColor(ORANGE) : light ? '#FFFFFF' : '#231D18', borderColor: selected ? themeColor(ORANGE) : light ? '#D7E0EC' : '#584335', opacity: past ? 0.35 : 1 }]}>
                    <Text style={[styles.calendarWeekday, { color: selected ? '#FFFFFF' : light ? '#172334' : '#F8F1E8' }]}>{date.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
                    <Text style={[styles.calendarDay, { color: selected ? '#FFFFFF' : light ? '#46566B' : '#D8C8B8' }]}>{date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
                  </TouchableOpacity>;
                })}
              </View>
              <Text accessibilityLiveRegion="polite" style={[styles.calendarRange, { color: light ? '#172334' : '#F8F1E8' }]}>{planDateLabel(selectedDates[0], true)} – {planDateLabel(selectedDates[6], true)}</Text>
              <Text style={[styles.calendarHint, { color: selectedDateIsPast ? light ? '#A51D24' : '#FFB4AB' : light ? '#46566B' : '#D8C8B8' }]}>
                {selectedDateIsPast ? 'That start date has passed. Choose today or a future date.'
                  : selectedStartDate === calendarToday ? 'Today selected. Replacing existing planned or logged meals requires your confirmation.'
                  : 'Your plan runs for seven days from the selected date.'}
              </Text>
            </View>}

            {isOnboarding && <View style={[styles.preferenceCard, questionCard(1)]}>
              <Text style={[styles.preferenceTitle, questionLabel(1)]}>Food preferences</Text>
              <View style={styles.preferenceChipRow}>
                {([{ key: 'nonveg', label: 'Any protein' }, { key: 'veg', label: 'Vegetarian' }] as const).map(option => <TouchableOpacity key={option.key}
                  accessibilityRole="button" accessibilityState={{ selected: dietPreference === option.key }}
                  style={[styles.preferenceChip, dietPreference === option.key && styles.preferenceChipActive, questionChoice(1, dietPreference === option.key)]} onPress={() => setDietPreference(option.key)}>
                  <Text style={[styles.preferenceChipText, dietPreference === option.key && styles.preferenceChipTextActive, questionChoiceLabel(1, dietPreference === option.key)]}>{option.label}</Text>
                </TouchableOpacity>)}
              </View>
              <Text style={[styles.preferenceTitle, { marginTop: 20 }, questionLabel(2)]}>Dietary preferences</Text>
              <View style={styles.preferenceChipRow}>
                {ONBOARDING_DIETARY_TAGS.map(tag => <TouchableOpacity key={tag} accessibilityRole="button" accessibilityState={{ selected: dietaryRestrictions.dietaryTags.includes(tag) }}
                  style={[styles.preferenceChip, dietaryRestrictions.dietaryTags.includes(tag) && styles.preferenceChipActive, questionChoice(2, dietaryRestrictions.dietaryTags.includes(tag))]} onPress={() => toggleRestriction('dietaryTags', tag)}>
                  <Text style={[styles.preferenceChipText, dietaryRestrictions.dietaryTags.includes(tag) && styles.preferenceChipTextActive, questionChoiceLabel(2, dietaryRestrictions.dietaryTags.includes(tag))]}>{tag}</Text>
                </TouchableOpacity>)}
              </View>
              <Text style={[styles.preferenceTitle, { marginTop: 20 }, questionLabel(3)]}>Ingredients to avoid</Text>
              <View style={styles.preferenceChipRow}>
                {ONBOARDING_ALLERGEN_TAGS.map(tag => <TouchableOpacity key={tag} accessibilityRole="button" accessibilityState={{ selected: dietaryRestrictions.allergenTags.includes(tag) }}
                  style={[styles.preferenceChip, dietaryRestrictions.allergenTags.includes(tag) && styles.preferenceChipActive, questionChoice(3, dietaryRestrictions.allergenTags.includes(tag))]} onPress={() => toggleRestriction('allergenTags', tag)}>
                  <Text style={[styles.preferenceChipText, dietaryRestrictions.allergenTags.includes(tag) && styles.preferenceChipTextActive, questionChoiceLabel(3, dietaryRestrictions.allergenTags.includes(tag))]}>{tag}</Text>
                </TouchableOpacity>)}
              </View>
            </View>}

            {/* Servings */}
            <View style={[styles.servingsCard, questionCard(2)]}>
              <Text style={[styles.targetLabel, questionLabel(2)]}>How many people?</Text>
              <View style={styles.servingsRow}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <TouchableOpacity
                    key={n}
                    style={[styles.servingsPill, servingCount === n && styles.servingsPillActive, questionChoice(2, servingCount === n)]}
                    onPress={() => setServingCount(n)}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.servingsPillText, servingCount === n && styles.servingsPillTextActive, questionChoiceLabel(2, servingCount === n)]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={[styles.preferenceCard, questionCard(3)]}>
              <Text style={[styles.preferenceTitle, questionLabel(3)]}>Cuisine Style</Text>
              <View style={styles.preferenceChipRow}>
                {CUISINE_OPTIONS.map((c) => {
                  const selected = cuisineStyle === c;
                  return (
                    <TouchableOpacity
                      key={c}
                      style={[styles.preferenceChip, selected && styles.preferenceChipActive, questionChoice(3, selected)]}
                      onPress={() => setCuisineStyle(c)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.preferenceChipText, selected && styles.preferenceChipTextActive, questionChoiceLabel(3, selected)]}>{c}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={[styles.preferenceCard, questionCard(0)]}>
              <Text style={[styles.preferenceTitle, questionLabel(0)]}>Cook Time</Text>
              <View style={styles.preferenceChipRow}>
                {COOK_TIME_OPTIONS.map((opt) => {
                  const selected = cookTimeOption === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.preferenceChip, selected && styles.preferenceChipActive, questionChoice(0, selected)]}
                      onPress={() => setCookTimeOption(opt.key)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.preferenceChipText, selected && styles.preferenceChipTextActive, questionChoiceLabel(0, selected)]}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

          </ScrollView>

          <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }, isOnboarding && { backgroundColor: light ? '#F8FBFF' : '#0F0F0F', borderTopColor: questionTones[0].border }]}>
            <TouchableOpacity style={[styles.nextBtn, isOnboarding && { backgroundColor: questionTones[0].active }, (!targetsReady || (!isOnboarding && selectedDateIsPast)) && styles.disabled]} disabled={!targetsReady || (!isOnboarding && selectedDateIsPast)}
              accessibilityRole="button" accessibilityState={{ disabled: !targetsReady || (!isOnboarding && selectedDateIsPast) }}
              onPress={() => { if (targetsReady && (isOnboarding || !selectedDateIsPast)) setStep('slots'); }} activeOpacity={0.8}>
              <Text style={[styles.nextBtnText, isOnboarding && { color: '#FFFFFF' }]}>Next: Choose Meals</Text>
            </TouchableOpacity>
            {isOnboarding && <TouchableOpacity accessibilityRole="button" style={styles.onboardingSecondaryBtn} onPress={continueToWorkouts} activeOpacity={0.75}>
              <Text style={[styles.onboardingSecondaryText, questionLabel(1)]}>Plan meals later</Text>
            </TouchableOpacity>}
          </View>
        </View>
      )}

      {/* Step 2: Slot selection */}
      {step === 'slots' && (
        <>
          <ScrollView
            contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + (isOnboarding ? 160 : 100) }]}
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.stepTitle, questionLabel(0)]}>What meals do you want?</Text>
            <Text style={[styles.stepHint, isOnboarding && { color: light ? '#46566B' : '#D8C8B8' }]}>Select your daily meal slots and planning preferences</Text>
            {!isOnboarding && <Text style={[styles.calendarRange, { color: selectedDateIsPast ? light ? '#A51D24' : '#FFB4AB' : light ? '#172334' : '#F8F1E8', marginTop: 0, marginBottom: 16 }]}>
              {selectedDateIsPast ? 'Your start date has passed. Tap Back to choose a new date.' : `${planDateLabel(selectedDates[0], true)} – ${planDateLabel(selectedDates[6], true)}`}
            </Text>}

            {SLOT_OPTIONS.map((opt, idx) => {
              const selected = selectedSlots.has(idx);
              const tone = idx === 0 ? 3 : idx === 1 ? 1 : idx === 2 ? 2 : 0;
              return (
                <TouchableOpacity
                  key={idx}
                  style={[styles.slotCard, selected && styles.slotCardSelected, questionCard(tone), isOnboarding && selected && { backgroundColor: questionTones[tone].active, borderColor: questionTones[tone].active }]}
                  onPress={() => toggleSlot(idx)}
                  activeOpacity={0.75}
                >
                  {isOnboarding ? <Ionicons name={ONBOARDING_SLOT_ICONS[idx]} size={26} color={selected ? '#FFFFFF' : questionTones[tone].ink} /> : <Text style={styles.slotEmoji}>{opt.emoji}</Text>}
                  <View style={styles.slotTextBlock}>
                    <Text style={[styles.slotLabel, selected && styles.slotLabelSelected, questionChoiceLabel(tone, selected)]}>{opt.label}</Text>
                    <Text style={[styles.slotDesc, questionChoiceLabel(tone, selected)]}>{opt.description}</Text>
                  </View>
                  <View style={[styles.slotCheck, selected && styles.slotCheckSelected, isOnboarding && { borderColor: selected ? '#FFFFFF' : questionTones[tone].border, backgroundColor: selected ? '#FFFFFF' : questionTones[tone].choice }]}>
                    {selected && <Text style={[styles.slotCheckMark, isOnboarding && { color: questionTones[tone].active }]}>✓</Text>}
                  </View>
                </TouchableOpacity>
              );
            })}

            {/* Options */}
            <View style={styles.optionSection}>
              <TouchableOpacity
                style={[styles.optionRow, samePlanEveryDay && styles.optionRowActive, questionCard(1), isOnboarding && samePlanEveryDay && { borderColor: questionTones[1].active }]}
                onPress={() => setSamePlanEveryDay(!samePlanEveryDay)}
                activeOpacity={0.75}
              >
                <View style={styles.optionTextBlock}>
                  <Text style={[styles.optionLabel, questionLabel(1)]}>Same plan every day</Text>
                  <Text style={[styles.optionDesc, isOnboarding && { color: light ? '#46566B' : '#D8C8B8' }]}>Repeat the same meals on each day of your seven-day plan</Text>
                </View>
                <View style={[styles.optionToggle, samePlanEveryDay && styles.optionToggleOn, isOnboarding && { backgroundColor: samePlanEveryDay ? questionTones[1].active : questionTones[1].border }]}>
                  <View style={[styles.optionToggleDot, samePlanEveryDay && styles.optionToggleDotOn, isOnboarding && { backgroundColor: '#FFFFFF' }]} />
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="switch"
                accessibilityLabel="Meal prep recipes only"
                accessibilityState={{ checked: mealPrepOnly }}
                style={[styles.optionRow, mealPrepOnly && styles.optionRowActive, questionCard(2), isOnboarding && mealPrepOnly && { borderColor: questionTones[2].active }]}
                onPress={() => setMealPrepOnly(value => !value)}
                activeOpacity={0.75}
              >
                <View style={styles.optionTextBlock}>
                  <Text style={[styles.optionLabel, questionLabel(2)]}>Meal prep recipes only</Text>
                  <Text style={[styles.optionDesc, isOnboarding && { color: light ? '#46566B' : '#D8C8B8' }]}>Only use batch-cook recipes designed for meal prep</Text>
                </View>
                <View style={[styles.optionToggle, mealPrepOnly && styles.optionToggleOn, isOnboarding && { backgroundColor: mealPrepOnly ? questionTones[2].active : questionTones[2].border }]}>
                  <View style={[styles.optionToggleDot, mealPrepOnly && styles.optionToggleDotOn, isOnboarding && { backgroundColor: '#FFFFFF' }]} />
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="switch"
                accessibilityState={{ checked: pantryOnly, disabled: isOnboarding && !hasDraftPantry }}
                disabled={isOnboarding && !hasDraftPantry}
                style={[styles.optionRow, pantryOnly && styles.optionRowActive, questionCard(3), isOnboarding && pantryOnly && { borderColor: questionTones[3].active }, isOnboarding && !hasDraftPantry && { opacity: 0.72 }]}
                onPress={() => setPantryOnly(!pantryOnly)}
                activeOpacity={0.75}
              >
                <View style={styles.optionTextBlock}>
                  <Text style={[styles.optionLabel, questionLabel(3)]}>Pantry recipes only</Text>
                  <Text style={[styles.optionDesc, isOnboarding && { color: light ? '#46566B' : '#D8C8B8' }]}>{isOnboarding && !hasDraftPantry ? 'Available after you add pantry ingredients.' : 'Only use recipes matching your pantry items'}</Text>
                </View>
                <View style={[styles.optionToggle, pantryOnly && styles.optionToggleOn, isOnboarding && { backgroundColor: pantryOnly ? questionTones[3].active : questionTones[3].border }]}>
                  <View style={[styles.optionToggleDot, pantryOnly && styles.optionToggleDotOn, isOnboarding && { backgroundColor: '#FFFFFF' }]} />
                </View>
              </TouchableOpacity>
            </View>

          </ScrollView>

          <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }, isOnboarding && { backgroundColor: light ? '#F8FBFF' : '#0F0F0F', borderTopColor: questionTones[0].border }]}>
            <View style={styles.footerRow}>
              <TouchableOpacity style={[styles.backBtn, questionCard(0)]} disabled={checkingPlan} onPress={() => setStep('targets')} activeOpacity={0.75}>
                <Text style={[styles.backBtnText, questionLabel(0)]}>← Back</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.generateBtn, (!targetsReady || checkingPlan || (!isOnboarding && selectedDateIsPast)) && styles.disabled]} disabled={!targetsReady || checkingPlan || (!isOnboarding && selectedDateIsPast)}
                accessibilityRole="button" accessibilityState={{ disabled: !targetsReady || checkingPlan || (!isOnboarding && selectedDateIsPast), busy: checkingPlan }} onPress={startGeneration} activeOpacity={0.8}>
                <LinearGradient colors={isOnboarding ? ['#235DC8', '#08796B'] : themeColor(['#A94724', '#742B17'])} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.generateBtnGradient}>
                  <Text style={[styles.generateBtnText, isOnboarding && { color: '#FFFFFF' }]}>{isOnboarding ? 'Build preview' : checkingPlan ? 'Checking saved meals…' : 'Generate Plan'}</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
            {isOnboarding && <TouchableOpacity accessibilityRole="button" style={styles.onboardingSecondaryBtn} onPress={continueToWorkouts} activeOpacity={0.75}>
              <Text style={[styles.onboardingSecondaryText, questionLabel(1)]}>Plan meals later</Text>
            </TouchableOpacity>}
          </View>
        </>
      )}

      {/* Step 3: Generating */}
      {step === 'generating' && (
        <View style={styles.genWrap}>
          <ProcessingRing label={genProgress || 'Building your week...'} sublabel={isOnboarding ? 'Matching recipes for your seven-day preview' : 'Creating your personalised meal plan'} expectedMs={15000} size={108} />
          <Text style={styles.genEmoji}>📅</Text>
          <Text style={styles.genTitle}>Building Your Week</Text>
        </View>
      )}

      {/* Step 4: Done */}
      {step === 'done' && genResult && (
        <View style={styles.genWrap}>
          <Text style={styles.doneEmoji}>✅</Text>
          <Text style={styles.doneTitle}>{isOnboarding ? 'Your preview is ready' : 'Meal Plan Ready!'}</Text>
          {!isOnboarding && generatedRange.length === 7 && <Text style={styles.doneStatSub}>{planDateLabel(generatedRange[0])} – {planDateLabel(generatedRange[6])}</Text>}
          <View style={styles.doneStats}>
            <Text style={styles.doneStat}>{genResult.totalFilled} {isOnboarding ? 'meals in your preview' : 'meals planned'}</Text>
            <Text style={styles.doneStatSub}>
              {isOnboarding ? 'A preview only — nothing has been scheduled.' : `${genResult.fromLibrary} from your recipes · ${genResult.aiGenerated} new`}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.viewPlanBtn}
            onPress={() => {
              if (isOnboarding) router.replace('/auth/meal-preview');
              else router.replace({ pathname: '/screens/MealPlanScreen', params: { date: generatedRange[0] ?? selectedStartDate } });
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.viewPlanBtnText}>{isOnboarding ? 'View my plan' : 'View Meal Plan'}</Text>
          </TouchableOpacity>
          {isOnboarding && <TouchableOpacity accessibilityRole="button" style={styles.onboardingSecondaryBtn} onPress={continueToWorkouts} activeOpacity={0.75}>
            <Text style={styles.onboardingSecondaryText}>Build my workout plan</Text>
          </TouchableOpacity>}
        </View>
      )}
      {!isOnboarding && <PaywallModal visible={paywallVisible} onClose={() => setPaywallVisible(false)} limitCheck={paywallCheck} onUpgrade={() => { setPaywallVisible(false); /* TODO: IAP */ }} />}
    </PremiumScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  headerBackBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13,11,9,0.54)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  back: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 30, color: '#FFFFFF', fontWeight: '700' },
  headerTitle: { flex: 1, flexShrink: 1, minWidth: 0, marginHorizontal: 12, fontSize: 22, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily, textAlign: 'center' },

  scroll: { paddingHorizontal: 20, paddingTop: 24 },
  stepTitle: { fontFamily: Typography.fontFamily, fontSize: 22, fontWeight: '700', color: '#FFFFFF', marginBottom: 6 },
  stepHint: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.50)', marginBottom: 24 },
  calendarNavigation: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginBottom: 8 },
  calendarNavigationButton: { minWidth: 44, minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
  calendarNavigationText: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700' },
  calendarWeekLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: Typography.caption, textAlign: 'center' },
  calendarDates: { flexDirection: 'row', gap: 4 },
  calendarDate: { flex: 1, minWidth: 0, minHeight: 68, borderRadius: 10, borderWidth: 1, paddingHorizontal: 2, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', gap: 6 },
  calendarWeekday: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700', textAlign: 'center' },
  calendarDay: { fontFamily: Typography.fontFamily, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  calendarRange: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 24, fontWeight: '700', marginTop: 14 },
  calendarHint: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 20, marginTop: 6 },

  // Step 1: Saved targets in the introduction, without separate target cards.
  targetsIntro: { marginBottom: 16 },
  onboardingQuestionCard: { borderWidth: 1, borderRadius: 18, padding: 18 },
  targetsIntroText: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '600', lineHeight: 26, color: '#FFFFFF' },
  targetsSummary: { marginTop: 10, gap: 8 },
  targetCalories: { fontFamily: Typography.fontFamily, fontSize: 32, fontWeight: '700', lineHeight: 40 },
  targetMacros: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  targetMacroBadge: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', lineHeight: 22, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7, overflow: 'hidden' },
  targetLabel: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.55)',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  profileAction: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  profileActionText: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700', color: '#FFFFFF', textDecorationLine: 'underline' },
  disabled: { opacity: 0.45 },

  // Servings selector
  servingsCard: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
    marginBottom: 14,
  },
  servingsRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  servingsPill: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  servingsPillActive: { borderColor: ORANGE, backgroundColor: 'rgba(143,58,31,0.15)' },
  servingsPillText: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: 'rgba(255,255,255,0.40)' },
  servingsPillTextActive: { color: ORANGE },

  // Options (same plan, pantry only)
  optionSection: { marginTop: 16, gap: 8 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 14,
  },
  optionRowActive: { borderColor: ORANGE, backgroundColor: 'rgba(143,58,31,0.08)' },
  optionTextBlock: { flex: 1 },
  optionLabel: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  optionDesc: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.40)', marginTop: 2 },
  optionToggle: {
    width: 44,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  optionToggleOn: { backgroundColor: ORANGE },
  optionToggleDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.50)',
  },
  optionToggleDotOn: {
    backgroundColor: '#FFFFFF',
    alignSelf: 'flex-end',
  },

  // Step 2: Slots
  slotCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 10,
    gap: 14,
  },
  slotCardSelected: { borderColor: ORANGE, backgroundColor: 'rgba(143,58,31,0.10)' },
  slotEmoji: { fontSize: 28 },
  slotTextBlock: { flex: 1 },
  slotLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '600', color: 'rgba(255,255,255,0.70)' },
  slotLabelSelected: { color: '#FFFFFF' },
  slotDesc: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.35)', marginTop: 2 },
  slotCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotCheckSelected: { backgroundColor: ORANGE, borderColor: ORANGE },
  slotCheckMark: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, fontWeight: '700' },

  preferenceCard: {
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
    marginTop: 8,
    marginBottom: 10,
  },
  preferenceTitle: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.55)',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  preferenceChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  preferenceChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  preferenceChipActive: {
    backgroundColor: 'rgba(143,58,31,0.18)',
    borderColor: ORANGE,
  },
  preferenceChipText: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.54)',
  },
  preferenceChipTextActive: {
    color: '#FFFFFF',
  },

  // Footer
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: 'rgba(13,11,9,0.92)',
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  footerRow: { flexDirection: 'row', gap: 10 },
  nextBtn: {
    backgroundColor: ORANGE,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    ...Platform.select({
      ios: { shadowColor: ORANGE, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  nextBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
  onboardingSecondaryBtn: { minHeight: 44, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  onboardingSecondaryText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, fontWeight: '600', textAlign: 'center', textDecorationLine: 'underline' },
  backBtn: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  backBtnText: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.60)', fontSize: 15, fontWeight: '600' },
  generateBtn: {
    flex: 2,
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: ORANGE, shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  generateBtnGradient: { paddingVertical: 16, alignItems: 'center', borderRadius: 16 },
  generateBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },

  // Generating & Done
  genWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 40 },
  genEmoji: { fontSize: 64, marginBottom: 8 },
  genTitle: { fontSize: 22, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily },
  genProgress: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.55)', textAlign: 'center' },

  doneEmoji: { fontSize: 64, marginBottom: 8 },
  doneTitle: { fontSize: Typography.pageTitle, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily },
  doneStats: { alignItems: 'center', gap: 4, marginTop: 8 },
  doneStat: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: ORANGE },
  doneStatSub: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.50)' },
  viewPlanBtn: {
    marginTop: 24,
    backgroundColor: ORANGE,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 40,
    ...Platform.select({
      ios: { shadowColor: ORANGE, shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  viewPlanBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
