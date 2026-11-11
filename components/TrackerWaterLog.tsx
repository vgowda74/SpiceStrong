import React, { useEffect, useRef, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTrackerDay } from '@/services/subscriptionService';

const ML_PER_US_FL_OZ = 29.5735295625;

/** Mounted by date so a pending write always belongs to the day being edited. */
export function TrackerWaterLog({ date, ink, secondary, track, accent }: {
  date: string; ink: string; secondary: string; track: string; accent: string;
}) {
  const [total, setTotal] = useState(0);
  const [amount, setAmount] = useState('250');
  const [unit, setUnit] = useState<'mL' | 'fl oz'>('mL');
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const locked = useRef(false);
  const mounted = useRef(true);
  const storageKey = `spicestrong_water_ml_${date}`;

  useEffect(() => {
    mounted.current = true;
    let active = true;
    setLoadFailed(false);
    AsyncStorage.getItem(storageKey).then(raw => {
      const value = raw === null ? 0 : Number(raw);
      if (!Number.isFinite(value) || value < 0) throw new Error('Invalid water log');
      if (active) { setTotal(value); setReady(true); }
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; mounted.current = false; };
  }, [storageKey, attempt]);

  const logWater = async (ml: number) => {
    if (!ready || locked.current) return;
    if (!Number.isFinite(ml) || ml <= 0 || ml > 10000) {
      Alert.alert('Enter an amount', `Enter a positive amount up to ${unit === 'mL' ? '10,000 mL' : '338 fl oz'}.`);
      return;
    }
    locked.current = true;
    setSaving(true);
    const next = Math.round((total + ml) * 100) / 100;
    try {
      await useTrackerDay(date);
      await AsyncStorage.setItem(storageKey, String(next));
      if (mounted.current) setTotal(next);
    } catch (error) {
      if (mounted.current) Alert.alert('Could not save water', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      locked.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  const disabled = !ready || saving;
  const quickAmount = unit === 'mL' ? 250 : 8;
  const toMl = (value: number) => unit === 'mL' ? value : value * ML_PER_US_FL_OZ;
  const selectUnit = (next: 'mL' | 'fl oz') => {
    if (next === unit) return;
    const value = Number(amount);
    if (amount.trim() && Number.isFinite(value)) {
      setAmount(String(Number((next === 'mL' ? value * ML_PER_US_FL_OZ : value / ML_PER_US_FL_OZ).toFixed(2))));
    }
    setUnit(next);
  };
  return <View style={{ gap: 14 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Ionicons name="water" size={30} color="#739CD9" />
      <Text style={{ color: ink, fontSize: 22, fontWeight: '700' }}>Water consumed</Text>
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
      <Text style={{ flexGrow: 1, color: ink, fontSize: 32, fontWeight: '700' }} accessibilityLiveRegion="polite">{ready ? `${Number((unit === 'mL' ? total : total / ML_PER_US_FL_OZ).toFixed(unit === 'mL' ? 0 : 1)).toLocaleString()} ${unit}` : '—'}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel="Water units">
        {(['mL', 'fl oz'] as const).map(option => <TouchableOpacity key={option} disabled={saving} accessibilityRole="radio" accessibilityState={{ checked: unit === option }} accessibilityLabel={option === 'mL' ? 'Milliliters' : 'US fluid ounces'} onPress={() => selectUnit(option)}
          style={{ minWidth: 48, minHeight: 44, borderRadius: 10, backgroundColor: unit === option ? accent : track, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}>
          <Text style={{ color: unit === option ? '#FFFFFF' : ink, fontWeight: '700' }}>{option}</Text>
        </TouchableOpacity>)}
      </View>
    </View>
    {loadFailed ? <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: accent }}>Could not load water. Tap to retry.</Text>
    </TouchableOpacity> : <>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityLabel={`Log ${quickAmount} ${unit === 'mL' ? 'milliliters' : 'US fluid ounces'} of water`}
          onPress={() => void logWater(toMl(quickAmount))} style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: track, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
          <Text style={{ color: ink, fontWeight: '700' }}>+ {quickAmount} {unit}</Text>
        </TouchableOpacity>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TextInput accessibilityLabel={`Water amount in ${unit === 'mL' ? 'milliliters' : 'US fluid ounces'}`} value={amount} onChangeText={text => { const normalized = text.replace(',', '.'); if (/^\d*(\.\d{0,2})?$/.test(normalized)) setAmount(normalized); }} keyboardType="decimal-pad" maxLength={8}
          editable={!disabled} placeholder={unit} placeholderTextColor={secondary}
          style={{ flex: 1, minWidth: 0, minHeight: 48, borderRadius: 12, backgroundColor: track, color: ink, paddingHorizontal: 14, fontSize: 18 }} />
        <Text style={{ color: secondary, alignSelf: 'center' }}>{unit}</Text>
        <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityLabel={`Log water in ${unit}`} onPress={() => void logWater(toMl(Number(amount)))}
          style={{ backgroundColor: accent, minHeight: 48, paddingHorizontal: 18, borderRadius: 12, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
          <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{saving ? 'Saving…' : 'Log water'}</Text>
        </TouchableOpacity>
      </View>
    </>}
  </View>;
}
