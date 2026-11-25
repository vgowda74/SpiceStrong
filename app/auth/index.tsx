import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, type Href } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { beginOnboardingDraft, getOnboardingDraft, updateOnboardingDraft } from '@/services/onboardingDraftService';
import { assertAccount } from '@/services/accountData';
import { getFitnessProfile } from '@/services/fitnessProfileService';
import { getDietPreference } from '@/src/utils/dietPreference';
import { getDietaryRestrictions } from '@/services/dietaryService';

export default function AuthEntry() {
  const auth = useAuth();
  const { theme } = useAppTheme();
  const [destination, setDestination] = useState<Href | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const owner = auth.session?.user.id ?? null;
  useEffect(() => {
    if (!auth.ready || !auth.introSeen || !auth.termsAccepted || auth.onboardingComplete) return;
    let active = true;
    setDestination(null); setError(false);
    void (async () => {
      let draft = await getOnboardingDraft().catch(() => null);
      // Keep returning users' normal entry; resume a guest preview after OAuth.
      const pendingPreview = !!draft?.workoutPlans?.length && (draft.ownerId === null || draft.ownerId === owner);
      if (!auth.onboardingStarted && owner && !__DEV__ && !pendingPreview) {
        if (active) setDestination('/screens/HomeHubScreen');
        return;
      }
      if (!auth.onboardingStarted) {
        draft = pendingPreview && !__DEV__ ? draft : await beginOnboardingDraft(owner, __DEV__);
        if (!active) return;
        if (owner && !draft?.profile) {
          await assertAccount(owner);
          const [profile, dietPreference, dietaryRestrictions] = await Promise.all([
            getFitnessProfile(), getDietPreference(), getDietaryRestrictions(),
          ]);
          await assertAccount(owner);
          if (!active) return;
          await updateOnboardingDraft({ ...(profile ? { profile } : {}), ...(dietPreference ? { dietPreference } : {}), dietaryRestrictions }, draft?.id);
          draft = await getOnboardingDraft();
        }
        if (!active) return;
        auth.startOnboarding();
      }
      if (active) setDestination(draft?.workoutPlans?.length ? '/auth/join' : '/auth/fitness-profile');
    })().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [auth.ready, auth.introSeen, auth.termsAccepted, auth.onboardingComplete, auth.onboardingStarted, auth.startOnboarding, owner, retry]);

  if (!auth.ready) return null;
  if (!auth.introSeen) return <Redirect href="/auth/welcome" />;
  if (!auth.termsAccepted) return <Redirect href="/auth/terms" />;
  if (auth.onboardingComplete) return <Redirect href={auth.session ? '/screens/HomeHubScreen' : '/auth/sign-in'} />;
  if (destination) return <Redirect href={destination} />;
  const light = theme === 'performance';
  return <View style={{ flex: 1, padding: 24, gap: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: light ? '#FFFFFF' : '#0F0F0F' }}>
    {error ? <>
      <Text style={{ fontFamily: Typography.fontFamily, fontSize: 17, color: light ? '#172334' : '#F8F1E8' }}>Could not open onboarding. Your saved data is unchanged.</Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => setRetry(value => value + 1)} style={{ minHeight: 44, justifyContent: 'center', padding: 12 }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: light ? '#1664D9' : '#E8A87C' }}>Try again</Text>
      </TouchableOpacity>
    </> : <ActivityIndicator accessibilityLabel="Preparing onboarding" color={light ? '#1664D9' : '#E8A87C'} />}
  </View>;
}
