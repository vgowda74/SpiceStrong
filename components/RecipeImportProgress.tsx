import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Typography } from '@/src/theme/typography';
import { useRecipeCreationTheme } from './RecipeCreationHeader';

const SIZE = 148;
const LOGO_SIZE = 82;
const RADIUS = 65;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function stageCaptions(message: string): readonly string[] {
  const stage = message.toLowerCase();
  if (stage.includes('opening the recipe link')) return ['Looking for the recipe caption', 'Checking the public recipe source', 'Following the shared recipe link'];
  if (stage.includes('ingredients shown in the video')) return ['Reading visible ingredient text', 'Checking spoken measurements and directions', 'Looking for recipe details in the video'];
  if (stage.includes('combining caption and video')) return ['Bringing caption and video details together', 'Matching stated amounts with ingredients', 'Keeping source details together'];
  if (stage.includes('ingredient amounts and directions')) return ['Looking for stated measurements', 'Reading ingredient amounts and recipe text', 'Checking the source directions'];
  if (stage.includes('organizing ingredients')) return ['Arranging the ingredient list', 'Putting cooking instructions in order', 'Keeping amounts with their ingredients'];
  if (stage.includes('calculating nutrition')) return ['Estimating nutrition from recipe ingredients', 'Using ingredient amounts for nutrition', 'Preparing recipe nutrition totals'];
  if (stage.includes('nutrition supplied by the source')) return ['Reading the source nutrition information', 'Checking whether nutrition is stated per serving', 'Keeping source nutrition separate from calculated values'];
  if (stage.includes('cancelling')) return ['Stopping the current import'];
  if (stage.includes('checking spicestrong')) return ['Reviewing the recipe details', 'Checking the recipe against SpiceStrong criteria', 'Reviewing recipe nutrition and instructions'];
  if (stage.includes('preparing your recipe preview')) return ['Preparing the recipe details to display', 'Bringing ingredients and steps into the preview'];
  if (stage.includes('preparing your import')) return ['Getting the import request ready', 'Preparing the recipe source'];
  return ['Working on the current import step', 'This step is still in progress'];
}

/** Indeterminate feedback: only the caller can change the actual import stage. */
export function RecipeImportProgress({ message, running = true }: { message: string; running?: boolean }) {
  const color = useRecipeCreationTheme();
  const captions = useMemo(() => stageCaptions(message), [message]);
  const [captionIndex, setCaptionIndex] = useState(0);
  // Keep all motion off until the user's accessibility setting is known.
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const orbit = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const animate = running && reduceMotion === false && appActive;

  useEffect(() => {
    let active = true, revision = 0;
    const initialRevision = revision;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && revision === initialRevision) setReduceMotion(value);
    }).catch(() => { /* An unknown setting leaves motion off. */ });
    const motionListener = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      revision += 1;
      if (active) setReduceMotion(value);
    });
    const stateListener = AppState.addEventListener('change', state => { if (active) setAppActive(state === 'active'); });
    return () => { active = false; motionListener.remove(); stateListener.remove(); };
  }, []);

  useEffect(() => {
    if (!animate) { orbit.setValue(0); scale.setValue(1); return; }
    const rotation = Animated.loop(Animated.timing(orbit, { toValue: 1, duration: 3600, easing: Easing.linear, useNativeDriver: true, isInteraction: false }));
    const breathing = Animated.loop(Animated.sequence([
      Animated.timing(scale, { toValue: 1.08, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false }),
      Animated.timing(scale, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false }),
    ]));
    rotation.start(); breathing.start();
    return () => { rotation.stop(); breathing.stop(); orbit.stopAnimation(); scale.stopAnimation(); orbit.setValue(0); scale.setValue(1); };
  }, [animate, orbit, scale]);

  useEffect(() => {
    setCaptionIndex(0);
    if (!animate) return;
    const timer = setInterval(() => setCaptionIndex(index => (index + 1) % captions.length), 4500);
    return () => clearInterval(timer);
  }, [captions, animate]);

  const rotation = orbit.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <View style={styles.container} accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }}
    accessibilityLabel={message} accessibilityValue={{ text: 'In progress' }}>
    <View style={styles.artwork} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.halo, { backgroundColor: color.card, borderColor: color.border }]} />
      <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill} accessible={false}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} stroke={color.border} strokeWidth={2} fill="none" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: rotation }] }]}>
        <Svg width={SIZE} height={SIZE} accessible={false}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} stroke={color.primary} strokeWidth={4} fill="none"
            strokeDasharray={`${CIRCUMFERENCE * 0.22} ${CIRCUMFERENCE * 0.78}`} strokeLinecap="round" rotation={-90} origin={`${SIZE / 2},${SIZE / 2}`} />
        </Svg>
        <View style={[styles.orbitDot, { backgroundColor: color.primary }]} />
      </Animated.View>
      <Animated.View style={[styles.logoTile, { transform: [{ scale }] }]}>
        <Image source={require('@/assets/images/home-hub/optimized/header-logo.png')} resizeMode="contain" accessible={false}
          style={styles.logo} />
      </Animated.View>
    </View>
    <Text style={[styles.message, { color: color.text }]} accessibilityLiveRegion="polite">{message}</Text>
    <Text style={[styles.caption, { color: color.secondary }]}>{captions[captionIndex % captions.length]}</Text>
  </View>;
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 360, alignSelf: 'center', alignItems: 'center', paddingHorizontal: 12, gap: 10 },
  artwork: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 116, height: 116, borderRadius: 58, borderWidth: 1 },
  orbitDot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, left: SIZE / 2 - 5, top: SIZE / 2 - RADIUS - 5 },
  // Match BrandLockup's crop of the existing white-padded source asset.
  logoTile: { width: LOGO_SIZE, height: LOGO_SIZE, borderRadius: LOGO_SIZE * 0.28, overflow: 'hidden' },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE, transform: [{ scale: 1.4 }] },
  message: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', textAlign: 'center', lineHeight: 25 },
  caption: { fontFamily: Typography.fontFamily, fontSize: Typography.label, textAlign: 'center', lineHeight: 20, minHeight: 40 },
});
