import { Typography } from '@/src/theme/typography';
import React, { useRef, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/BrandName';
import { FitnessJourneyHero } from '@/components/onboarding/FitnessJourneyHero';
import { OnboardingScreenshotGallery, type OnboardingScreenshot } from '@/components/onboarding/OnboardingScreenshotGallery';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { HOME_FEATURES } from '@/src/data/homeFeatures';
import { getDietaryFeatureImage } from '@/src/data/dietaryArtwork';
import { useDietaryArtwork } from '@/hooks/useDietaryArtwork';

const INTRO_FEATURE = {
  title: 'One app for your fitness journey.',
  body: 'High-protein recipes, meal planning, calorie tracking, Body Scan 360, guided workout plans and packages, Eat Out Smart, and more.',
  label: 'ONE APP',
};

type TourFeature = {
  title: string;
  body: string;
  label: string;
  image: ImageSourcePropType;
  screenImage?: ImageSourcePropType;
  screenshots?: readonly OnboardingScreenshot[];
  fillAvailableHeight?: boolean;
  highlights?: readonly { title: string; body: string }[];
};

const SCREENSHOT_FEATURES: readonly TourFeature[] = [
  {
    title: 'One dashboard covers all stats',
    body: 'Cal Tracker, workouts, calories burned, steps, and sleep in one dashboard. Badges count all-time days with meals logged as eaten or completed workouts—each date once.',
    label: 'DASHBOARD', image: require('@/assets/images/onboarding/dashboard-stats-v1.jpg'),
    screenshots: [{ source: require('@/assets/images/onboarding/dashboard-stats-v1.jpg'), cropTop: 0.11,
      description: 'SpiceStrong daily dashboard with nutrition totals, planned workouts, calories burned, steps, sleep, and separate total-day badges for meals and workouts.' }],
  },
  {
    title: 'Easy high-protein recipes for every preference.',
    body: 'Choose vegetarian or non-vegetarian high-protein recipes, then cook with easy step-by-step guidance.',
    label: 'RECIPES', image: require('@/assets/images/onboarding/protein-categories-vegetarian-v1.jpg'),
    screenshots: [
      { source: require('@/assets/images/onboarding/protein-categories-vegetarian-v1.jpg'), label: 'Vegetarian',
        description: 'Vegetarian protein categories including paneer, tofu, soy, beans and lentils, dairy, and protein powder.' },
      { source: require('@/assets/images/onboarding/protein-categories-non-vegetarian-v1.jpg'), label: 'Non-vegetarian',
        description: 'Non-vegetarian protein categories including chicken, fish, lamb, goat, pork, and beef.' },
    ],
  },
  {
    title: 'Create recipes tailored to your macro targets.',
    body: 'Set calorie, protein, carb, and fat targets. Choose your protein, cooking time, spice level, and cuisine to create a recipe tailored to you.',
    label: 'SPICEBUILDER', image: require('@/assets/images/onboarding/spicebuilder-macro-targets-v1.jpg'),
    screenshots: [{ source: require('@/assets/images/onboarding/spicebuilder-macro-targets-v1.jpg'),
      description: 'SpiceBuilder recipe creator with calorie and macro targets, meal type, protein, cooking time, spice level, and cuisine choices.' }],
  },
  {
    title: 'Turn online inspiration into your next recipe.',
    body: 'Import high-protein recipe ideas from public social posts or recipe websites, then review and save them in SpiceStrong.',
    label: 'SOCIAL IMPORTS', image: require('@/assets/images/onboarding/social-media-imports-v1.jpg'),
    screenshots: [{ source: require('@/assets/images/onboarding/social-media-imports-v1.jpg'),
      description: 'Social Media Imports recipe screen with Instagram, TikTok, YouTube, Facebook, and a recipe website link field.' }],
  },
  {
    title: 'Calorie tracking made simple.',
    body: 'Scan food, add a recipe, use a voice note, or Quick Add. Log water and supplements just as easily. Enable activity allowance to adjust your calorie budget based on active calories burned.',
    label: 'CAL TRACKER', image: require('@/assets/images/onboarding/cal-tracker-v1.jpg'),
    screenshots: [{ source: require('@/assets/images/onboarding/cal-tracker-v1.jpg'),
      description: 'Cal Tracker with Scan Food, Add Recipe, Voice Note, and Quick Add, plus daily calories, macros, water, and supplement logging.' }],
  },
  {
    title: 'Strength training, your way.',
    body: 'Build a strength plan from scratch, auto-create one for your schedule and equipment, or choose a SpiceStrong package created by fitness experts.',
    label: 'WORKOUT PLANNER', image: require('@/assets/images/onboarding/workout-planner-v1.jpg'),
    screenshots: [
      { source: require('@/assets/images/onboarding/workout-planner-v1.jpg'), label: 'Build your plan',
        description: 'Workout Planner with options to auto-create a plan, create a custom workout, explore packages, and schedule workouts.' },
      { source: require('@/assets/images/onboarding/workout-packages-v1.jpg'), label: 'SpiceStrong packages',
        description: 'SpiceStrong workout package library with beginner and intermediate programs, training days, and gym options.' },
    ],
  },
  {
    title: 'See your progress in one place.',
    body: 'Easily track your nutrition, training, and body measurements. Review clear summaries and trends over time.',
    label: 'PROGRESS', image: require('@/assets/images/onboarding/progress-nutrition-v1.jpg'),
    fillAvailableHeight: true,
    highlights: [
      { title: 'Nutrition', body: 'Follow calories, macros, and consistency.' },
      { title: 'Training', body: 'Review sessions and exercise progress.' },
      { title: 'Body', body: 'Follow weight, body fat, and measurements.' },
    ],
    screenshots: [
      { source: require('@/assets/images/onboarding/progress-nutrition-v1.jpg'), label: 'Nutrition',
        description: 'Nutrition progress report with logging consistency, protein goal adherence, daily macro averages, and an optional AI assessment.' },
      { source: require('@/assets/images/onboarding/progress-training-v1.jpg'), label: 'Training',
        description: 'Training progress report with completed sessions, calories burned, workout time, load volume, completion, and exercise graphs.' },
      { source: require('@/assets/images/onboarding/progress-body-v1.jpg'), label: 'Body',
        description: 'Body progress report with weight and body fat trends, weight goal progress, and body measurements.' },
    ],
  },
];

export default function FeatureWelcome() {
  const auth = useAuth(); const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const artworkDiet = useDietaryArtwork();
  const FEATURES: readonly TourFeature[] = [
    { ...INTRO_FEATURE, image: getDietaryFeatureImage('recipes', HOME_FEATURES[0].image, artworkDiet), screenImage: undefined },
    ...SCREENSHOT_FEATURES,
  ];
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const isPreview = preview === 'true';
  const [stepIndex, setStep] = useState(0); const [busy, setBusy] = useState(false); const scroll = useRef<ScrollView>(null);
  // Keep an open tour in bounds when a development reload shortens the sequence.
  const step = Math.max(0, Math.min(stepIndex, FEATURES.length - 1));
  const [contentHeight, setContentHeight] = useState(0);
  const { height, width } = useWindowDimensions();
  const heroHeight = Math.max(128, Math.min(190, height * 0.21));
  const screenshotHeight = Math.max(360, Math.min(620, (contentHeight || height - insets.top - insets.bottom - 160) * 0.9));
  const fullCardHeight = Math.max(0, (contentHeight || height - insets.top - insets.bottom - 160) - 36);
  // Split the usable card after reserving the header, footer, padding, and border.
  // Short screens and enlarged text can scroll without hiding the Next button.
  const introCardHeight = Math.max(440, (contentHeight || height - insets.top - insets.bottom - 160) - 18);
  const journeyHeroHeight = introCardHeight * 0.6;
  const introCopyHeight = introCardHeight * 0.4;
  const compactIntro = width < 375 || introCopyHeight < 210;
  const light = theme === 'performance'; const ink = light ? '#172334' : '#F8F1E8'; const accent = light ? '#1664D9' : '#A94724';
  if (!auth.ready) return null;
  if (auth.introSeen && !isPreview) return <Redirect href="/auth" />;
  const feature = FEATURES[step];
  const finish = async () => {
    if (busy) return;
    if (isPreview) {
      if (router.canGoBack()) router.back();
      else router.replace('/auth');
      return;
    }
    setBusy(true);
    try { await auth.finishIntro(); router.replace('/auth'); }
    catch { Alert.alert('Could not continue', 'Please try again.'); }
    finally { setBusy(false); }
  };
  const skip = () => {
    if (busy || (!__DEV__ && !isPreview)) return;
    if (__DEV__ && !isPreview) {
      auth.skipDevelopmentOnboarding();
      router.replace('/auth');
      return;
    }
    void finish();
  };
  return <View style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0D0B09', paddingTop: insets.top }}>
    <View style={styles.header}><BrandLockup />{(isPreview || __DEV__) && <TouchableOpacity accessibilityRole="button" accessibilityLabel={isPreview ? 'Close tour' : 'Skip development onboarding'} disabled={busy} onPress={skip} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontWeight: '700' }}>{isPreview ? 'Close' : 'Skip'}</Text></TouchableOpacity>}</View>
    <ScrollView ref={scroll} style={styles.content}
      onLayout={event => {
        const next = event.nativeEvent.layout.height;
        if (next > 0 && Math.abs(next - contentHeight) > 0.5) setContentHeight(next);
      }} contentContainerStyle={[styles.contentInner, step === 0 && styles.introContentInner]} showsVerticalScrollIndicator>
      <View style={[styles.featureCard, { backgroundColor: light ? '#FFFFFF' : '#1C1713', borderColor: light ? '#DCE4EF' : '#58402C' },
        feature.fillAvailableHeight && styles.fullHeightCard, feature.fillAvailableHeight && { minHeight: fullCardHeight }]}>
      {step === 0 ? <>
        <View style={[styles.introCopy, { minHeight: introCopyHeight }, compactIntro && styles.introCopyCompact]}>
          <Text accessibilityRole="header" style={[styles.introHeadline, compactIntro && styles.introHeadlineCompact, { color: ink }]}>{feature.title}</Text>
          <Text style={[styles.introBody, compactIntro && styles.introBodyCompact, { color: light ? '#46566B' : '#E6DACC' }]}>{feature.body}</Text>
        </View>
        <FitnessJourneyHero height={journeyHeroHeight} />
      </> : feature.screenshots ? <>
        <View style={styles.screenshotCopy}>
          <Text accessibilityRole="header" style={[styles.screenshotHeadline, { color: ink }]}>{feature.title}</Text>
          <Text style={[styles.screenshotBody, { color: light ? '#46566B' : '#E6DACC' }]}>{feature.body}</Text>
          {!!feature.highlights?.length && <View style={styles.highlights}>
            {feature.highlights.map(item => <View key={item.title} style={styles.highlightRow}>
              <Text accessibilityRole="header" style={[styles.highlightTitle, { color: light ? '#1664D9' : '#E6AA79' }]}>{item.title}</Text>
              <Text style={[styles.highlightBody, { color: light ? '#46566B' : '#E6DACC' }]}>{item.body}</Text>
            </View>)}
          </View>}
        </View>
        <OnboardingScreenshotGallery screenshots={feature.screenshots} maxImageHeight={screenshotHeight} />
      </> : <>
      <View style={[styles.hero, { height: heroHeight }]}>
        <Image source={feature.image} style={StyleSheet.absoluteFillObject} resizeMode="cover" accessible={false} />
        {feature.screenImage && <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { alignItems: 'center', paddingTop: 6, paddingBottom: 6 }]}>
          <View style={{ height: '100%', aspectRatio: 0.49, borderRadius: 6, borderWidth: 4, borderColor: '#152032', overflow: 'hidden', backgroundColor: '#FFFFFF' }}>
            <Image source={feature.screenImage} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessible={false} />
          </View>
        </View>}
        <LinearGradient colors={light ? ['rgba(255,255,255,0)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.72)'] : ['transparent', 'rgba(37,19,9,0.08)', 'rgba(37,19,9,0.82)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFillObject} />
      </View>
      <View style={styles.copy}>
        <View style={[styles.heroLabelWrap, { backgroundColor: light ? '#EAF2FF' : '#53230F' }]}><Text style={[styles.heroLabel, { color: light ? '#1255BC' : '#FFFFFF' }]}>{feature.label}</Text></View>
        <Text accessibilityRole="header" style={[styles.headline, { color: ink }]}>{feature.title}</Text>
        <Text style={[styles.body, { color: light ? '#46566B' : '#E6DACC' }]}>{feature.body}</Text>
      </View>
      </>}
      </View>
    </ScrollView>
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 8, borderTopColor: light ? '#E8EDF5' : '#2E241D' }]}>
      <View accessibilityLabel={`Feature ${step + 1} of ${FEATURES.length}`} style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>{FEATURES.map((item, index) => <View key={item.label} style={{ width: index === step ? 22 : 6, height: 6, borderRadius: 6, backgroundColor: index === step ? accent : light ? '#D7E0EC' : '#49382D' }} />)}</View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {step > 0 && <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { setStep(step - 1); scroll.current?.scrollTo({ y: 0, animated: false }); }} style={[styles.button, { borderWidth: 1, borderColor: accent }]}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontWeight: '700' }}>Back</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { if (step === FEATURES.length - 1) void finish(); else { setStep(step + 1); scroll.current?.scrollTo({ y: 0, animated: false }); } }} style={[styles.button, { flex: 1, backgroundColor: accent }]}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>{busy ? 'Saving…' : step === FEATURES.length - 1 ? isPreview ? 'Done' : 'Get started' : 'Next'}</Text></TouchableOpacity>
      </View>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  header: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 8 },
  content: { flex: 1, minHeight: 0 }, contentInner: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  introContentInner: { paddingTop: 8, paddingBottom: 8 },
  featureCard: { width: '100%', maxWidth: 640, alignSelf: 'center', borderRadius: 6, borderWidth: 1, overflow: 'hidden' },
  fullHeightCard: { justifyContent: 'space-between' },
  hero: { overflow: 'hidden', padding: 16, justifyContent: 'flex-end' },
  heroLabelWrap: { alignSelf: 'flex-start', backgroundColor: 'rgba(83,35,15,0.85)', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 7 },
  heroLabel: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 15, lineHeight: 22, fontWeight: '700', letterSpacing: 0.8 },
  copy: { padding: 20, gap: 14 },
  screenshotCopy: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, gap: 10 },
  screenshotHeadline: { fontFamily: Typography.fontFamily, fontSize: 26, lineHeight: 33, fontWeight: '800', textAlign: 'center' },
  screenshotBody: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  highlights: { gap: 10, paddingTop: 4 },
  highlightRow: { gap: 2 },
  highlightTitle: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  highlightBody: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 20 },
  introCopy: { paddingHorizontal: 18, paddingVertical: 14, gap: 10, justifyContent: 'center' },
  introCopyCompact: { paddingVertical: 12, gap: 8 },
  introHeadline: { fontFamily: Typography.fontFamily, fontSize: 29, lineHeight: 36, fontWeight: '800', textAlign: 'center' },
  introHeadlineCompact: { fontSize: 25, lineHeight: 30 },
  introBody: { fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  introBodyCompact: { fontSize: 14, lineHeight: 20 },
  headline: { fontSize: 34, lineHeight: 42, fontWeight: '700', fontFamily: Typography.fontFamily },
  body: { fontFamily: Typography.fontFamily, fontSize: 20, lineHeight: 30 },
  footer: { flexShrink: 0, width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, gap: 12, borderTopWidth: 1 },
  button: { minHeight: 54, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
});
