import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BodyMeasurementsPanel } from '@/components/BodyMeasurementsPanel';
import { HomeButton } from '@/components/HomeButton';
import { useAuth } from '@/src/auth/AuthProvider';
import { assertAccount } from '@/services/accountData';
import { captureProgressPhoto } from '@/services/progressPhotoService';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { getBodyStatsHistory, getFitnessProfile, saveWeeklyBodyCheckIn, type BodyStatsEntry, type FitnessProfile } from '@/services/fitnessProfileService';
import { workoutStyles } from '@/components/workouts/WorkoutUi';

const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const currentWeekStart = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - date.getDay());
  return dateKey(date);
};

export default function BodyCheckInScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const profileMode = mode === 'profile';
  const { session } = useAuth();
  const owner = session?.user.id;
  const focused = useIsFocused();
  const currentScreen = useRef({ mounted: true, owner, focused, visit: 0 });
  if (currentScreen.current.owner !== owner || currentScreen.current.focused !== focused) currentScreen.current.visit += 1;
  currentScreen.current.owner = owner; currentScreen.current.focused = focused;
  const saveLock = useRef(false);
  const photoLaunchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = (expectedOwner: string, expectedVisit: number) => currentScreen.current.mounted && currentScreen.current.focused
    && currentScreen.current.owner === expectedOwner && currentScreen.current.visit === expectedVisit;
  const loadRevision = useRef(0);
  useEffect(() => {
    currentScreen.current.mounted = true;
    return () => {
      currentScreen.current.mounted = false;
      loadRevision.current += 1;
      if (photoLaunchTimer.current) clearTimeout(photoLaunchTimer.current);
    };
  }, []);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const s = useThemedStyles(workoutStyles);
  const color = useAppThemeColor();
  const [profile, setProfile] = useState<FitnessProfile | null>(null);
  const [history, setHistory] = useState<BodyStatsEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadedOwner, setLoadedOwner] = useState<string | null>(null);

  const load = useCallback(async () => {
    const expectedOwner = owner;
    const expectedVisit = currentScreen.current.visit;
    const revision = ++loadRevision.current;
    const activeLoad = () => currentScreen.current.mounted && currentScreen.current.focused
      && currentScreen.current.owner === expectedOwner && currentScreen.current.visit === expectedVisit
      && loadRevision.current === revision;
    setLoading(true);
    setLoadedOwner(null);
    setProfile(null);
    setHistory([]);
    if (!expectedOwner || !focused) { setLoading(false); return; }
    try {
      const [nextProfile, nextHistory] = await Promise.all([getFitnessProfile(expectedOwner), getBodyStatsHistory(expectedOwner)]);
      await assertAccount(expectedOwner);
      if (!activeLoad()) return;
      setProfile(nextProfile);
      setHistory(nextHistory.sort((a, b) => b.timestamp - a.timestamp));
      setLoadedOwner(expectedOwner);
    } catch (error) {
      if (activeLoad()) Alert.alert('Could not load measurements', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      if (activeLoad()) setLoading(false);
    }
  }, [owner, focused]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (photoLaunchTimer.current) clearTimeout(photoLaunchTimer.current);
    photoLaunchTimer.current = null;
  }, [owner, focused]);

  const takeCheckInPhoto = async (expectedOwner: string, expectedVisit: number) => {
    if (!current(expectedOwner, expectedVisit)) return;
    try {
      await captureProgressPhoto(expectedOwner, 'camera', () => current(expectedOwner, expectedVisit), { allowAdditionalThisWeek: true });
      if (current(expectedOwner, expectedVisit)) router.back();
    } catch (error) {
      if (current(expectedOwner, expectedVisit)) Alert.alert('Check-in saved', error instanceof Error ? error.message : 'The photo could not be added. Your measurements are already saved.', [
        { text: 'Done', onPress: () => { if (current(expectedOwner, expectedVisit)) router.back(); } },
      ]);
    }
  };

  const completeCheckIn = async () => {
    if (saveLock.current) return;
    const expectedOwner = owner;
    const expectedVisit = currentScreen.current.visit;
    if (!expectedOwner) { Alert.alert('Sign in needed', 'Sign in to save your check-in.'); return; }
    if (!current(expectedOwner, expectedVisit) || loadedOwner !== expectedOwner || loading) return;
    saveLock.current = true;
    setSaving(true);
    try {
      await assertAccount(expectedOwner);
      if (!current(expectedOwner, expectedVisit)) return;
      const latest = [...history].sort((a, b) => b.timestamp - a.timestamp);
      const latestValue = (field: keyof BodyStatsEntry) => latest.find(entry => typeof entry[field] === 'number')?.[field] as number | undefined;
      const weightKg = latestValue('weightKg') || profile?.weightKg || 0;
      const bodyFatPercent = latestValue('bodyFatPercent') ?? profile?.bodyFatPercent;
      const date = dateKey(new Date());
      const entry: BodyStatsEntry = {
        date,
        weekOf: currentWeekStart(),
        weightKg,
        bodyFatPercent,
        waistCm: latestValue('waistCm') ?? profile?.waistCm,
        neckCm: latestValue('neckCm') ?? profile?.neckCm,
        shouldersCm: latestValue('shouldersCm'),
        abdomenCm: latestValue('abdomenCm'),
        hipCm: latestValue('hipCm') ?? profile?.hipCm,
        chestCm: latestValue('chestCm'),
        upperArmCm: latestValue('upperArmCm'),
        forearmCm: latestValue('forearmCm'),
        thighCm: latestValue('thighCm'),
        calfCm: latestValue('calfCm'),
        timestamp: Date.now(),
      };
      await saveWeeklyBodyCheckIn(entry, expectedOwner);
      await assertAccount(expectedOwner);
      if (!current(expectedOwner, expectedVisit)) return;
      Alert.alert('Check-in saved', 'Would you like to add a photo for your before-and-after comparison?', [
        { text: 'Not now', style: 'cancel', onPress: () => { if (current(expectedOwner, expectedVisit)) router.back(); } },
        { text: 'Take photo', onPress: () => {
          photoLaunchTimer.current = setTimeout(() => { void takeCheckInPhoto(expectedOwner, expectedVisit); }, 350);
        } },
      ], { cancelable: false });
    } catch (error) {
      if (current(expectedOwner, expectedVisit)) Alert.alert('Could not save check-in', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      saveLock.current = false;
      if (currentScreen.current.mounted) setSaving(false);
    }
  };

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <HomeButton />
        <Text style={s.title}>{profileMode ? 'Body Measurements' : 'Weekly Body Check-in'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()}>
          <Ionicons name="close" size={25} color={color('#FFFFFF')} />
        </TouchableOpacity>
      </View>
      {loading || !owner || loadedOwner !== owner ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        {loading ? <ActivityIndicator color={color('#E85D26')} /> : !owner ? <Text style={{ color: color('rgba(255,255,255,0.72)') }}>Sign in to view your measurements.</Text> : <TouchableOpacity accessibilityRole="button" onPress={() => void load()}><Text style={{ color: color('#E85D26'), fontWeight: '700' }}>Retry loading measurements</Text></TouchableOpacity>}
      </View> : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 28 }} showsVerticalScrollIndicator={false}>
          <Text style={{ color: color('rgba(255,255,255,0.72)'), fontSize: 14, lineHeight: 20, marginBottom: 14 }}>
            Record your weight, body fat, and tape measurements. Your entries build one shared history in Progress.
          </Text>
          <BodyMeasurementsPanel key={owner ?? 'signed-out'} profile={profile} history={history} offerPhotoAfterSave={profileMode}
            onSaved={entry => setHistory(current => [entry, ...current.filter(item => item.timestamp !== entry.timestamp)])} />
          {!profileMode && <TouchableOpacity accessibilityRole="button" onPress={completeCheckIn} disabled={saving} style={{ minHeight: 54, borderRadius: 14, backgroundColor: color('#E85D26'), alignItems: 'center', justifyContent: 'center', marginTop: 18, opacity: saving ? 0.7 : 1 }}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>Complete weekly check-in</Text>}
          </TouchableOpacity>}
        </ScrollView>
      )}
    </View>
  );
}
