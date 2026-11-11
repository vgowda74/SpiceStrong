import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/theme/AppTheme';
import { type MealSlot } from '@/services/mealPlanService';
import { estimateVoiceMeal, saveVoiceMeal, voiceMealTotals, type VoiceMealItem } from '@/services/voiceMealService';

type SpeechModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
const slots: { value: MealSlot; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' }, { value: 'lunch_dinner', label: 'Lunch / Dinner' },
  { value: 'snack_dessert', label: 'Snack / Dessert' }, { value: 'others', label: 'Other' },
];

export function VoiceMealModal({ visible, date, onClose, onSaved }: { visible: boolean; date: string; onClose: () => void; onSaved: () => void }) {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const color = { bg: light ? '#FFFFFF' : '#0D0B09', card: light ? '#F3F6FA' : '#1D1814', ink: light ? '#172334' : '#F8F1E8', secondary: light ? '#46566B' : '#D8C8B8', border: light ? '#D7E0EC' : '#49382D', primary: light ? '#1664D9' : '#8F3A1F' };
  const [transcript, setTranscript] = useState('');
  const [slot, setSlot] = useState<MealSlot>('others');
  const [items, setItems] = useState<VoiceMealItem[]>([]);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const native = useRef<SpeechModule | null>(null);
  const sessionBase = useRef('');
  const listening = useRef(false);
  const active = useRef(false);
  const requestId = useRef(0);
  const lock = useRef(false);
  const saved = useRef(false);
  const voiceBusy = starting || recording || stopping;
  const busy = estimating || saving;
  const totals = voiceMealTotals(items);

  useEffect(() => {
    active.current = visible;
    if (!visible) return;
    setTranscript(''); setItems([]); setEditingItemId(null); setSlot('others'); setError(''); saved.current = false; lock.current = false;
    setRecording(false); setStarting(false); setStopping(false); setEstimating(false); setSaving(false);
    try { native.current = require('expo-speech-recognition').ExpoSpeechRecognitionModule; } catch { native.current = null; }
    const module = native.current;
    const listeners = module ? [
      module.addListener('start', () => { if (active.current && listening.current) { setStarting(false); setRecording(true); } }),
      module.addListener('result', event => {
        if (!active.current || !listening.current) return;
        const text = event.results[0]?.transcript;
        if (text) { setTranscript([sessionBase.current, text].filter(Boolean).join(' ').slice(0, 2500)); setItems([]); }
      }),
      module.addListener('end', () => { listening.current = false; if (active.current) { setRecording(false); setStarting(false); setStopping(false); } }),
      module.addListener('error', event => {
        listening.current = false;
        if (!active.current) return;
        setRecording(false); setStarting(false); setStopping(false);
        if (event.error !== 'aborted') setError(event.error === 'no-speech' || event.error === 'speech-timeout' ? 'No speech detected. Tap the microphone to try again, or type below.' : 'Dictation stopped. Your text is still here; you can keep typing or try again.');
      }),
    ] : [];
    const background = AppState.addEventListener('change', state => {
      if (state === 'background' && listening.current) {
        listening.current = false; try { module?.abort(); } catch {} setRecording(false); setStarting(false); setStopping(false);
      }
    });
    return () => {
      active.current = false; requestId.current += 1; listening.current = false;
      try { module?.abort(); } catch {} listeners.forEach(listener => listener.remove()); background.remove();
    };
  }, [visible]);

  const dictate = async () => {
    if (busy || starting || stopping) return;
    if (recording) {
      setStopping(true); setRecording(false);
      try { native.current?.stop(); } catch { listening.current = false; setStopping(false); setError('Dictation stopped. You can edit your meal below.'); }
      return;
    }
    const module = native.current;
    if (!module || !module.isRecognitionAvailable()) { setError('Dictation is unavailable on this device. You can type your meal below.'); return; }
    setStarting(true); setError('');
    const operation = ++requestId.current;
    try {
      const permission = await module.requestPermissionsAsync();
      if (!active.current || operation !== requestId.current) return;
      if (!permission.granted) {
        setStarting(false);
        Alert.alert('Microphone and speech access needed', 'Allow access in Settings to dictate your meal, or type it instead.', [{ text: 'Type Instead', style: 'cancel' }, { text: 'Settings', onPress: () => { void Linking.openSettings(); } }]);
        return;
      }
      sessionBase.current = transcript.trim(); listening.current = true;
      module.start({ lang: 'en-US', interimResults: true, continuous: false, maxAlternatives: 1, addsPunctuation: true, contextualStrings: ['paneer', 'chapati', 'roti', 'dal', 'tofu', 'biryani'], recordingOptions: { persist: false } });
    } catch {
      listening.current = false;
      if (active.current) { setStarting(false); setRecording(false); setStopping(false); setError('Could not start dictation. Please type your meal or try again.'); }
    }
  };
  const estimate = async () => {
    if (lock.current || voiceBusy || !transcript.trim()) return;
    lock.current = true; setEstimating(true); setError(''); setItems([]); setEditingItemId(null);
    const operation = ++requestId.current;
    try {
      const result = await estimateVoiceMeal(transcript);
      if (active.current && operation === requestId.current) setItems(result);
    } catch (err) { if (active.current && operation === requestId.current) setError(err instanceof Error ? err.message : 'Could not estimate your meal. Please try again.'); }
    finally { if (active.current && operation === requestId.current) { lock.current = false; setEstimating(false); } }
  };
  const save = async () => {
    if (lock.current || saved.current || !items.length) return;
    if (items.some(item => !item.name.trim() || !item.portion.trim())) {
      setError('Enter a food name and portion for each item before saving.');
      return;
    }
    Keyboard.dismiss();
    lock.current = true; setSaving(true); setError('');
    try {
      await saveVoiceMeal(date, slot, transcript, items);
      saved.current = true;
      if (active.current) { onSaved(); onClose(); }
    } catch (err) { if (active.current && !saved.current) setError(err instanceof Error ? err.message : 'Could not save this meal. Please try again.'); }
    finally { lock.current = false; if (active.current) setSaving(false); }
  };
  const close = () => { if (!saving) onClose(); };
  const button = { minHeight: 48, borderRadius: 14, padding: 14, alignItems: 'center' as const, justifyContent: 'center' as const };
  return <Modal visible={visible} animationType="slide" onRequestClose={close} presentationStyle="fullScreen">
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.bg, paddingTop: insets.top + 12 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12, paddingBottom: 12 }}>
        <Text style={{ flex: 1, color: color.ink, fontSize: 26, fontWeight: '800' }}>Voice Note</Text>
        <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={close} style={button}><Text style={{ color: color.primary, fontWeight: '800' }}>Close</Text></TouchableOpacity>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 4, paddingBottom: insets.bottom + 28, gap: 16 }}>
        <Text style={{ color: color.secondary, lineHeight: 22 }}>What did you eat? Include amounts, drinks, and sauces. For example: “Two eggs, one slice of toast, and coffee with a little milk.”</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={recording ? 'Stop dictation' : 'Describe your meal with your voice'} disabled={busy || starting || stopping} onPress={() => { void dictate(); }}
          style={[button, { flexDirection: 'row', gap: 10, backgroundColor: recording ? '#A51D24' : color.primary, opacity: busy ? 0.5 : 1 }]}>
          {starting || stopping ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name={recording ? 'stop-circle-outline' : 'mic-outline'} size={24} color="#FFFFFF" />}
          <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>{starting ? 'Starting microphone…' : stopping ? 'Finishing…' : recording ? 'Stop Recording' : transcript ? 'Add More by Voice' : 'Tap to Describe Your Meal'}</Text>
        </TouchableOpacity>
        {recording && <Text accessibilityLiveRegion="polite" style={{ color: color.primary }}>Listening… Pause when finished, or tap Stop Recording.</Text>}
        <TextInput accessibilityLabel="Your meal description" value={transcript} onChangeText={text => { setTranscript(text); setItems([]); setError(''); }} multiline maxLength={2500} editable={!busy && !voiceBusy}
          placeholder="Your words appear here. You can also type your meal." placeholderTextColor={color.secondary} textAlignVertical="top"
          style={{ minHeight: 130, borderWidth: 1, borderColor: color.border, borderRadius: 16, padding: 14, backgroundColor: color.card, color: color.ink, fontSize: 16, lineHeight: 24 }} />
        <Text style={{ color: color.secondary, fontSize: 12, lineHeight: 18 }}>Dictation uses your device’s speech service. When you tap Estimate, the text is sent to our AI service. Audio isn’t saved by SpiceStrong.</Text>
        <TouchableOpacity accessibilityRole="button" disabled={busy || voiceBusy || !transcript.trim()} onPress={() => { void estimate(); }} style={[button, { backgroundColor: color.primary, opacity: busy || voiceBusy || !transcript.trim() ? 0.5 : 1 }]}>
          {estimating ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{items.length ? 'Re-estimate Meal' : 'Estimate Calories'}</Text>}
        </TouchableOpacity>
        {!!error && <Text accessibilityRole="alert" style={{ color: light ? '#A51D24' : '#FF9D9D', lineHeight: 22 }}>{error}</Text>}
        {items.length > 0 && <>
          <Text style={{ color: color.ink, fontSize: 21, fontWeight: '800' }}>Review Your Meal</Text>
          <Text style={{ color: color.secondary }}>Tap Edit on any item to correct its name, portion, calories, or macros before saving. Totals update immediately.</Text>
          {items.map(item => <View key={item.id} style={{ padding: 14, borderRadius: 16, backgroundColor: color.card, borderWidth: 1, borderColor: color.border, gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ flex: 1 }}><Text style={{ color: color.ink, fontWeight: '800', fontSize: 16 }}>{item.name}</Text><Text style={{ color: color.secondary, marginTop: 4 }}>{item.portion}</Text></View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${item.name}`} accessibilityState={{ expanded: editingItemId === item.id }} disabled={saving}
                style={{ minHeight: 44, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}
                onPress={() => { Keyboard.dismiss(); setEditingItemId(current => current === item.id ? null : item.id); }}>
                <Ionicons name="create-outline" size={18} color={color.primary} /><Text style={{ color: color.primary, fontWeight: '700' }}>{editingItemId === item.id ? 'Done' : 'Edit'}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} disabled={saving} style={{ padding: 10 }} onPress={() => setItems(current => current.filter(value => value.id !== item.id))}><Ionicons name="trash-outline" size={21} color={color.secondary} /></TouchableOpacity>
            </View>
            {!!item.assumption && <Text style={{ color: color.secondary, fontSize: 13, lineHeight: 19 }}>Assumed: {item.assumption}</Text>}
            {editingItemId === item.id ? <>
              {(['name', 'portion'] as const).map(field => <View key={field} style={{ gap: 5 }}>
                <Text style={{ color: color.secondary, fontSize: 12 }}>{field === 'name' ? 'Food name' : 'Portion eaten'}</Text>
                <TextInput accessibilityLabel={`${field === 'name' ? 'Food name' : 'Portion'} for ${item.name}`} value={item[field]} editable={!saving} maxLength={160}
                  onChangeText={text => setItems(current => current.map(value => value.id === item.id ? { ...value, [field]: text, assumption: '' } : value))}
                  style={{ color: color.ink, backgroundColor: color.bg, borderWidth: 1, borderColor: color.border, borderRadius: 10, padding: 12, minHeight: 44 }} />
              </View>)}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {([{ key: 'calories', label: 'Calories (kcal)' }, { key: 'proteinG', label: 'Protein (g)' }, { key: 'carbsG', label: 'Carbs (g)' }, { key: 'fatG', label: 'Fat (g)' }] as const).map(field => <View key={field.key} style={{ width: '47%', gap: 5 }}>
                  <Text style={{ color: color.secondary, fontSize: 12 }}>{field.label}</Text>
                  <TextInput accessibilityLabel={`${field.label} for ${item.name}`} editable={!saving} keyboardType="number-pad" selectTextOnFocus value={String(item[field.key])} maxLength={5}
                    onChangeText={text => { if (/^\d*$/.test(text)) setItems(current => current.map(value => value.id === item.id ? { ...value, [field.key]: Number(text) } : value)); }}
                    style={{ color: color.ink, backgroundColor: color.bg, borderWidth: 1, borderColor: color.border, borderRadius: 10, padding: 12, minHeight: 44, fontWeight: '800' }} />
                </View>)}
              </View>
              <Text style={{ color: color.secondary, fontSize: 12, lineHeight: 18 }}>Values are for the full portion eaten. Changing the portion text does not recalculate nutrition; adjust the numbers or re-estimate the meal.</Text>
            </> : <>
              <Text style={{ color: color.ink, fontSize: 18, fontWeight: '800' }}>~{item.calories} kcal</Text>
              <Text style={{ color: color.secondary, fontSize: 12 }}>P {item.proteinG}g · C {item.carbsG}g · F {item.fatG}g</Text>
            </>}
          </View>)}
          <Text style={{ color: color.ink, fontSize: 24, fontWeight: '800' }}>Total: ~{totals.calories} kcal</Text>
          <Text accessibilityLiveRegion="polite" style={{ color: color.secondary }}>Protein {totals.proteinG}g · Carbs {totals.carbsG}g · Fat {totals.fatG}g</Text>
          <Text style={{ color: color.secondary, fontSize: 13 }}>Save to {date}</Text>
          <Text style={{ color: color.secondary, fontSize: 12, lineHeight: 18 }}>Saving also creates an AI illustration from the foods listed above. It is not a photo of your actual meal.</Text>
          {saving && <Text style={{ color: color.secondary, fontSize: 12 }}>Creating meal image and saving…</Text>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {slots.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityState={{ checked: slot === option.value }} disabled={saving} onPress={() => setSlot(option.value)} style={[button, { backgroundColor: slot === option.value ? color.primary : color.card }]}><Text style={{ color: slot === option.value ? '#FFFFFF' : color.ink, fontWeight: '700' }}>{option.label}</Text></TouchableOpacity>)}
          </View>
          <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={() => { void save(); }} style={[button, { backgroundColor: color.primary }]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>Save Meal · ~{totals.calories} kcal</Text>}</TouchableOpacity>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}
