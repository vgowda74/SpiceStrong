import { Typography } from '@/src/theme/typography';
import React, { useRef, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/BrandName';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { HOME_FEATURES } from '@/src/data/homeFeatures';
import { getDietaryFeatureImage } from '@/src/data/dietaryArtwork';
import { useDietaryArtwork } from '@/hooks/useDietaryArtwork';

const INTRO_FEATURE = { title: 'Your fitness starts in the kitchen.', body: 'Every meal is a chance to support your goals. Pair nourishing food with movement, rest, and habits you can keep. SpiceStrong brings eight everyday tools together to help you get started.', label: 'ONE APP. EIGHT SUPERPOWERS.' };

export default function FeatureWelcome() {
  const auth = useAuth(); const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const artworkDiet = useDietaryArtwork();
  const FEATURES = [
    { ...INTRO_FEATURE, image: getDietaryFeatureImage('recipes', HOME_FEATURES[0].image, artworkDiet), screenImage: undefined },
    ...HOME_FEATURES.map(feature => ({ title: feature.headline, body: feature.body, label: feature.title.toUpperCase(), image: getDietaryFeatureImage(feature.id, feature.image, artworkDiet),
      screenImage: feature.id === 'tracker' ? require('@/assets/images/home-hub/cal-tracker-screen.png') : undefined })),
  ];
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const isPreview = preview === 'true';
  const [step, setStep] = useState(0); const [busy, setBusy] = useState(false); const scroll = useRef<ScrollView>(null);
  const { height } = useWindowDimensions();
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
  return <View style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0D0B09', paddingTop: insets.top }}>
    <View style={styles.header}><BrandLockup fontSize={23} /><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void finish()} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontWeight: '700' }}>{isPreview ? 'Close' : 'Skip'}</Text></TouchableOpacity></View>
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 24, gap: 22 }}>
      <View style={[styles.hero, { height: Math.max(240, Math.min(380, height * 0.4)), borderWidth: 1, borderColor: light ? '#DCE4EF' : '#58402C' }]}>
        <Image source={feature.image} style={StyleSheet.absoluteFillObject} resizeMode="cover" accessible={false} />
        {feature.screenImage && <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { alignItems: 'center', paddingTop: 10, paddingBottom: 46 }]}>
          <View style={{ height: '100%', aspectRatio: 0.49, borderRadius: 15, borderWidth: 4, borderColor: '#152032', overflow: 'hidden', backgroundColor: '#FFFFFF' }}>
            <Image source={feature.screenImage} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessible={false} />
          </View>
        </View>}
        <LinearGradient colors={light ? ['rgba(255,255,255,0)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.72)'] : ['transparent', 'rgba(37,19,9,0.08)', 'rgba(37,19,9,0.82)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFillObject} />
        <View style={[styles.heroLabelWrap, { backgroundColor: light ? 'rgba(234,242,255,0.96)' : 'rgba(83,35,15,0.85)' }]}><Text style={[styles.heroLabel, { color: light ? '#1255BC' : '#FFFFFF' }]}>{feature.label}</Text></View>
      </View>
      <Text accessibilityRole="header" style={[styles.headline, { color: ink }]}>{feature.title}</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, opacity: 0.8, fontSize: 17, lineHeight: 27 }}>{feature.body}</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, opacity: 0.6, fontSize: Typography.caption }}>Some features have Free limits or require Pro. Nutrition and AI results are estimates.</Text>
    </ScrollView>
    <View style={{ padding: 24, paddingBottom: insets.bottom + 20, gap: 18 }}>
      <View accessibilityLabel={`Feature ${step + 1} of ${FEATURES.length}`} style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>{FEATURES.map((item, index) => <View key={item.label} style={{ width: index === step ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: index === step ? accent : light ? '#D7E0EC' : '#49382D' }} />)}</View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {step > 0 && <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { setStep(value => value - 1); scroll.current?.scrollTo({ y: 0, animated: false }); }} style={[styles.button, { borderWidth: 1, borderColor: accent }]}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontWeight: '700' }}>Back</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { if (step === FEATURES.length - 1) void finish(); else { setStep(value => value + 1); scroll.current?.scrollTo({ y: 0, animated: false }); } }} style={[styles.button, { flex: 1, backgroundColor: accent }]}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>{busy ? 'Saving…' : step === FEATURES.length - 1 ? isPreview ? 'Done' : 'Get started' : 'Next'}</Text></TouchableOpacity>
      </View>
    </View>
  </View>;
}
const styles = StyleSheet.create({ header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingVertical: 12 }, hero: { minHeight: 240, borderRadius: 28, overflow: 'hidden', padding: 22, justifyContent: 'flex-end' }, heroLabelWrap: { alignSelf: 'flex-start', backgroundColor: 'rgba(83,35,15,0.85)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 }, heroLabel: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, lineHeight: 19, fontWeight: '600', letterSpacing: 1.1 }, headline: { fontSize: 32, lineHeight: 40, fontWeight: '700', fontFamily: Typography.fontFamily }, button: { minHeight: 54, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 16 } });
