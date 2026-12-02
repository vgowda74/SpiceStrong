import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { completeSignIn, AUTH_REDIRECT_URL } from '@/services/authService';
import { useAppTheme } from '@/src/theme/AppTheme';
import { getOnboardingSignInIntent } from '@/services/onboardingSignInIntent';

export default function AuthCallback() {
  const params = useLocalSearchParams<{ code?: string; error?: string }>();
  const router = useRouter(); const { theme } = useAppTheme(); const light = theme === 'performance';
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams();
    if (typeof params.code === 'string') query.set('code', params.code);
    if (typeof params.error === 'string') query.set('error', params.error);
    void completeSignIn(`${AUTH_REDIRECT_URL}?${query}`).then(() => {
      if (active) router.replace(getOnboardingSignInIntent()?.authenticatedOwner ? '/auth/join' : '/auth');
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [params.code, params.error, router]);
  return <View style={{ flex: 1, justifyContent: 'center', padding: 28, gap: 20, backgroundColor: light ? '#FFFFFF' : '#0D0B09' }}>
    {failed ? <><Text style={{ fontFamily: Typography.fontFamily, color: light ? '#172334' : '#F8F1E8', fontSize: Typography.cardTitle }}>Sign-in could not be completed. Please try again.</Text><TouchableOpacity accessibilityRole="button" onPress={() => router.replace('/auth')} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: light ? '#1664D9' : '#E8A87C', fontSize: 17 }}>Return to sign in</Text></TouchableOpacity></> : <ActivityIndicator size="large" color={light ? '#1664D9' : '#E8A87C'} />}
  </View>;
}
