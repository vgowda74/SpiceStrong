import { Typography } from '@/src/theme/typography';
import React, { useCallback, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAppTheme } from '@/src/theme/AppTheme';
import { connectHealthCalories, disconnectHealthCalories, healthCaloriesEnabled, healthProvider } from '@/services/healthCaloriesService';
import { connectDailySteps, dailyStepsEnabled, disconnectDailySteps, readDailySteps } from '@/services/dailyStepsService';
import { connectDailySleep, dailySleepEnabled, disconnectDailySleep, readDailySleep } from '@/services/dailySleepService';
import { trackerDateKey } from '@/services/mealPlanService';

export default function HealthConnectionScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const accent = light ? '#1664D9' : '#8F3A1F';
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [stepsEnabled, setStepsEnabled] = useState(false);
  const [stepStatus, setStepStatus] = useState('');
  const [sleepEnabled, setSleepEnabled] = useState(false);
  const [sleepStatus, setSleepStatus] = useState('');
  useFocusEffect(useCallback(() => {
    Promise.all([healthCaloriesEnabled(), dailyStepsEnabled(), dailySleepEnabled()]).then(([calories, steps, sleep]) => { setEnabled(calories); setStepsEnabled(steps); setSleepEnabled(sleep); setReady(true); })
      .catch(() => Alert.alert('Could not load connection', 'Please reopen this screen.'));
  }, []));
  const toggle = async () => {
    if (busy || !ready) return;
    setBusy(true);
    try {
      if (enabled) { await disconnectHealthCalories(); setEnabled(false); }
      else {
        await connectHealthCalories(); setEnabled(true);
        Alert.alert('Health connection requested', Platform.OS === 'ios' ? 'If you allowed Active Energy access, Cal Tracker can display your available data. Apple does not tell apps whether read access was denied.' : 'Cal Tracker will display available active calories burned for the selected day.');
      }
    } catch (error) { Alert.alert('Could not connect', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  const toggleSteps = async () => {
    if (busy || !ready) return;
    setBusy(true);
    try {
      if (stepsEnabled) {
        await disconnectDailySteps();
        setStepsEnabled(false);
        setStepStatus('Steps disconnected in SpiceStrong. Apple Health permission is unchanged.');
      } else {
        await connectDailySteps();
        setStepsEnabled(true);
        const result = await readDailySteps();
        setStepStatus(result.status === 'ready' ? `${result.count.toLocaleString()} steps today` : result.status === 'no_data' ? `Steps connected. No step data is available yet in ${healthProvider}.` : `Steps connected. Check ${healthProvider} access if data is missing.`);
      }
    } catch (error) {
      setStepStatus(error instanceof Error ? error.message : 'Could not update steps connection.');
    } finally { setBusy(false); }
  };
  const toggleSleep = async () => {
    if (busy || !ready) return;
    setBusy(true);
    try {
      if (sleepEnabled) {
        await disconnectDailySleep();
        setSleepEnabled(false);
        setSleepStatus('Sleep disconnected in SpiceStrong. Apple Health permission is unchanged.');
      } else {
        await connectDailySleep();
        setSleepEnabled(true);
        const result = await readDailySleep(trackerDateKey(new Date()));
        setSleepStatus(result.status === 'ready' ? `${Math.floor(result.minutes / 60)} hr ${result.minutes % 60} min` : result.status === 'no_data' ? `Sleep connected. No sleep data is available yet in ${healthProvider}.` : result.status === 'unavailable' ? Platform.OS === 'ios' ? 'Sleep requires an updated app build.' : 'Health Connect is unavailable.' : `Sleep connected. Check ${healthProvider} access if data is missing.`);
      }
    } catch (error) {
      setSleepStatus(error instanceof Error ? error.message : 'Could not update sleep connection.');
    } finally { setBusy(false); }
  };
  return <SafeAreaView style={{ flex: 1, backgroundColor: light ? '#FFFFFF' : '#0F0F0F' }}>
    <ScrollView contentContainerStyle={{ padding: 22, gap: 22 }}>
      <TouchableOpacity accessibilityRole="button" onPress={() => router.back()}><Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.sectionTitle }}>← Back</Text></TouchableOpacity>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 28, fontWeight: '700' }}>{healthProvider}</Text>
      {Platform.OS === 'ios' && <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Apple Health integration · HealthKit</Text>}
      {Platform.OS === 'ios' && <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 24 }}>Connect the Apple Health data you choose to share: active calories for Cal Tracker, steps for Home, and sleep duration. Each is optional and requests read access only. SpiceStrong does not write data to Apple Health.</Text>}
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Active calories</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 24 }}>Read active calories burned for the date selected in Cal Tracker. Your fitness app or wearable must sync this data to {healthProvider} first.</Text>
      <Text style={{ color: ink, opacity: 0.75, lineHeight: 23 }}>Connecting saves the daily active-calorie totals you view to your SpiceStrong account so you can see them after signing in again. Your food targets stay separate.</Text>
      <TouchableOpacity accessibilityRole="button" disabled={!ready || busy} onPress={() => { void toggle(); }} style={{ padding: 17, borderRadius: 16, backgroundColor: accent, opacity: busy || !ready ? 0.6 : 1 }}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', textAlign: 'center', fontWeight: '700', fontSize: 17 }}>{busy ? 'Updating…' : enabled ? 'Disconnect active calories' : 'Connect active calories'}</Text></TouchableOpacity>
      <View style={{ gap: 10 }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Steps</Text>
        <TouchableOpacity accessibilityRole="button" disabled={busy || !ready} onPress={() => { void toggleSteps(); }} style={{ padding: 17, borderRadius: 16, backgroundColor: accent, opacity: busy || !ready ? 0.6 : 1 }}>
          <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', textAlign: 'center', fontWeight: '700' }}>{busy ? 'Updating…' : stepsEnabled ? 'Disconnect steps' : 'Connect steps'}</Text>
        </TouchableOpacity>
        {!!stepStatus && <Text style={{ fontFamily: Typography.fontFamily, color: ink }}>{stepStatus}</Text>}
      </View>
      <View style={{ gap: 10 }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Sleep</Text>
        <TouchableOpacity accessibilityRole="button" disabled={busy || !ready} onPress={() => { void toggleSleep(); }} style={{ padding: 17, borderRadius: 16, backgroundColor: accent, opacity: busy || !ready ? 0.6 : 1 }}>
          <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', textAlign: 'center', fontWeight: '700' }}>{busy ? 'Updating…' : sleepEnabled ? 'Disconnect sleep' : 'Connect sleep'}</Text>
        </TouchableOpacity>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, opacity: 0.7, lineHeight: 21 }}>{Platform.OS === 'ios' ? 'Your Apple Watch or sleep app must sync sleep to Apple Health first.' : 'Your wearable app must sync sleep to Health Connect first.'} SpiceStrong reads sleep duration on this device and does not save it to your SpiceStrong account.</Text>
        {!!sleepStatus && <Text style={{ fontFamily: Typography.fontFamily, color: ink }}>{sleepStatus}</Text>}
      </View>
      {(enabled || sleepEnabled) && <TouchableOpacity accessibilityRole="button" onPress={() => {
        if (Platform.OS === 'android') void import('react-native-health-connect').then(hc => hc.openHealthConnectSettings()).catch(() => Alert.alert('Settings unavailable', 'Open Health Connect from your phone Settings.'));
        else Alert.alert('Manage Apple Health access', 'Open Apple Health → your profile → Apps → SpiceStrong to review Active Energy, Steps, and Sleep access. Connect each feature here first if it is missing.', [{ text: 'OK' }, { text: 'Open Health', onPress: () => { Linking.openURL('x-apple-health://').catch(() => {}); } }]);
      }}><Text style={{ fontFamily: Typography.fontFamily, color: ink, textAlign: 'center', fontWeight: '700' }}>Manage Health Permissions</Text></TouchableOpacity>}
      <Text style={{ color: ink, opacity: 0.65, lineHeight: 22 }}>Disconnect stops SpiceStrong from reading the selected data in the app. To revoke Apple Health permission too, use {healthProvider} settings. Missing data appears as unavailable, not zero.</Text>
    </ScrollView>
  </SafeAreaView>;
}
