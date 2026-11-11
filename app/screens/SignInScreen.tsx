import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { User } from '@supabase/supabase-js';
import { BrandLockup } from '@/components/BrandName';
import { useAppTheme } from '@/src/theme/AppTheme';
import { supabase } from '@/services/supabase';
import { signIn, type SignInProvider } from '@/services/authService';

export default function SignInScreen() {
  const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const light = theme === 'performance'; const ink = light ? '#172334' : '#F8F1E8'; const accent = light ? '#1664D9' : '#E8A87C';
  const [busy, setBusy] = useState<SignInProvider | null>(null); const [error, setError] = useState('');
  const [user, setUser] = useState<User | null>(null); const [checking, setChecking] = useState(true);
  useEffect(() => {
    let active = true; let changed = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { changed = true; if (active) { setUser(session?.user ?? null); setChecking(false); } });
    void supabase.auth.getSession().then(({ data }) => { if (active && !changed) setUser(data.session?.user ?? null); }).catch(() => { if (active) setError('Unable to read your account. Please try again.'); }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  const connect = async (provider: SignInProvider) => {
    if (busy) return;
    setError(''); setBusy(provider);
    try { await signIn(provider); } catch (e) { setError(e instanceof Error ? e.message : 'Sign-in could not be completed. Please try again.'); }
    finally { setBusy(null); }
  };
  return <ScrollView style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0D0B09' }} contentContainerStyle={{ padding: 24, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24, flexGrow: 1, gap: 20 }}>
    <TouchableOpacity accessibilityRole="button" onPress={() => router.back()} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: accent, fontSize: 17 }}>← Back</Text></TouchableOpacity>
    <BrandLockup fontSize={30} />
    <Text style={{ color: ink, fontSize: 28, fontWeight: '800' }}>{user ? 'You’re signed in' : 'Welcome to SpiceStrong'}</Text>
    {checking ? <ActivityIndicator color={accent} /> : user ? <><Text style={{ color: ink, fontSize: 17 }}>{user.user_metadata?.full_name || user.user_metadata?.name || user.email || 'SpiceStrong member'}</Text><TouchableOpacity accessibilityRole="button" onPress={() => router.back()} style={{ padding: 16 }}><Text style={{ color: accent, fontSize: 17 }}>Done</Text></TouchableOpacity></> : <>
      <Text style={{ color: ink, fontSize: 16, lineHeight: 24 }}>Choose how you’d like to sign in.</Text>
      {(['apple', 'google'] as const).map(provider => <TouchableOpacity key={provider} accessibilityRole="button" accessibilityState={{ disabled: !!busy, busy: busy === provider }} disabled={!!busy} onPress={() => void connect(provider)} style={{ minHeight: 54, borderRadius: 12, borderWidth: 1, borderColor: '#747D88', backgroundColor: provider === 'apple' ? '#000000' : '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, opacity: busy && busy !== provider ? 0.5 : 1 }}>
        {busy === provider ? <ActivityIndicator color={provider === 'apple' ? '#FFFFFF' : '#172334'} /> : <Ionicons name={provider === 'apple' ? 'logo-apple' : 'logo-google'} size={23} color={provider === 'apple' ? '#FFFFFF' : '#172334'} />}
        <Text style={{ color: provider === 'apple' ? '#FFFFFF' : '#172334', fontSize: 17, fontWeight: '600' }}>Continue with {provider === 'apple' ? 'Apple' : 'Google'}</Text>
      </TouchableOpacity>)}
    </>}
    {!!error && <Text accessibilityRole="alert" style={{ color: light ? '#A51D24' : '#FFB4AB', lineHeight: 22 }}>{error}</Text>}
    <View style={{ flex: 1 }} />
    <Text style={{ color: ink, opacity: 0.7, fontSize: 13, lineHeight: 20 }}>Your meal logs and preferences currently stay on this device. Signing in does not enable cloud backup.</Text>
  </ScrollView>;
}
