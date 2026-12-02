import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/BrandName';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { signIn, type SignInProvider } from '@/services/authService';
import { supabase } from '@/services/supabase';
import { assertAccount } from '@/services/accountData';
import { adoptOnboardingDraft } from '@/services/onboardingAdoptionService';
import { clearOnboardingDraft, getOnboardingDraft, type OnboardingDraft } from '@/services/onboardingDraftService';
import PaywallModal from '@/components/PaywallModal';
import { getProSubscription, identifySignedInPurchaser, purchasePremium, restorePurchases } from '@/services/purchaseService';
import { beginOnboardingSignIn, clearOnboardingSignInIntent, getOnboardingSignInIntent } from '@/services/onboardingSignInIntent';

type Plan = 'yearly' | 'monthly';
type Step = 'offer' | 'signin' | 'checkout';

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
  const [step, setStep] = useState<Step>('offer');
  const [selectedPlan, setSelectedPlan] = useState<Plan>('yearly');
  const [intent, setIntent] = useState<'purchase' | 'restore'>('purchase');
  const [confirmedOwner, setConfirmedOwner] = useState<string | null>(null);
  const [busy, setBusy] = useState<SignInProvider | 'checkout' | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const working = useRef(false);
  const lastCheckoutAttempt = useRef<string | null>(null);
  const mounted = useRef(true);
  const owner = auth.session?.user.id;
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const focused = useIsFocused();
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const completePreview = !!draft?.profile && !!draft.workoutPlans?.length;
  const wrongOwner = !!draft?.ownerId && !!confirmedOwner && draft.ownerId !== confirmedOwner;

  useEffect(() => {
    mounted.current = true;
    void getOnboardingDraft().then(value => {
      if (!mounted.current) return;
      setDraft(value);
      const resume = getOnboardingSignInIntent();
      if (resume?.authenticatedOwner && resume.draftId === value?.id) {
        setSelectedPlan(resume.plan); setIntent(resume.action);
        setConfirmedOwner(resume.authenticatedOwner); setStep('checkout');
      }
    })
      .catch(() => { if (mounted.current) setError('Could not load your preview. Please go back and try again.'); })
      .finally(() => { if (mounted.current) setLoading(false); });
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const resume = getOnboardingSignInIntent();
    if (focused && owner && resume?.authenticatedOwner === owner && resume.draftId === draft?.id) {
      setSelectedPlan(resume.plan); setIntent(resume.action);
      setConfirmedOwner(owner); setStep('checkout');
    }
  }, [focused, owner, draft?.id]);

  const choosePlan = (plan: Plan) => {
    clearOnboardingSignInIntent();
    setSelectedPlan(plan); setIntent('purchase'); setConfirmedOwner(null); setError(''); setStep('signin');
  };
  const chooseRestore = () => {
    clearOnboardingSignInIntent();
    setIntent('restore'); setConfirmedOwner(null); setError(''); setStep('signin');
  };
  const reviewPlans = () => {
    if (working.current) return;
    clearOnboardingSignInIntent();
    lastCheckoutAttempt.current = null;
    setConfirmedOwner(null); setError(''); setStep('offer');
  };
  const connect = async (provider: SignInProvider) => {
    if (working.current || !draft?.id) return;
    working.current = true; setBusy(provider); setError('');
    lastCheckoutAttempt.current = null;
    beginOnboardingSignIn({ draftId: draft.id, plan: selectedPlan, action: intent });
    try {
      // A remembered app session never bypasses this explicit provider choice.
      const completed = await signIn(provider, { fresh: true });
      if (!completed) { clearOnboardingSignInIntent(); return; }
      if (!mounted.current || !focusedRef.current) return;
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data.session) throw new Error('Could not confirm sign-in. Please try again.');
      if (mounted.current) { setConfirmedOwner(data.session.user.id); setStep('checkout'); }
    } catch (failure) {
      clearOnboardingSignInIntent();
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'Could not sign in. Please try again.');
    } finally { working.current = false; if (mounted.current) setBusy(null); }
  };

  // Only a freshly confirmed account can open checkout. Neither closing the
  // offer nor signing in alone adopts the draft or completes onboarding.
  useEffect(() => {
    if (!focused || step !== 'checkout' || !owner || confirmedOwner !== owner || !completePreview || !draft?.nutritionOnboardingComplete || wrongOwner || working.current) return;
    const attempt = `${owner}:${selectedPlan}:${intent}:${retry}`;
    if (lastCheckoutAttempt.current === attempt) return;
    lastCheckoutAttempt.current = attempt;
    const requestOwner = owner;
    const current = () => mounted.current && focusedRef.current && currentOwner.current === requestOwner;
    working.current = true; setBusy('checkout'); setError('');
    void (async () => {
      await identifySignedInPurchaser();
      await assertAccount(requestOwner);
      if (!current()) return;
      let subscription = await getProSubscription();
      if (!current()) return;
      if (subscription === undefined) throw new Error('Could not verify membership. Retry or restore your purchase.');
      if (subscription === null) {
        await assertAccount(requestOwner);
        if (!current()) return;
        if (intent === 'restore') {
          const result = await restorePurchases();
          if (!result.success || !result.isPremium) throw new Error('No active membership was restored. Review plans or try again.');
        } else {
          const result = await purchasePremium(selectedPlan);
          if (!result.success) throw new Error(result.error === 'cancelled'
            ? 'Purchase canceled. You can review plans or try again.' : result.error || 'Purchase could not be completed. Please try again.');
        }
        await assertAccount(requestOwner);
        if (!current()) return;
        subscription = await getProSubscription();
        if (!subscription) throw new Error('Membership is not confirmed yet. Retry or restore before continuing.');
      }
      if (!current()) return;
      const adopted = await adoptOnboardingDraft(requestOwner);
      await assertAccount(requestOwner);
      if (!current()) return;
      await auth.finishOnboarding();
      await assertAccount(requestOwner);
      if (!current()) return;
      await clearOnboardingDraft(adopted.draftId);
      clearOnboardingSignInIntent();
      router.replace('/screens/HomeHubScreen');
    })().catch(failure => {
      clearOnboardingSignInIntent();
      if (current()) setError(failure instanceof Error ? failure.message : 'Could not activate your plan. Please try again.');
    }).finally(() => { working.current = false; if (mounted.current) setBusy(null); });
  }, [focused, step, owner, confirmedOwner, completePreview, draft?.nutritionOnboardingComplete, wrongOwner, selectedPlan, intent, retry, busy]);

  if (!auth.ready || loading) return <View style={[s.loading, { backgroundColor: c.background }]}><ActivityIndicator accessibilityLabel="Loading your preview" color={c.accent} /></View>;
  if (!auth.introSeen || !auth.termsAccepted) return <Redirect href="/auth" />;
  if (completePreview && !draft?.nutritionOnboardingComplete) return <Redirect href="/auth/meal-choice" />;
  return <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={[s.content, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 24 }]}>
    <View style={s.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={step === 'offer' ? 'Back to workout preview' : 'Back to membership plans'} disabled={!!busy}
        onPress={() => step === 'offer' ? router.replace('/auth/workout-preview') : reviewPlans()} style={s.back}><Ionicons name="arrow-back" size={25} color={c.text} /></TouchableOpacity>
      <BrandLockup />
    </View>
    {step === 'offer' ? <>
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Your membership</Text>
      {!!error && <Text accessibilityRole="alert" style={[s.note, { color: c.error }]}>{error}</Text>}
    </> : step === 'signin' ? <>
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Sign in to continue</Text>
      <Text style={[s.body, { color: c.muted }]}>{intent === 'restore' ? 'Choose Apple or Google to restore your membership.' : 'Choose Apple or Google. Your store will then ask you to confirm your selected plan.'}</Text>
      {(['apple', 'google'] as const).map(provider => <TouchableOpacity key={provider} accessibilityRole="button"
        accessibilityState={{ disabled: !!busy, busy: busy === provider }} disabled={!!busy} onPress={() => void connect(provider)}
        style={[s.button, { backgroundColor: provider === 'apple' ? '#000000' : '#FFFFFF', borderColor: '#747D88', borderWidth: 1, opacity: busy && busy !== provider ? 0.5 : 1 }]}>
        {busy === provider ? <ActivityIndicator color={provider === 'apple' ? '#FFFFFF' : '#172334'} /> : <Ionicons name={provider === 'apple' ? 'logo-apple' : 'logo-google'} size={23} color={provider === 'apple' ? '#FFFFFF' : '#172334'} />}
        <Text style={[s.buttonText, { color: provider === 'apple' ? '#FFFFFF' : '#172334' }]}>Continue with {provider === 'apple' ? 'Apple' : 'Google'}</Text>
      </TouchableOpacity>)}
    </> : <>
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Confirm your membership</Text>
      <Text style={[s.body, { color: c.muted }]}>Your store confirms pricing, trial eligibility and renewal terms. Your plan activates only after membership is verified.</Text>
      {!!busy && <ActivityIndicator accessibilityLabel="Confirming your membership" color={c.accent} />}
      {!busy && !wrongOwner && <TouchableOpacity accessibilityRole="button" onPress={() => setRetry(value => value + 1)} style={[s.button, { backgroundColor: c.accent }]}>
        <Text style={[s.buttonText, { color: '#FFFFFF' }]}>{intent === 'restore' ? 'Retry restore' : 'Retry purchase'}</Text>
      </TouchableOpacity>}
      {!busy && <TouchableOpacity accessibilityRole="button" onPress={reviewPlans} style={s.secondary}><Text style={[s.buttonText, { color: c.accent }]}>Review membership plans</Text></TouchableOpacity>}
    </>}
    {step !== 'offer' && !!error && <Text accessibilityRole="alert" style={[s.note, { color: c.error }]}>{error}</Text>}
    {wrongOwner && <Text accessibilityRole="alert" style={[s.note, { color: c.error }]}>This preview belongs to another account. Use that account or restart onboarding.</Text>}
    {!completePreview && <Text accessibilityRole="alert" style={[s.note, { color: c.error }]}>Finish your daily goals and workout preview before choosing membership.</Text>}
    {(wrongOwner || !completePreview) && <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={() => router.replace('/auth/fitness-profile')} style={s.secondary}>
      <Text style={[s.buttonText, { color: c.accent }]}>Restart onboarding</Text>
    </TouchableOpacity>}
    <PaywallModal visible={step === 'offer' && completePreview} onboardingOffer initialPlan={selectedPlan}
      dismissLabel="Back to my preview" limitCheck={null} onChoosePlan={choosePlan} onChooseRestore={chooseRestore}
      onClose={() => { clearOnboardingSignInIntent(); router.replace('/auth/workout-preview'); }} onUpgrade={() => {}} />
  </ScrollView>;
}

const s = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, paddingHorizontal: 24, gap: 20, maxWidth: 640, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Typography.fontFamily, fontSize: 30, lineHeight: 38, fontWeight: '700' },
  body: { fontFamily: Typography.fontFamily, fontSize: 18, lineHeight: 27 },
  note: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 23 },
  button: { minHeight: 56, borderRadius: 6, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  buttonText: { fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 24, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  secondary: { minHeight: 48, justifyContent: 'center', alignItems: 'center' },
});
