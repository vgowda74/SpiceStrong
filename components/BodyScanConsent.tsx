import { Typography } from '@/src/theme/typography';
import React, { useState } from 'react';
import { Alert, Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/theme/AppTheme';
import { getBodyScanPrivacy } from '@/src/privacy/bodyScanPrivacy';

export function BodyScanConsent({ onAccept, onDecline, onViewHistory, flowName, automaticAnalysis = false }: {
  onAccept: () => void;
  onDecline: () => void;
  onViewHistory?: () => void;
  flowName?: string;
  automaticAnalysis?: boolean;
}) {
  const [checked, setChecked] = useState(false);
  const privacy = getBodyScanPrivacy(automaticAnalysis);
  const { theme } = useAppTheme(); const insets = useSafeAreaInsets(); const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8'; const accent = light ? '#1664D9' : '#A94724';
  return <ScrollView style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0D0B09' }} contentContainerStyle={{ padding: 24, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24, gap: 20 }}>
    <Text accessibilityRole="header" style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 27, fontWeight: '700' }}>{flowName ? `Before ${flowName}` : 'Before your body scan'}</Text>
    {onViewHistory && <TouchableOpacity accessibilityRole="button" accessibilityLabel="View scan history" onPress={onViewHistory}
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 14,
        borderRadius: 16, borderWidth: 1, borderColor: light ? '#D7E0EC' : '#49382D' }}>
      <Ionicons name="time-outline" size={22} color={light ? '#1664D9' : '#E8A87C'} />
      <Text style={{ fontFamily: Typography.fontFamily, color: light ? '#1664D9' : '#E8A87C', fontSize: Typography.body, fontWeight: '700' }}>View scan history</Text>
    </TouchableOpacity>}
    {[['Photo storage', privacy.storage], ['AI processing', privacy.processing], ['Provider retention', privacy.retention], ['Your choice', privacy.choice]].map(([heading, body]) => <View key={heading} style={{ gap: 8 }}><Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 17, fontWeight: '700' }}>{heading}</Text><Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 15, lineHeight: 23 }}>{body}</Text></View>)}
    <TouchableOpacity accessibilityRole="link" accessibilityLabel={privacy.providerPolicyLabel} onPress={() => { void Linking.openURL(privacy.providerPolicy).catch(() => Alert.alert('Could not open policy', 'Please try again.')); }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: light ? '#1664D9' : '#E8A87C', fontWeight: '700' }}>{privacy.providerPolicyLabel} ↗</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => setChecked(value => !value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}><Ionicons name={checked ? 'checkbox' : 'square-outline'} size={28} color={light ? '#1664D9' : '#E8A87C'} /><Text style={{ flex: 1, color: ink, lineHeight: 22 }}>I understand the photo processing and retention terms and consent to AI body-scan analysis.</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !checked }} disabled={!checked} onPress={() => { if (checked) onAccept(); }} style={{ minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: accent, opacity: checked ? 1 : 0.45 }}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>Accept & Continue</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" onPress={onDecline} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16, borderWidth: 1, borderColor: light ? '#D7E0EC' : '#49382D' }}><Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, fontWeight: '700' }}>Decline & Leave</Text></TouchableOpacity>
  </ScrollView>;
}
