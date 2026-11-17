import { Typography } from '@/src/theme/typography';
import React from 'react';
import { Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/theme/AppTheme';
import { BODY_SCAN_PRIVACY } from '@/src/privacy/bodyScanPrivacy';

export default function ThirdPartyContentTermsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const accent = light ? '#1664D9' : '#E8A87C';
  return <ScrollView style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0D0B09' }} contentContainerStyle={{ padding: 24, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}>
    <TouchableOpacity accessibilityRole="button" onPress={() => router.back()} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: 17 }}>← Back</Text></TouchableOpacity>
    <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 25, fontWeight: '700', marginVertical: 20 }}>Third-Party Content Terms</Text>
    <View style={{ gap: 18 }}>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.sectionTitle, fontWeight: '700' }}>AI body-scan photo processing</Text>
      {[BODY_SCAN_PRIVACY.storage, BODY_SCAN_PRIVACY.processing, BODY_SCAN_PRIVACY.retention, BODY_SCAN_PRIVACY.choice].map(paragraph => <Text key={paragraph} style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>{paragraph}</Text>)}
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(BODY_SCAN_PRIVACY.providerPolicy)} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>Anthropic retention policy ↗</Text></TouchableOpacity>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.sectionTitle, fontWeight: '700' }}>Third-party videos and images</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>These terms supplement the app’s Terms of Use. Workout videos, YouTube thumbnails, creator names, and other third-party materials belong to their respective rights holders. SpiceStrong does not claim ownership of those materials or affiliation with, sponsorship by, or endorsement from their creators.</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>Workout links open the original video on YouTube. Access and viewing are subject to YouTube’s Terms of Service. You agree to comply with those terms when using YouTube through these links.</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>You must not download, copy, reproduce, sell, sublicense, or redistribute third-party videos or images, including YouTube thumbnails, except as authorized by the relevant rights holder, the applicable service terms, or applicable law. Their appearance in SpiceStrong does not grant you a separate license to reuse them.</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>SpiceStrong’s categories, descriptions, and filter labels are editorial information, not creator endorsements or a guarantee that a workout is suitable for you. Video availability and content may change.</Text>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://www.youtube.com/t/terms')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>YouTube Terms of Service ↗</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://policies.google.com/privacy')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>Google Privacy Policy ↗</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://www.spicestrong.app/support.html')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>Contact support about third-party content ↗</Text></TouchableOpacity>
    </View>
  </ScrollView>;
}
