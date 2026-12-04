import { Typography } from '@/src/theme/typography';
import React, { useEffect, useState } from 'react';
import { Alert, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { accountId, accountPreferences, assertAccount } from '@/services/accountData';
import * as Notifications from 'expo-notifications';
import { useAppTheme } from '@/src/theme/AppTheme';
import { themePreferencePalette as preferencePalette } from '@/src/theme/preferencePalette';
import { cardDepth } from '@/src/theme/cardDepth';

const KEY = 'spicestrong_meal_reminders';
const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const;
type Meal = typeof MEALS[number];
type Reminder = { enabled: boolean; hour: string; minute: string };
type Reminders = Record<Meal, Reminder>;
const defaults: Reminders = {
  Breakfast: { enabled: false, hour: '08', minute: '00' },
  Lunch: { enabled: false, hour: '12', minute: '30' },
  Dinner: { enabled: false, hour: '19', minute: '00' },
  Snacks: { enabled: false, hour: '15', minute: '30' },
};

let scheduleQueue: Promise<void> = Promise.resolve();
export function restoreMealReminders(owner?: string): Promise<void> {
  const apply = async () => {
    let reminders = defaults;
    if (owner) {
      await assertAccount(owner);
      const raw = await accountPreferences.getItem(KEY);
      const permission = await Notifications.getPermissionsAsync();
      if (raw && (permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL)) {
        reminders = { ...defaults, ...JSON.parse(raw) };
      }
      await assertAccount(owner);
    }
    for (const meal of MEALS) {
      const identifier = `spicestrong-meal-reminder-${meal.toLowerCase()}`;
      await Notifications.cancelScheduledNotificationAsync(identifier);
      const item = reminders[meal];
      if (item.enabled) await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title: `${meal} reminder`, body: `Time for ${meal.toLowerCase()}. Remember to log what you eat in SpiceStrong.`, sound: 'default', data: { source: 'meal_reminder', meal } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: Number(item.hour), minute: Number(item.minute) },
      });
    }
  };
  scheduleQueue = scheduleQueue.catch(() => {}).then(apply);
  return scheduleQueue;
}

export function MealReminderPreferences() {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#172334' : '#F8F1E8';
  const tone = preferencePalette(light)[2];
  const accent = tone.active;
  const [reminders, setReminders] = useState<Reminders>(defaults);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    accountPreferences.getItem(KEY).then(raw => {
      const saved = raw ? JSON.parse(raw) : null;
      if (active) { setReminders({ ...defaults, ...saved }); setReady(true); }
    }).catch(() => { Alert.alert('Could not load reminders', 'Reopen Preferences to try again.'); });
    return () => { active = false; };
  }, []);
  const update = (meal: Meal, patch: Partial<Reminder>) => setReminders(current => ({ ...current, [meal]: { ...current[meal], ...patch } }));
  const save = async () => {
    if (!ready || saving) return;
    for (const meal of MEALS) {
      const item = reminders[meal];
      if (!/^\d{1,2}$/.test(item.hour) || !/^\d{1,2}$/.test(item.minute) || Number(item.hour) > 23 || Number(item.minute) > 59) {
        Alert.alert('Check reminder time', `Enter a valid 24-hour time for ${meal.toLowerCase()}.`); return;
      }
    }
    setSaving(true);
    try {
      if (MEALS.some(meal => reminders[meal].enabled)) {
        const permission = await Notifications.getPermissionsAsync();
        if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) {
          Alert.alert('Allow notifications first', 'Use Allow Notifications above, then save your reminders.'); return;
        }
      }
      await accountPreferences.setItem(KEY, JSON.stringify(reminders));
      await restoreMealReminders(await accountId());
      Alert.alert('Reminders saved', 'Your enabled meal reminders repeat daily at the selected local times.');
    } catch { Alert.alert('Could not save all reminders', 'Please tap Save Reminders again to finish applying your settings.'); }
    finally { setSaving(false); }
  };
  return <View style={{ marginBottom: 24, padding: 18, borderRadius: 6, borderWidth: 1, borderLeftWidth: 4,
    borderColor: tone.border, backgroundColor: tone.surface, ...cardDepth(theme, selectedCardStyle) }}>
    <Text style={{ fontFamily: Typography.fontFamily, color: tone.ink, fontSize: Typography.sectionTitle, fontWeight: '700' }}>Meal Reminders</Text>
    <Text style={{ color: ink, opacity: 0.7, marginVertical: 10 }}>Choose daily reminder times (24-hour, local time).</Text>
    {MEALS.map(meal => <View key={meal} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingVertical: 12 }}>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontWeight: '700', flex: 1 }}>{meal}</Text>
      <TextInput accessibilityLabel={`${meal} hour, 0 to 23`} editable={ready && !saving} keyboardType="number-pad" maxLength={2} value={reminders[meal].hour} onChangeText={hour => update(meal, { hour })} style={{ color: ink, backgroundColor: light ? '#F3F6FA' : '#1D1814', padding: 10, borderRadius: 6, width: 46, textAlign: 'center' }} />
      <Text style={{ color: ink }}>:</Text>
      <TextInput accessibilityLabel={`${meal} minute, 0 to 59`} editable={ready && !saving} keyboardType="number-pad" maxLength={2} value={reminders[meal].minute} onChangeText={minute => update(meal, { minute })} style={{ color: ink, backgroundColor: light ? '#F3F6FA' : '#1D1814', padding: 10, borderRadius: 6, width: 46, textAlign: 'center' }} />
      <View style={{ borderWidth: 1.5, borderColor: reminders[meal].enabled ? accent : light ? '#8191A6' : '#B9A18C', borderRadius: 6, padding: 3, backgroundColor: light ? '#E3E9F1' : '#40362F' }}>
        <Switch accessibilityLabel={`${meal} reminder`} disabled={!ready || saving} value={reminders[meal].enabled} onValueChange={enabled => update(meal, { enabled })} trackColor={{ false: light ? '#B8C4D3' : '#75665A', true: accent }} thumbColor="#FFFFFF" ios_backgroundColor={light ? '#B8C4D3' : '#75665A'} />
      </View>
    </View>)}
    <TouchableOpacity accessibilityRole="button" disabled={!ready || saving} onPress={() => { void save(); }} style={{ backgroundColor: accent, borderRadius: 6, padding: 14, alignItems: 'center', marginTop: 10, opacity: !ready || saving ? 0.6 : 1 }}>
      <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700', fontSize: Typography.body }}>{saving ? 'Saving…' : 'Save Reminders'}</Text>
    </TouchableOpacity>
  </View>;
}
