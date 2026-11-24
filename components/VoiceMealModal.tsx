import { Typography } from '@/src/theme/typography';
import { VoiceMealItemEditor } from './VoiceMealItemEditor';
import { MealVoiceButton } from './MealVoiceButton';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/theme/AppTheme';
import { useAuth } from '@/src/auth/AuthProvider';
import { MICRO_FIELDS } from '@/src/utils/micronutrients';
import { type MealSlot } from '@/services/mealPlanService';
import { estimateVoiceMeal, saveVoiceMeal, voiceMealNutritionLabel, voiceMealTotals, type VoiceMealItem } from '@/services/voiceMealService';

const slots: { value: MealSlot; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' }, { value: 'lunch_dinner', label: 'Lunch / Dinner' },
  { value: 'snack_dessert', label: 'Snack / Dessert' }, { value: 'others', label: 'Other' },
];

type VoiceMealModalProps = { visible: boolean; date: string; onClose: () => void; onSaved: () => void };

export function VoiceMealModal(props: VoiceMealModalProps) {
  const owner = useAuth().session?.user.id;
  return <VoiceMealModalContent key={owner ?? 'signed-out'} {...props} owner={owner} />;
}

function VoiceMealModalContent({ visible, date, onClose, onSaved, owner }: VoiceMealModalProps & { owner?: string }) {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const color = { bg: light ? '#FFFFFF' : '#0D0B09', card: light ? '#F3F6FA' : '#1D1814', ink: light ? '#172334' : '#F8F1E8', secondary: light ? '#46566B' : '#D8C8B8', border: light ? '#D7E0EC' : '#49382D', primary: light ? '#1664D9' : '#8F3A1F' };
  const [transcript, setTranscript] = useState('');
  const [slot, setSlot] = useState<MealSlot>('others');
  const [items, setItems] = useState<VoiceMealItem[]>([]);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [estimateStage, setEstimateStage] = useState<'identifying' | 'database'>('identifying');
  const [saving, setSaving] = useState(false);
  const finishVoice = useRef<((estimate: boolean) => void) | null>(null);
  const [liveVoice, setLiveVoice] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  const requestId = useRef(0);
  const lock = useRef(false);
  const saved = useRef(false);
  const estimateController = useRef<AbortController | null>(null);
  const busy = estimating || saving;
  const totals = voiceMealTotals(items);

  useEffect(() => {
    active.current = visible;
    if (!visible) return;
    setTranscript(''); setItems([]); setEditingItemId(null); setSlot('others'); setError(''); saved.current = false; lock.current = false;
    setLiveVoice(false); setEstimating(false); setSaving(false);
    return () => {
      active.current = false;
      requestId.current += 1;
      estimateController.current?.abort();
    };
  }, [visible]);

  const estimate = async (note: string) => {
    if (lock.current || !note.trim()) return;
    if (!owner) { setError('Sign in to estimate and save your meal.'); return; }
    lock.current = true; setEstimating(true); setEstimateStage('identifying'); setError(''); setItems([]); setEditingItemId(null);
    const operation = ++requestId.current;
    estimateController.current?.abort();
    const controller = new AbortController();
    estimateController.current = controller;
    const isCurrent = () => active.current && operation === requestId.current && !controller.signal.aborted;
    try {
      const result = await estimateVoiceMeal(note, { owner, signal: controller.signal, isCurrent,
        onProgress: stage => { if (isCurrent()) setEstimateStage(stage); } });
      if (isCurrent()) setItems(result);
    } catch (err) { if (isCurrent()) setError(err instanceof Error ? err.message : 'Could not estimate your meal. Please try again.'); }
    finally {
      if (estimateController.current === controller) estimateController.current = null;
      if (isCurrent()) { lock.current = false; setEstimating(false); }
    }
  };
  const save = async () => {
    if (lock.current || saved.current || !items.length) return;
    if (!owner) { setError('Sign in to save your meal.'); return; }
    if (items.some(item => !item.name.trim() || !item.portion.trim())) {
      setError('Enter a food name and portion for each item before saving.');
      return;
    }
    Keyboard.dismiss();
    lock.current = true; setSaving(true); setError('');
    const operation = ++requestId.current;
    const isCurrent = () => active.current && operation === requestId.current;
    try {
      await saveVoiceMeal(date, slot, transcript, items, { owner, isCurrent });
      if (!isCurrent()) return;
      saved.current = true;
      onSaved(); onClose();
    } catch (err) { if (isCurrent() && !saved.current) setError(err instanceof Error ? err.message : 'Could not save this meal. Please try again.'); }
    finally { if (isCurrent()) { lock.current = false; setSaving(false); } }
  };
  const close = () => { if (!saving) { active.current = false; requestId.current++; estimateController.current?.abort(); onClose(); } };
  const saveItemEdits = (updated: VoiceMealItem) => {
    setItems(current => current.map<VoiceMealItem>(previous => {
      if (previous.id !== updated.id) return previous;
      const changed = previous.name !== updated.name || previous.portion !== updated.portion ||
        (['calories', 'proteinG', 'carbsG', 'fatG'] as const).some(key => previous[key] !== updated[key]) ||
        MICRO_FIELDS.some(({ key }) => previous.micronutrients?.[key] !== updated.micronutrients?.[key]);
      return changed ? { ...updated, nutritionSource: 'manual', nutritionIngredients: undefined, nutritionMatches: undefined }
        : { ...updated, nutritionSource: previous.nutritionSource, nutritionIngredients: previous.nutritionIngredients, assumption: previous.assumption };
    }));
    setEditingItemId(null);
  };
  const button = { minHeight: 48, borderRadius: 14, padding: 14, alignItems: 'center' as const, justifyContent: 'center' as const };
  return <Modal visible={visible} animationType="slide" onRequestClose={close} presentationStyle="fullScreen">
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.bg, paddingTop: insets.top + 12 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12, paddingBottom: 12 }}>
        <Text style={{ fontFamily: Typography.fontFamily, flex: 1, color: color.ink, fontSize: 26, fontWeight: '700' }}>Voice Note</Text>
        <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={close} style={button}><Text style={{ fontFamily: Typography.fontFamily, color: color.primary, fontWeight: '700' }}>Close</Text></TouchableOpacity>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 4, paddingBottom: insets.bottom + 28, gap: 16 }}>
        <Text style={{ color: color.secondary, lineHeight: 22 }}>What did you eat? Include amounts, drinks, and sauces. For example: “Two eggs, one slice of toast, and coffee with a little milk.”</Text>
        {visible && <MealVoiceButton disabled={busy} transcript={transcript} onTranscript={setTranscript} finishRef={finishVoice} onBusy={value => { setLiveVoice(value); if (value) { setItems([]); setError(''); } }}
          onNote={(note, estimateNow) => { setTranscript(note); if (estimateNow) void estimate(note); }} />}
        <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.caption }}>Tap again to stop and review your words, or tap Estimate Calories when you finish speaking.</Text>
        <TextInput accessibilityLabel="Your meal description" value={transcript} onChangeText={text => { setTranscript(text); setItems([]); setError(''); }} multiline maxLength={2500} editable={!busy && !liveVoice}
          placeholder="Your words appear here. You can also type your meal." placeholderTextColor={color.secondary} textAlignVertical="top"
          style={{ fontFamily: Typography.fontFamily, minHeight: 130, borderWidth: 1, borderColor: color.border, borderRadius: 16, padding: 14, backgroundColor: color.card, color: color.ink, fontSize: Typography.body, lineHeight: 24 }} />
        <TouchableOpacity accessibilityRole="button" disabled={busy || (!liveVoice && !transcript.trim())} onPress={() => { if (finishVoice.current) finishVoice.current(true); else void estimate(transcript); }} style={[button, { backgroundColor: color.primary, opacity: busy || (!liveVoice && !transcript.trim()) ? 0.5 : 1 }]}>
          {estimating ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' }}>{items.length ? 'Re-estimate Meal' : 'Estimate Calories'}</Text>}
        </TouchableOpacity>
        {estimating && <Text accessibilityLiveRegion="polite" style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.caption }}>
          {estimateStage === 'database' ? 'Checking ingredient amounts with Edamam…' : 'Identifying your foods and portions…'}
        </Text>}
        {!!error && <Text accessibilityRole="alert" style={{ color: light ? '#A51D24' : '#FF9D9D', lineHeight: 22 }}>{error}</Text>}
        {items.length > 0 && <>
          <Text style={{ fontFamily: Typography.fontFamily, color: color.ink, fontSize: 21, fontWeight: '700' }}>Review Your Meal</Text>
          <Text style={{ color: color.secondary }}>Tap Edit on any item to correct its name, portion, calories, or macros before saving. Totals update immediately.</Text>
          {items.map(item => <View key={item.id} style={{ padding: 14, borderRadius: 16, backgroundColor: color.card, borderWidth: 1, borderColor: color.border, gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ flex: 1 }}><Text style={{ fontFamily: Typography.fontFamily, color: color.ink, fontWeight: '700', fontSize: Typography.body }}>{item.name}</Text><Text style={{ color: color.secondary, marginTop: 4 }}>{item.portion}</Text></View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${item.name}`} accessibilityState={{ expanded: editingItemId === item.id }} disabled={saving}
                style={{ minHeight: 36, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: color.border, backgroundColor: color.bg, flexDirection: 'row', alignItems: 'center', gap: 4 }}
                onPress={() => { Keyboard.dismiss(); setEditingItemId(current => current === item.id ? null : item.id); }}>
                <Ionicons name="create-outline" size={18} color={color.primary} /><Text style={{ fontFamily: Typography.fontFamily, color: color.primary, fontWeight: '700' }}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} disabled={saving} style={{ padding: 10 }} onPress={() => setItems(current => current.filter(value => value.id !== item.id))}><Ionicons name="trash-outline" size={21} color={color.secondary} /></TouchableOpacity>
            </View>
            {!!item.assumption && <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: 13, lineHeight: 19 }}>Assumed: {item.assumption}</Text>}
            <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.caption, lineHeight: 18 }}>{voiceMealNutritionLabel(item)}</Text>
            <Text style={{ fontFamily: Typography.fontFamily, color: color.ink, fontSize: Typography.cardTitle, fontWeight: '700' }}>~{item.calories} kcal</Text>
            <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.caption }}>P {item.proteinG}g · C {item.carbsG}g · F {item.fatG}g</Text>
          </View>)}
          <Text style={{ fontFamily: Typography.fontFamily, color: color.ink, fontSize: Typography.pageTitle, fontWeight: '700' }}>Total: ~{totals.calories} kcal</Text>
          <Text accessibilityLiveRegion="polite" style={{ color: color.secondary }}>Protein {totals.proteinG}g · Carbs {totals.carbsG}g · Fat {totals.fatG}g</Text>
          <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: 13 }}>Save to {date}</Text>
          <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.caption, lineHeight: 18 }}>Saving creates an AI illustration of the finished food or drink. Nutrition includes the ingredients you described. The image is not a photo of your actual meal.</Text>
          {saving && <Text style={{ fontFamily: Typography.fontFamily, color: color.secondary, fontSize: Typography.caption }}>Creating meal image and saving…</Text>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {slots.map(option => <TouchableOpacity key={option.value} accessibilityRole="radio" accessibilityState={{ checked: slot === option.value }} disabled={saving} onPress={() => setSlot(option.value)} style={[button, { backgroundColor: slot === option.value ? color.primary : color.card }]}><Text style={{ fontFamily: Typography.fontFamily, color: slot === option.value ? '#FFFFFF' : color.ink, fontWeight: '700' }}>{option.label}</Text></TouchableOpacity>)}
          </View>
          <TouchableOpacity accessibilityRole="button" disabled={saving || liveVoice} onPress={() => { void save(); }} style={[button, { backgroundColor: color.primary }]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700' }}>Save Meal · ~{totals.calories} kcal</Text>}</TouchableOpacity>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
    {items.filter(item => item.id === editingItemId).map(item => <VoiceMealItemEditor key={item.id} item={item}
      onCancel={() => setEditingItemId(null)} onSave={saveItemEdits} />)}
  </Modal>;
}
