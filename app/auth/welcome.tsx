import React, { useRef, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/BrandName';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';

const FEATURES = [
  { title: 'High protein. Full of flavor.', body: 'Discover curated recipes with per-serving calorie and macro estimates, then cook with ingredient checklists and step-by-step guidance.', icon: 'restaurant-outline', label: 'CURATED RECIPES', detail: 'Protein • Carbs • Fat' },
  { title: 'Make every meal count.', body: 'Log meals with your voice, review and adjust the breakdown, and track daily calories, macros, and water.', icon: 'pie-chart-outline', label: 'CAL TRACKER', detail: 'Log • Review • Track' },
  { title: 'Your next recipe starts here.', body: 'Describe what you want to cook and explore AI-generated recipe ideas. Review ingredients and nutrition before you start.', icon: 'sparkles-outline', label: 'AI RECIPE BUILDER', detail: 'Your idea → A recipe to try' },
  { title: 'Plan ahead. Cook with what you have.', body: 'Organize your meal calendar, keep a pantry list, and build a shopping list for the recipes you choose.', icon: 'calendar-outline', label: 'MEAL PLANNING & PANTRY', detail: 'Plan • Shop • Cook' },
  { title: 'Look beyond the label.', body: 'Scan nutrition labels and explore Nutrition IQ insights to make more informed food choices. Results are guidance, not medical advice.', icon: 'scan-outline', label: 'NUTRITION TOOLS', detail: 'Scan • Understand • Choose' },
  { title: 'Eat out with a plan.', body: 'Explore restaurant dish suggestions with estimated calories and macros that help you compare your options.', icon: 'location-outline', label: 'EAT OUT SMART', detail: 'Your restaurant • Your goals' },
  { title: 'See your progress.', body: 'Explore AI body-scan estimates and connect Apple Health or Health Connect to view available active calories burned.', icon: 'body-outline', label: 'PROGRESS & HEALTH', detail: 'Your selected day • Your progress' },
  { title: 'Find your next way to move.', body: 'Browse curated workouts across eight categories, narrow the collection with filters, and play the original videos on YouTube.', icon: 'fitness-outline', label: 'EXPLORE WORKOUTS', detail: 'Yoga • Strength • Cardio & more' },
] as const;

export default function FeatureWelcome() {
  const auth = useAuth(); const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const [step, setStep] = useState(0); const [busy, setBusy] = useState(false); const scroll = useRef<ScrollView>(null);
  const light = theme === 'performance'; const ink = light ? '#172334' : '#F8F1E8'; const accent = light ? '#1664D9' : '#A94724';
  if (!auth.ready) return null;
  if (auth.introSeen) return <Redirect href="/auth" />;
  const feature = FEATURES[step];
  const finish = async () => {
    if (busy) return;
    setBusy(true);
    try { await auth.finishIntro(); router.replace('/auth'); }
    catch { Alert.alert('Could not continue', 'Please try again.'); }
    finally { setBusy(false); }
  };
  return <View style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0D0B09', paddingTop: insets.top }}>
    <View style={styles.header}><BrandLockup fontSize={23} /><TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void finish()} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}><Text style={{ color: accent, fontWeight: '700' }}>Skip</Text></TouchableOpacity></View>
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 24, gap: 22 }}>
      <View style={styles.hero}>
        {step === 0 && <Image source={require('@/assets/images/Chicken.jpg')} style={StyleSheet.absoluteFillObject} resizeMode="cover" />}
        <LinearGradient colors={light ? ['rgba(22,100,217,0.72)', '#102D63'] : ['rgba(143,58,31,0.72)', '#28140E']} style={StyleSheet.absoluteFillObject} />
        <View style={styles.heroBadge}><Ionicons name={feature.icon} size={44} color="#FFFFFF" /></View>
        <Text style={styles.heroLabel}>{feature.label}</Text>
        <Text style={styles.heroDetail}>{feature.detail}</Text>
      </View>
      <Text accessibilityRole="header" style={{ color: ink, fontSize: 31, fontWeight: '800', lineHeight: 38 }}>{feature.title}</Text>
      <Text style={{ color: ink, opacity: 0.8, fontSize: 17, lineHeight: 27 }}>{feature.body}</Text>
      <Text style={{ color: ink, opacity: 0.6, fontSize: 12 }}>Some features have Free limits or require Pro.</Text>
    </ScrollView>
    <View style={{ padding: 24, paddingBottom: insets.bottom + 20, gap: 18 }}>
      <View accessibilityLabel={`Feature ${step + 1} of ${FEATURES.length}`} style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>{FEATURES.map((item, index) => <View key={item.label} style={{ width: index === step ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: index === step ? accent : light ? '#D7E0EC' : '#49382D' }} />)}</View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {step > 0 && <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { setStep(value => value - 1); scroll.current?.scrollTo({ y: 0, animated: false }); }} style={[styles.button, { borderWidth: 1, borderColor: accent }]}><Text style={{ color: accent, fontWeight: '700' }}>Back</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { if (step === FEATURES.length - 1) void finish(); else { setStep(value => value + 1); scroll.current?.scrollTo({ y: 0, animated: false }); } }} style={[styles.button, { flex: 1, backgroundColor: accent }]}><Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '800' }}>{busy ? 'Saving…' : step === FEATURES.length - 1 ? 'Get started' : 'Next'}</Text></TouchableOpacity>
      </View>
    </View>
  </View>;
}
const styles = StyleSheet.create({ header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingVertical: 12 }, hero: { minHeight: 240, borderRadius: 28, overflow: 'hidden', padding: 28, justifyContent: 'flex-end', gap: 14 }, heroBadge: { alignSelf: 'flex-start', padding: 18, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.16)', marginBottom: 14 }, heroLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 1.4 }, heroDetail: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', lineHeight: 28 }, button: { minHeight: 54, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 16 } });
