import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { Linking, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/theme/AppTheme';

type Pose = 'front' | 'side';
const samples = [
  {
    id: 'front', pose: 'front' as Pose, title: 'Front view · Full body visible',
    image: require('@/assets/images/body-scan-samples/standing-3.jpg'),
    alt: 'Real front-facing full-body photograph of an adult in fitted red exercise clothing, with head and feet visible.',
    tip: 'Face the camera, stand naturally, and keep both feet visible. Leave a little space between your arms and your body.',
    credit: 'Tadasana Yoga-Asana Nina-Mel · Kennguru · CC BY 3.0',
    source: 'https://commons.wikimedia.org/wiki/File:Tadasana_Yoga-Asana_Nina-Mel.jpg',
    license: 'https://creativecommons.org/licenses/by/3.0/',
    mistake: false,
  },
  {
    id: 'side', pose: 'side' as Pose, title: 'Side view · Turn a full 90°',
    image: require('@/assets/images/body-scan-samples/standing-1.jpg'),
    alt: 'Real full-body side-profile photograph of an adult in fitted white exercise clothing, with head and feet visible.',
    tip: 'Turn either side toward the camera. Keep your head facing the same direction as your body, with your shoulders relaxed and arms down.',
    credit: 'Mr-yoga-mountain-pose-1 · Mr. Yoga · CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:Mr-yoga-mountain-pose-1.jpg',
    license: 'https://creativecommons.org/licenses/by-sa/4.0/',
    mistake: false,
  },
  {
    id: 'angled', pose: 'side' as Pose, title: 'Common mistake · Twisting toward the camera',
    image: require('@/assets/images/body-scan-samples/standing-2.jpg'),
    alt: 'Real standing photograph of an adult wearing white shorts, showing the torso slightly turned toward the camera rather than a full side profile.',
    tip: 'This torso is slightly angled toward the camera. For your side photo, turn fully sideways so your shoulders and hips line up. Do not twist or flex.',
    credit: 'Mr-yoga-mountain-pose-2 · Mr. Yoga · CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:Mr-yoga-mountain-pose-2.jpg',
    license: 'https://creativecommons.org/licenses/by-sa/4.0/',
    mistake: true,
  },
];

export function BodyScanSamplesModal({ visible, initialPose, onClose }: { visible: boolean; initialPose: Pose; onClose: () => void }) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [pose, setPose] = useState<Pose>(initialPose);
  const [showCredits, setShowCredits] = useState(false);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  useEffect(() => { if (visible) { setPose(initialPose); setShowCredits(false); } }, [visible, initialPose]);
  const light = theme === 'performance';
  const color = { background: light ? '#FFFFFF' : '#0D0B09', card: light ? '#F3F6FA' : '#1D1814', text: light ? '#172334' : '#F8F1E8', secondary: light ? '#46566B' : '#D8C8B8', accent: light ? '#1664D9' : '#8F3A1F', border: light ? '#D7E0EC' : '#49382D' };
  const openCredit = (url: string) => { void Linking.openURL(url).catch(() => {}); };
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
    <View style={{ flex: 1, backgroundColor: color.background, paddingTop: insets.top + 12, paddingBottom: insets.bottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12, marginBottom: 16 }}>
        <Text accessibilityRole="header" style={{ fontFamily: Typography.fontFamily, flex: 1, fontSize: 26, fontWeight: '700', color: color.text }}>Sample Pics</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close sample photos" onPress={onClose} style={{ minHeight: 44, minWidth: 60, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: color.accent, fontWeight: '700', fontSize: Typography.body }}>Done</Text></TouchableOpacity>
      </View>
      <View style={{ flexDirection: 'row', paddingHorizontal: 20, gap: 10, marginBottom: 12 }}>
        {(['front', 'side'] as Pose[]).map(value => <TouchableOpacity key={value} accessibilityRole="tab" accessibilityState={{ selected: pose === value }} onPress={() => setPose(value)}
          style={{ flex: 1, minHeight: 46, padding: 12, borderRadius: 14, alignItems: 'center', backgroundColor: pose === value ? color.accent : color.card }}>
          <Text style={{ fontFamily: Typography.fontFamily, fontWeight: '700', color: pose === value ? '#FFFFFF' : color.text }}>{value === 'front' ? 'Front View' : 'Side View'}</Text>
        </TouchableOpacity>)}
      </View>
      <ScrollView key={pose} contentContainerStyle={{ padding: 20, paddingTop: 4, gap: 18, paddingBottom: 28 }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.label, lineHeight: 21 }}>Use these real photos to understand the camera angle and framing. You do not need to match the person’s body or clothing.</Text>
        {samples.filter(sample => sample.pose === pose).map(sample => <View key={sample.id} style={{ borderWidth: 1, borderColor: color.border, backgroundColor: color.card, borderRadius: 18, overflow: 'hidden' }}>
          <View style={{ padding: 14, gap: 6 }}>
            <Text style={{ fontFamily: Typography.fontFamily, color: sample.mistake ? (light ? '#8A4B00' : '#FFD18A') : color.accent, fontSize: Typography.body, lineHeight: 22, fontWeight: '700' }}>{sample.title}</Text>
            <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.label, lineHeight: 21 }}>{sample.tip}</Text>
          </View>
          {failed[sample.id] ? <Text style={{ color: color.text, padding: 20 }}>Photo unavailable. Follow the pose instructions above.</Text>
            : <Image source={sample.image} accessibilityLabel={sample.alt} accessible contentFit="contain" style={{ width: '100%', height: 360, backgroundColor: '#FFFFFF' }} onError={() => setFailed(current => ({ ...current, [sample.id]: true }))} />}
        </View>)}
        <View style={{ backgroundColor: color.card, padding: 16, borderRadius: 16, gap: 6 }}>
          <Text style={{ fontFamily: Typography.fontFamily, color: color.text, fontWeight: '700', fontSize: 15 }}>Before you take your photo</Text>
          <Text style={{ color: color.secondary, lineHeight: 22 }}>✓ Head and feet inside the frame{ '\n' }✓ Even lighting and a clear background{ '\n' }✓ Comfortable, fitted clothing{ '\n' }✓ Relaxed posture—no flexing</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showCredits }} onPress={() => setShowCredits(value => !value)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ fontFamily: Typography.fontFamily, color: color.accent, fontWeight: '700' }}>{showCredits ? 'Hide' : 'Show'} Photo Credits</Text></TouchableOpacity>
        {showCredits && <View style={{ gap: 12 }}>
          <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.caption, lineHeight: 18 }}>Reference photos via Wikimedia Commons, reproduced without further edits. Pose references only; no endorsement is implied.</Text>
          {samples.map(sample => <View key={sample.id} style={{ gap: 4 }}>
            <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.caption }}>{sample.credit}</Text>
            <View style={{ flexDirection: 'row', gap: 20 }}>
              <TouchableOpacity accessibilityRole="link" onPress={() => openCredit(sample.source)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: color.accent }}>Photo source</Text></TouchableOpacity>
              <TouchableOpacity accessibilityRole="link" onPress={() => openCredit(sample.license)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: color.accent }}>License</Text></TouchableOpacity>
            </View>
          </View>)}
        </View>}
      </ScrollView>
    </View>
  </Modal>;
}
