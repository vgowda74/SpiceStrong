import { LIGHT_SCREEN_BACKGROUND } from '@/src/theme/screenBackground';
import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { MainBrandHeader } from '@/components/MainBrandHeader';
import { FeatureTile } from '@/components/FeatureTile';
import { HOME_FEATURES } from '@/src/data/homeFeatures';
import { getDietaryFeatureImage } from '@/src/data/dietaryArtwork';
import { useDietaryArtwork } from '@/hooks/useDietaryArtwork';
import { useAppTheme } from '@/src/theme/AppTheme';
import { logScreenView } from '@/services/firebaseAnalytics';
import { TodayOverview } from '@/components/TodayOverview';
import { cardAccent } from '@/src/theme/cardDepth';

const PROFILE_OPTIONS = [
  { title: 'Fitness Goals', icon: 'body-outline', route: '/screens/FitnessProfileScreen' },
  { title: 'Progress Report', icon: 'stats-chart-outline', route: '/screens/ProgressReportScreen' },
  { title: 'Dietary Choices', icon: 'leaf-outline', route: '/screens/DietaryRestrictionsScreen' },
  { title: 'App Preferences', icon: 'settings-outline', route: '/screens/PreferencesScreen' },
] as const;

export default function HomeHubScreen() {
  const router = useRouter();
  const artworkDiet = useDietaryArtwork();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#332015' : '#F8F1E8';
  const background = light ? LIGHT_SCREEN_BACKGROUND : '#0D0B09';
  const card = light ? '#FFFCF7' : '#201811';
  const border = light ? '#E9D8C6' : '#58402C';
  const [profileOpen, setProfileOpen] = useState(false);
  const [gridHeight, setGridHeight] = useState<number | null>(null);
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const contentWidth = Math.min(width, 720);
  const tileWidth = (contentWidth - 52) / 2;
  // Four rows, three 12px gaps, and 22px total grid padding.
  const availableGridHeight = gridHeight ?? height - insets.top - insets.bottom - 88;
  const tileHeight = Math.max(fontScale > 1.25 ? 170 : 118, Math.min(tileWidth * 1.05, (availableGridHeight - 58) / 4));
  useEffect(() => { logScreenView('HomeHubScreen'); }, []);
  return <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: background }]}>
    <View style={[styles.header, { width: contentWidth }]}>
      <MainBrandHeader />
    </View>
    <ScrollView style={{ flex: 1, width: contentWidth }} onLayout={event => setGridHeight(event.nativeEvent.layout.height)}
      contentContainerStyle={[styles.grid, { width: contentWidth }]} showsVerticalScrollIndicator={false}>
      <View style={{ width: '100%' }}><TodayOverview /></View>
      {HOME_FEATURES.map(feature => <FeatureTile key={feature.id} title={feature.title} image={getDietaryFeatureImage(feature.id, feature.image, artworkDiet)}
        accent={cardAccent(theme)} preview={feature.id === 'scan-label'}
        screenImage={feature.id === 'tracker' ? require('@/assets/images/home-hub/cal-tracker-screen.png') : undefined}
        width={tileWidth} height={tileHeight} onPress={() => {
          if (feature.route) router.push(feature.route);
          else setProfileOpen(true);
        }} />)}
    </ScrollView>
    <Modal visible={profileOpen} transparent animationType="fade" onRequestClose={() => setProfileOpen(false)}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close My Profile" onPress={() => setProfileOpen(false)} />
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: card, borderColor: border }]}>
          <View style={styles.dialogHeader}>
            <Text accessibilityRole="header" style={[styles.dialogTitle, { color: ink }]}>My Profile</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close My Profile" onPress={() => setProfileOpen(false)} style={styles.close}>
              <Ionicons name="close" size={25} color={ink} />
            </TouchableOpacity>
          </View>
          {PROFILE_OPTIONS.map(option => <TouchableOpacity key={option.title} accessibilityRole="button"
            onPress={() => { setProfileOpen(false); router.push(option.route); }} style={[styles.profileOption, { borderTopColor: border }]}>
            <Ionicons name={option.icon} size={23} color="#A94724" />
            <Text style={[styles.optionText, { color: ink }]}>{option.title}</Text>
            <Ionicons name="chevron-forward" size={18} color={ink} />
          </TouchableOpacity>)}
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center' }, header: { justifyContent: 'center', paddingTop: 4, paddingBottom: 0, minHeight: 58 },
  grid: { paddingHorizontal: 20, paddingTop: 0, paddingBottom: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  modalRoot: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }, backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,12,6,0.5)' },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 6, borderWidth: 1, paddingHorizontal: 20, paddingBottom: 10 },
  dialogHeader: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingBottom: 8 },
  dialogTitle: { flex: 1, fontSize: Typography.pageTitle, fontWeight: '700', fontFamily: Typography.fontFamily }, close: { padding: 10 },
  profileOption: { minHeight: 62, paddingVertical: 16, borderTopWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }, optionText: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 17, fontWeight: '700' },
});
