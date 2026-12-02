import { Typography } from '@/src/theme/typography';
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BrandLockup } from '@/components/BrandName';
import { useAppTheme } from '@/src/theme/AppTheme';
import { useAuth } from '@/src/auth/AuthProvider';
import { signIn, type SignInProvider } from '@/services/authService';

export default function SignInScreen() {
  const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const { ready, session, introSeen, termsAccepted, onboardingStarted, onboardingComplete } = useAuth();
  const light = theme === 'performance'; const ink = light ? '#172334' : '#F8F1E8'; const accent = light ? '#1664D9' : '#E8A87C';
  const [busy, setBusy] = useState<SignInProvider | null>(null); const [error, setError] = useState('');
  const connect = async (provider: SignInProvider) => {
    if (busy) return;
    setError(''); setBusy(provider);
    try { await signIn(provider); } catch (e) { setError(e instanceof Error ? e.message : 'Sign-in could not be completed. Please try again.'); }
    finally { setBusy(null); }
  };
  if (!ready) return <ActivityIndicator color={accent} />;
  if (!introSeen || !termsAccepted) return <Redirect href="/auth" />;
  // Resume a first-time preview after sign-in instead of bypassing its plan offer.
  if (session) return <Redirect href={__DEV__ || (onboardingStarted && !onboardingComplete) ? '/auth' : '/screens/HomeHubScreen'} />;
  return <ScrollView style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0D0B09' }} contentContainerStyle={{ padding: 24, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24, flexGrow: 1, gap: 20 }}>
    <BrandLockup />
    <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 28, fontWeight: '700' }}>Welcome to SpiceStrong</Text>
    <>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 24 }}>Choose how you’d like to sign in.</Text>
      {(['apple', 'google'] as const).map(provider => <TouchableOpacity key={provider} accessibilityRole="button" accessibilityState={{ disabled: !!busy, busy: busy === provider }} disabled={!!busy} onPress={() => void connect(provider)} style={{ minHeight: 54, borderRadius: 6, borderWidth: 1, borderColor: '#747D88', backgroundColor: provider === 'apple' ? '#000000' : '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, opacity: busy && busy !== provider ? 0.5 : 1 }}>
        {busy === provider ? <ActivityIndicator color={provider === 'apple' ? '#FFFFFF' : '#172334'} /> : <Ionicons name={provider === 'apple' ? 'logo-apple' : 'logo-google'} size={23} color={provider === 'apple' ? '#FFFFFF' : '#172334'} />}
        <Text style={{ fontFamily: Typography.fontFamily, color: provider === 'apple' ? '#FFFFFF' : '#172334', fontSize: 17, fontWeight: '600' }}>Continue with {provider === 'apple' ? 'Apple' : 'Google'}</Text>
      </TouchableOpacity>)}
    </>
    {!!error && <Text accessibilityRole="alert" style={{ color: light ? '#A51D24' : '#FFB4AB', lineHeight: 22 }}>{error}</Text>}
    <View style={{ flex: 1 }} />
    <Text style={{ fontFamily: Typography.fontFamily, color: ink, opacity: 0.7, fontSize: 13, lineHeight: 20 }}>Sign in to restore your saved recipes, Cal Tracker entries, and fitness profile.</Text>
  </ScrollView>;
}
