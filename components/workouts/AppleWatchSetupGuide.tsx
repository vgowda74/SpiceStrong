import React, { useEffect, useRef, useState } from 'react';
import { Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { WorkoutButton } from './WorkoutUi';
import { WorkoutIconButton } from './WorkoutIconButton';

const WATCH_GUIDE = 'https://support.apple.com/en-us/109023';
const TESTFLIGHT_GUIDE = 'https://testflight.apple.com';

/** Instructions only: installation and permission prompts remain user actions. */
export function AppleWatchSetupGuide({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const s = useThemedStyles(styles); const color = useAppThemeColor();
  const insets = useSafeAreaInsets(); const { height } = useWindowDimensions();
  const [testing, setTesting] = useState(false); const [error, setError] = useState(''); const [opening, setOpening] = useState(false);
  const mounted = useRef(true); const revision = useRef(0); const openingLock = useRef(false); const isVisible = useRef(visible);
  isVisible.current = visible;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; revision.current += 1; };
  }, []);
  useEffect(() => {
    revision.current += 1; openingLock.current = false; setOpening(false); setError('');
    if (visible) setTesting(false);
  }, [visible]);
  const openGuide = async (url: typeof WATCH_GUIDE | typeof TESTFLIGHT_GUIDE) => {
    if (!visible || openingLock.current) return;
    openingLock.current = true; setOpening(true); setError(''); const current = revision.current;
    try { await Linking.openURL(url); }
    catch {
      if (mounted.current && isVisible.current && revision.current === current) setError('Could not open the official guide. Please try again.');
    } finally {
      if (mounted.current && revision.current === current) { openingLock.current = false; setOpening(false); }
    }
  };

  return <Modal visible={visible} transparent animationType="fade" presentationStyle="overFullScreen" onRequestClose={onClose}>
    <View style={[s.backdrop, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <View accessibilityViewIsModal style={[s.dialog, { maxHeight: Math.min(600, Math.max(160, height - insets.top - insets.bottom - 24)) }]}>
        <View style={s.header}>
          <View style={s.heading}><Ionicons name="watch-outline" size={22} color={color(Colors.text)} /><Text accessibilityRole="header" style={s.title}>Apple Watch setup</Text></View>
          <WorkoutIconButton icon="close" label="Close Apple Watch setup" onPress={onClose} />
        </View>
        <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <Step number={1} title="Pair your Watch" description="Pair Apple Watch with your iPhone, then keep them nearby." />
          <Step number={2} title="Install from the Watch app" description="On iPhone, open Watch → My Watch → Apps. Under Available Apps, tap Install next to SpiceStrong." />
          <Step number={3} title="Open SpiceStrong on Watch" description="Start a workout in My Workout on your iPhone. Allow the Health permissions shown on your Watch to track heart rate and workouts." />
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: testing }}
            onPress={() => setTesting(value => !value)} style={s.testingToggle}>
            <Text style={s.sectionTitle}>Testing with TestFlight?</Text>
            <Ionicons name={testing ? 'chevron-up' : 'chevron-down'} size={17} color={color(Colors.textSecondary)} />
          </TouchableOpacity>
          {testing && <View style={s.testingContent}>
            <Text style={s.body}>Install SpiceStrong on iPhone first. In TestFlight, open SpiceStrong → App Details in the Information section. Tap the Watch Install or Update button when available.</Text>
            <TouchableOpacity accessibilityRole="link" accessibilityLabel="Open the official TestFlight guide" disabled={opening}
              onPress={() => void openGuide(TESTFLIGHT_GUIDE)} style={[s.link, opening && s.disabled]}>
              <Text style={s.linkLabel}>TestFlight guide</Text><Ionicons name="open-outline" size={16} color={color(Colors.text)} />
            </TouchableOpacity>
          </View>}
          <View style={s.note}>
            <Text style={s.sectionTitle}>SpiceStrong not listed?</Text>
            <Text style={s.body}>Your iPhone version of SpiceStrong must include Apple Watch support. If it is missing, install a compatible update when available, then check again.</Text>
          </View>
          <TouchableOpacity accessibilityRole="link" accessibilityLabel="Open Apple's official Watch app installation guide" disabled={opening}
            onPress={() => void openGuide(WATCH_GUIDE)} style={[s.link, opening && s.disabled]}>
            <Text style={s.linkLabel}>Apple Watch guide</Text><Ionicons name="open-outline" size={16} color={color(Colors.text)} />
          </TouchableOpacity>
          {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        </ScrollView>
        <View style={s.footer}><WorkoutButton title="Close" primary onPress={onClose} /></View>
      </View>
    </View>
  </Modal>;
}

function Step({ number, title, description }: { number: number; title: string; description: string }) {
  const s = useThemedStyles(styles);
  return <View style={s.step}>
    <View accessible={false} style={s.stepNumber}><Text style={s.number}>{number}</Text></View>
    <View style={s.stepText}><Text style={s.sectionTitle}>{title}</Text><Text style={s.body}>{description}</Text></View>
  </View>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  dialog: { width: '100%', maxWidth: 440, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface, overflow: 'hidden' },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between', padding: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  heading: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 18, fontWeight: '700', flexShrink: 1 },
  scroll: { flexShrink: 1 }, content: { padding: 16, gap: 16 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stepNumber: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceLight },
  number: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '700' },
  stepText: { flex: 1, minWidth: 0, gap: 4 },
  sectionTitle: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 14, lineHeight: 20, fontWeight: '600', flexShrink: 1 },
  body: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  testingToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  testingContent: { gap: 8 }, note: { gap: 4, padding: 10, borderRadius: 10, backgroundColor: Colors.surfaceLight },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 10 },
  linkLabel: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, fontWeight: '600' },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 12, lineHeight: 18 },
  footer: { padding: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  disabled: { opacity: 0.5 },
});
