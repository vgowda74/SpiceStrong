import React, { useEffect, useRef, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

/** Mounted by date so a pending write always belongs to the day being edited. */
export function TrackerWaterLog({ date, ink, secondary, track, accent }: {
  date: string; ink: string; secondary: string; track: string; accent: string;
}) {
  const [total, setTotal] = useState(0);
  const [amount, setAmount] = useState('250');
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
      Alert.alert('Enter an amount', 'Enter water in mL, between 1 and 10,000.');
      return;
    }
    locked.current = true;
    setSaving(true);
    const next = total + Math.round(ml);
    try {
      await AsyncStorage.setItem(storageKey, String(next));
      if (mounted.current) setTotal(next);
    } catch {
      if (mounted.current) Alert.alert('Could not save water', 'Please try again.');
    } finally {
      locked.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  const disabled = !ready || saving;
  return <View style={{ gap: 14 }}>
    <Ionicons name="water" size={30} color="#739CD9" />
    <Text style={{ color: ink, fontSize: 22, fontWeight: '700' }}>Water consumed</Text>
    <Text style={{ color: ink, fontSize: 36, fontWeight: '700' }} accessibilityLiveRegion="polite">{ready ? `${total.toLocaleString()} mL` : '—'}</Text>
    <Text style={{ color: secondary, fontSize: 13 }}>Selected day · {date}</Text>
    {loadFailed ? <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: accent }}>Could not load water. Tap to retry.</Text>
    </TouchableOpacity> : <>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[250, 500].map(ml => <TouchableOpacity key={ml} disabled={disabled} accessibilityRole="button" accessibilityLabel={`Log ${ml} milliliters of water`}
          onPress={() => void logWater(ml)} style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: track, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
          <Text style={{ color: ink, fontWeight: '700' }}>+ {ml} mL</Text>
        </TouchableOpacity>)}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TextInput accessibilityLabel="Water amount in milliliters" value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={5}
          editable={!disabled} placeholder="mL" placeholderTextColor={secondary}
          style={{ flex: 1, minWidth: 0, minHeight: 48, borderRadius: 12, backgroundColor: track, color: ink, paddingHorizontal: 14, fontSize: 18 }} />
        <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityLabel="Log water amount" onPress={() => void logWater(Number(amount))}
          style={{ backgroundColor: accent, minHeight: 48, paddingHorizontal: 18, borderRadius: 12, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
          <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{saving ? 'Saving…' : 'Log water'}</Text>
        </TouchableOpacity>
      </View>
    </>}
  </View>;
}
