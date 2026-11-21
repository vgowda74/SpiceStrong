import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BodyMeasurementsPanel } from '@/components/BodyMeasurementsPanel';
import { HomeButton } from '@/components/HomeButton';
import { useAuth } from '@/src/auth/AuthProvider';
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
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const s = useThemedStyles(workoutStyles);
  const color = useAppThemeColor();
  const [profile, setProfile] = useState<FitnessProfile | null>(null);
  const [history, setHistory] = useState<BodyStatsEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextProfile, nextHistory] = await Promise.all([getFitnessProfile(), getBodyStatsHistory(owner)]);
      setProfile(nextProfile);
      setHistory(nextHistory.sort((a, b) => b.timestamp - a.timestamp));
    } catch (error) {
      Alert.alert('Could not load measurements', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [owner]);

  useEffect(() => { void load(); }, [load]);

  const completeCheckIn = async () => {
    if (saving) return;
    setSaving(true);
    try {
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
      await saveWeeklyBodyCheckIn(entry, owner);
      Alert.alert('Check-in saved', 'Your weekly body check-in is complete.', [{ text: 'Done', onPress: () => router.back() }]);
    } catch (error) {
      Alert.alert('Could not save check-in', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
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
      {loading ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={color('#E85D26')} /></View> : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 28 }} showsVerticalScrollIndicator={false}>
          <Text style={{ color: color('rgba(255,255,255,0.72)'), fontSize: 14, lineHeight: 20, marginBottom: 14 }}>
            Record your weight, body fat, and tape measurements. Your entries build one shared history in Progress.
          </Text>
          <BodyMeasurementsPanel profile={profile} history={history} onSaved={entry => setHistory(current => [entry, ...current.filter(item => item.timestamp !== entry.timestamp)])} />
          {!profileMode && <TouchableOpacity accessibilityRole="button" onPress={completeCheckIn} disabled={saving} style={{ minHeight: 54, borderRadius: 14, backgroundColor: color('#E85D26'), alignItems: 'center', justifyContent: 'center', marginTop: 18, opacity: saving ? 0.7 : 1 }}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>Complete weekly check-in</Text>}
          </TouchableOpacity>}
        </ScrollView>
      )}
    </View>
  );
}
