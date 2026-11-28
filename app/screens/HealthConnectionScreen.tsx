import { Typography } from '@/src/theme/typography';
import React, { useCallback, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, Switch, Text, TouchableOpacity, View } from 'react-native';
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
        setStepStatus(`Steps disconnected in SpiceStrong. ${healthProvider} permission is unchanged.`);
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
        setSleepStatus(`Sleep disconnected in SpiceStrong. ${healthProvider} permission is unchanged.`);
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
      {Platform.OS === 'ios' && <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 24 }}>Choose which Apple Health data to share: active calories for Cal Tracker, steps for Home, and sleep duration. These optional phone connections request read access only. The Apple Watch companion requests separate permission when you start a workout to read heart rate and active calories and save workouts and active energy to Apple Health.</Text>}
      {Platform.OS === 'android' && <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, lineHeight: 24 }}>Choose which Health Connect data to share: active calories for Cal Tracker, steps for Home, and sleep duration. These optional connections request read access only. Your wearable app must share the selected data with Health Connect on this device first.</Text>}
      <View style={{ padding: 16, gap: 10, borderRadius: 18, borderWidth: 1, borderColor: light ? '#D7E0EC' : '#392B23', backgroundColor: light ? '#F3F6FA' : '#1D1814' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Calories burned</Text>
          <Text style={{ fontFamily: Typography.fontFamily, color: enabled ? accent : ink, fontSize: Typography.caption, fontWeight: '800' }}>{ready ? enabled ? 'On' : 'Off' : 'Checking'}</Text>
          <Switch accessibilityLabel="Calories burned in Health" disabled={busy || !ready} value={enabled} onValueChange={() => { void toggle(); }} trackColor={{ false: light ? '#B8C4D3' : '#75665A', true: accent }} thumbColor="#FFFFFF" ios_backgroundColor={light ? '#B8C4D3' : '#75665A'} />
        </View>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, opacity: 0.78, lineHeight: 22 }}>Read active calories burned for the date selected in Cal Tracker. Your fitness app or wearable must sync this data to {healthProvider} first.</Text>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, opacity: 0.68, lineHeight: 21 }}>Daily active-calorie totals you view are saved to your SpiceStrong account. Food targets stay separate.</Text>
      </View>
      <View style={{ padding: 16, gap: 10, borderRadius: 18, borderWidth: 1, borderColor: light ? '#D7E0EC' : '#392B23', backgroundColor: light ? '#F3F6FA' : '#1D1814' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Steps</Text>
          <Text style={{ fontFamily: Typography.fontFamily, color: stepsEnabled ? accent : ink, fontSize: Typography.caption, fontWeight: '800' }}>{ready ? stepsEnabled ? 'On' : 'Off' : 'Checking'}</Text>
          <Switch accessibilityLabel="Steps in Health" disabled={busy || !ready} value={stepsEnabled} onValueChange={() => { void toggleSteps(); }} trackColor={{ false: light ? '#B8C4D3' : '#75665A', true: accent }} thumbColor="#FFFFFF" ios_backgroundColor={light ? '#B8C4D3' : '#75665A'} />
        </View>
        {!!stepStatus && <Text style={{ fontFamily: Typography.fontFamily, color: ink }}>{stepStatus}</Text>}
      </View>
      <View style={{ padding: 16, gap: 10, borderRadius: 18, borderWidth: 1, borderColor: light ? '#D7E0EC' : '#392B23', backgroundColor: light ? '#F3F6FA' : '#1D1814' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>Sleep</Text>
          <Text style={{ fontFamily: Typography.fontFamily, color: sleepEnabled ? accent : ink, fontSize: Typography.caption, fontWeight: '800' }}>{ready ? sleepEnabled ? 'On' : 'Off' : 'Checking'}</Text>
          <Switch accessibilityLabel="Sleep in Health" disabled={busy || !ready} value={sleepEnabled} onValueChange={() => { void toggleSleep(); }} trackColor={{ false: light ? '#B8C4D3' : '#75665A', true: accent }} thumbColor="#FFFFFF" ios_backgroundColor={light ? '#B8C4D3' : '#75665A'} />
        </View>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, opacity: 0.7, lineHeight: 21 }}>{Platform.OS === 'ios' ? 'Your Apple Watch or sleep app must sync sleep to Apple Health first.' : 'Your wearable app must sync sleep to Health Connect first.'} SpiceStrong reads sleep duration on this device and does not save it to your SpiceStrong account.</Text>
        {!!sleepStatus && <Text style={{ fontFamily: Typography.fontFamily, color: ink }}>{sleepStatus}</Text>}
      </View>
      <TouchableOpacity accessibilityRole="button" onPress={() => {
        if (Platform.OS === 'android') void import('react-native-health-connect').then(async hc => {
          if (await hc.getSdkStatus() !== hc.SdkAvailabilityStatus.SDK_AVAILABLE) {
            Alert.alert('Settings unavailable', 'Install or update Health Connect, then try again.');
            return;
          }
          hc.openHealthConnectSettings();
        }).catch(() => Alert.alert('Settings unavailable', 'Open Health Connect from your device settings.'));
        else Alert.alert('Manage Apple Health access', 'Open Apple Health → your profile → Apps → SpiceStrong to review Active Energy, Steps, and Sleep access. Connect each phone feature here first if it is missing. For Watch workouts, review SpiceStrong’s Health permissions on your Apple Watch.', [{ text: 'OK' }, { text: 'Open Health', onPress: () => { Linking.openURL('x-apple-health://').catch(() => {}); } }]);
      }}><Text style={{ fontFamily: Typography.fontFamily, color: ink, textAlign: 'center', fontWeight: '700' }}>Manage Health Permissions</Text></TouchableOpacity>
      <Text style={{ color: ink, opacity: 0.65, lineHeight: 22 }}>Disconnect stops SpiceStrong from reading the selected data in the app. To revoke permission too, use {healthProvider} settings. Missing data appears as unavailable, not zero.</Text>
    </ScrollView>
  </SafeAreaView>;
}
