import { Typography } from '@/src/theme/typography';
import React, { useState } from 'react';
import { Alert, Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BrandLockup } from '@/components/BrandName';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';

export default function TermsAcceptance() {
  const auth = useAuth(); const router = useRouter(); const insets = useSafeAreaInsets(); const { theme } = useAppTheme();
  const [checked, setChecked] = useState(false); const [busy, setBusy] = useState(false);
  const light = theme === 'performance'; const ink = light ? '#172334' : '#F8F1E8'; const accent = light ? '#1664D9' : '#A94724';
  const open = async (url: string) => { try { await Linking.openURL(url); } catch { Alert.alert('Could not open link', 'Please try again.'); } };
  if (!auth.ready) return null;
  if (!auth.introSeen || auth.termsAccepted) return <Redirect href="/auth" />;
  const accept = async () => {
    if (!checked || busy) return;
    setBusy(true);
    try { await auth.acceptTerms(); router.replace('/auth'); }
    catch { Alert.alert('Could not save acceptance', 'Please try again.'); }
    finally { setBusy(false); }
  };
  return <ScrollView style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0D0B09' }} contentContainerStyle={{ padding: 24, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 24, gap: 22, flexGrow: 1 }}>
    <BrandLockup fontSize={27} />
    <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 30, fontWeight: '700' }}>Before you begin</Text>
    <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>SpiceStrong provides food, nutrition, and fitness information for general guidance. Nutrition values and AI results, including photo-based food analysis and restaurant recommendations, are estimates and may vary with ingredients, preparation, customizations, and portion size. Workout demonstrations are not individualized medical or coaching advice. Choose activities and equipment appropriate for you, stop if you feel pain, and consult a qualified professional about health concerns.</Text>
    <TouchableOpacity accessibilityRole="link" onPress={() => void open('https://www.spicestrong.app/terms.html')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: 17 }}>Terms of Use ↗</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="link" onPress={() => router.push('/auth/content-terms')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: 17 }}>Third-Party Content Terms →</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="link" onPress={() => void open('https://www.spicestrong.app/privacy.html')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: 17 }}>Privacy Policy ↗</Text></TouchableOpacity>
    <View style={{ flex: 1 }} />
    <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => setChecked(value => !value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}><Ionicons name={checked ? 'checkbox' : 'square-outline'} size={28} color={accent} /><Text style={{ flex: 1, color: ink, lineHeight: 22 }}>I agree to the Terms of Use and Third-Party Content Terms, and acknowledge the Privacy Policy.</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" disabled={!checked || busy} onPress={() => void accept()} style={{ backgroundColor: accent, opacity: checked && !busy ? 1 : 0.45, borderRadius: 16, padding: 18, alignItems: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>{busy ? 'Saving…' : 'Agree & Continue'}</Text></TouchableOpacity>
  </ScrollView>;
}
