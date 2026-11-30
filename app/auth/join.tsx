import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/BrandName';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { signIn, type SignInProvider } from '@/services/authService';
import { assertAccount } from '@/services/accountData';
import { adoptOnboardingDraft } from '@/services/onboardingAdoptionService';
import { clearOnboardingDraft, getOnboardingDraft, type OnboardingDraft } from '@/services/onboardingDraftService';
import { ONBOARDING_ART, onboardingImageSource, prepareOnboardingArtwork } from '@/src/workouts/onboardingArtwork';

export default function JoinAfterPreview() {
  const auth = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = { background: light ? '#FFFFFF' : '#0F0F0F', text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#46566B' : '#D8C8B8', accent: light ? '#1664D9' : '#A94724', error: light ? '#A51D24' : '#FFB4AB' };
  const [draft, setDraft] = useState<OnboardingDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<SignInProvider | 'save' | null>(null);
  const [error, setError] = useState('');
  const [creatingAccount, setCreatingAccount] = useState(false);
  const working = useRef(false);
  const mounted = useRef(true);
  const owner = auth.session?.user.id;
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  useEffect(() => {
    mounted.current = true;
    void getOnboardingDraft().then(async value => {
      await prepareOnboardingArtwork([value?.profile?.gender === 'female' ? ONBOARDING_ART.female : ONBOARDING_ART.male]);
      if (mounted.current) setDraft(value);
    })
      .catch(() => { if (mounted.current) setError('Could not load your preview. Please go back and try again.'); })
      .finally(() => { if (mounted.current) setLoading(false); });
    return () => { mounted.current = false; };
  }, []);

  const connect = async (provider: SignInProvider) => {
    if (working.current) return;
    working.current = true; setBusy(provider); setError('');
    try { await signIn(provider); }
    catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : 'Could not sign in. Please try again.'); }
    finally { working.current = false; if (mounted.current) setBusy(null); }
  };
  const finish = async () => {
    if (!owner || working.current) return;
    const savingOwner = owner;
    working.current = true; setBusy('save'); setError('');
    try {
      const adopted = await adoptOnboardingDraft(savingOwner);
      await assertAccount(savingOwner);
      if (!mounted.current || currentOwner.current !== savingOwner) return;
      await auth.finishOnboarding();
      await assertAccount(savingOwner);
      if (!mounted.current || currentOwner.current !== savingOwner) return;
      await clearOnboardingDraft(adopted.draftId);
      router.replace('/screens/HomeHubScreen');
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'Could not save your plans. Your preview is still here; please try again.');
    } finally { working.current = false; if (mounted.current) setBusy(null); }
  };

  if (!auth.ready || loading) return <View style={[s.loading, { backgroundColor: c.background }]}><ActivityIndicator accessibilityLabel="Loading your preview" color={c.accent} /></View>;
  if (!auth.introSeen || !auth.termsAccepted) return <Redirect href="/auth" />;
  const lockedPreview = !!draft?.ownerId && draft.ownerId !== owner;
  const wrongOwner = lockedPreview && !!owner;
  const completePreview = !!draft?.profile && !!draft.workoutPlans?.length;
  const canSavePreview = completePreview && !lockedPreview;
  return <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={[s.content, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 24 }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to workout preview" disabled={!!busy || lockedPreview || !completePreview}
        onPress={() => router.replace('/auth/workout-preview')} style={s.back}><Ionicons name="arrow-back" size={25} color={c.text} /></TouchableOpacity>
      <BrandLockup fontSize={25} />
    </View>
    <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>{canSavePreview ? 'Make it yours' : lockedPreview && !owner ? 'Sign in to continue.' : 'Prepare your plan preview.'}</Text>
    <Text style={[s.body, { color: c.muted }]}>Keep your answers and unlock your complete plan.</Text>
    {!owner && <Image source={onboardingImageSource(draft?.profile?.gender === 'female' ? ONBOARDING_ART.female : ONBOARDING_ART.male)}
      cachePolicy="memory-disk" transition={0} contentFit="contain" contentPosition="center" accessible={false} style={s.hero} />}
    {!owner && !creatingAccount && !lockedPreview && <TouchableOpacity accessibilityRole="button" onPress={() => setCreatingAccount(true)}
      style={[s.button, { backgroundColor: c.accent }]}><Text style={[s.buttonText, { color: '#FFFFFF' }]}>Create an account</Text></TouchableOpacity>}
    {!owner && !creatingAccount && <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/auth/sign-in')}
      style={[s.button, { borderColor: c.accent, borderWidth: 1 }]}><Text style={[s.buttonText, { color: light ? c.accent : '#FFC09C' }]}>Sign in</Text></TouchableOpacity>}
    {!owner && (creatingAccount || lockedPreview) && <>
      <Text style={[s.note, { color: c.muted }]}>New here? Continuing with Apple or Google creates your account. Already a member? Use the same account you used before.</Text>
      {(['apple', 'google'] as const).map(provider => <TouchableOpacity key={provider} accessibilityRole="button"
        accessibilityState={{ disabled: !!busy, busy: busy === provider }} disabled={!!busy} onPress={() => void connect(provider)}
        style={[s.button, { backgroundColor: provider === 'apple' ? '#000000' : '#FFFFFF', borderColor: '#747D88', borderWidth: 1, opacity: busy && busy !== provider ? 0.5 : 1 }]}>
        {busy === provider ? <ActivityIndicator color={provider === 'apple' ? '#FFFFFF' : '#172334'} /> : <Ionicons name={provider === 'apple' ? 'logo-apple' : 'logo-google'} size={23} color={provider === 'apple' ? '#FFFFFF' : '#172334'} />}
        <Text style={[s.buttonText, { color: provider === 'apple' ? '#FFFFFF' : '#172334' }]}>Continue with {provider === 'apple' ? 'Apple' : 'Google'}</Text>
      </TouchableOpacity>)}
    </>}
    {owner && <>
      <Text style={[s.body, { color: c.text }]}>{auth.session?.user.email ? `Signed in as ${auth.session.user.email}` : 'You are signed in.'}</Text>
      <Text style={[s.note, { color: c.muted }]}>Continue to add the entire preview plan to this account. Existing meals, workouts, and daily goals will stay unchanged.</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !!busy || !canSavePreview, busy: busy === 'save' }}
        disabled={!!busy || !canSavePreview} onPress={() => void finish()}
        style={[s.button, { backgroundColor: c.accent, opacity: busy || !canSavePreview ? 0.55 : 1 }]}>
        {busy === 'save' ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="checkmark-circle-outline" size={23} color="#FFFFFF" />}
        <Text style={[s.buttonText, { color: '#FFFFFF' }]}>{busy === 'save' ? 'Preparing your account…' : 'Continue to SpiceStrong'}</Text>
      </TouchableOpacity>
    </>}
    {wrongOwner && <Text accessibilityRole="alert" style={[s.note, { color: c.error }]}>This preview belongs to another account. Restart onboarding to create a preview for this account.</Text>}
    {lockedPreview && !owner && <Text style={[s.note, { color: c.muted }]}>Sign in with the account used for this preview to continue.</Text>}
    {!completePreview && <Text accessibilityRole="alert" style={[s.note, { color: c.error }]}>Finish your daily goals and workout preview before saving your plans.</Text>}
    {!!error && <Text accessibilityRole="alert" style={[s.note, { color: c.error }]}>{error}</Text>}
    {(wrongOwner || !completePreview) && <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={() => router.replace('/auth/fitness-profile')} style={s.secondary}>
      <Text style={[s.buttonText, { color: c.accent }]}>Restart onboarding</Text>
    </TouchableOpacity>}
  </ScrollView>;
}

const s = StyleSheet.create({
  hero: { width: '100%', height: 260, borderRadius: 20 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, paddingHorizontal: 24, gap: 20, maxWidth: 640, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Typography.fontFamily, fontSize: 30, lineHeight: 38, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: 18, lineHeight: 27 },
  note: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 23 },
  button: { minHeight: 56, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  buttonText: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 24, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  secondary: { minHeight: 48, justifyContent: 'center', alignItems: 'center' },
});
