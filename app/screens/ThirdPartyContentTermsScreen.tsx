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
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>These terms supplement the app’s Terms of Use. Workout links and previews may come from YouTube, TikTok, Instagram, Facebook, or other third-party platforms. Videos, thumbnails, creator names, and other materials belong to their respective rights holders. SpiceStrong does not claim ownership of or affiliation with, sponsorship by, or endorsement from those platforms or creators.</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>When you save a video link, SpiceStrong stores the link with your workout in your account. The video stays on its original platform; SpiceStrong does not download or host the video file. Saved links are for your own account and are not published to other users through this feature. Playback may use an embedded player or open the platform’s page, depending on what that platform supports.</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>The platform controls its player, ads, sign-in requirements, data practices, and whether a video remains available. Use of a platform is subject to its terms and privacy policy. When you play or open its content, the platform may receive information as described in its own policies.</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>Do not use SpiceStrong to download, copy, reproduce, sell, sublicense, or redistribute third-party videos or images, except as authorized by the rights holder, the platform’s terms, or applicable law. A link or preview in SpiceStrong does not give you a separate license to reuse the content.</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 25 }}>SpiceStrong’s categories, descriptions, and filter labels are editorial information, not creator endorsements or a guarantee that a workout is suitable for you. Video content and availability may change.</Text>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://www.youtube.com/t/terms')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>YouTube Terms of Service ↗</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://policies.google.com/privacy')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>Google Privacy Policy ↗</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://t.tiktok.com/legal/page/us/terms-of-service/en')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>TikTok Terms of Service ↗</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://t.tiktok.com/legal/page/us/privacy-policy/en')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>TikTok Privacy Policy ↗</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://www.facebook.com/terms.php')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>Meta Terms ↗</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://www.facebook.com/privacy/policy/')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>Meta Privacy Policy ↗</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL('https://www.spicestrong.app/support.html')} style={{ paddingVertical: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: accent, fontSize: Typography.body }}>Contact support about third-party content ↗</Text></TouchableOpacity>
    </View>
  </ScrollView>;
}
