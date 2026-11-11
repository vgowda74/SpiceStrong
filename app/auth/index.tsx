import React from 'react';
import { Redirect } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
export default function AuthEntry() {
  const { ready, session, introSeen, termsAccepted } = useAuth();
  if (!ready) return null;
  if (!introSeen) return <Redirect href="/auth/welcome" />;
  if (!termsAccepted) return <Redirect href="/auth/terms" />;
  return <Redirect href={session ? '/screens/ProteinSelectionScreen' : '/auth/sign-in'} />;
}
