import { BrandName, BrandCopy } from '@/components/BrandName';
import { ServingSelector } from '@/components/ServingSelector';
import { recipeIngredients, recipeSteps } from '@/src/utils/recipeServings';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { RecipeCreationHeader, useRecipeCreationTheme } from '@/components/RecipeCreationHeader';
import { importSocialRecipe, normalizeRecipeUrl, type SocialRecipeDraft } from '@/services/socialRecipeImportService';
import { checkLimit, recordUsage } from '@/services/subscriptionService';
import { saveAIRecipe } from '@/services/recipeService';
import { getCompletionStats, type MealType } from '@/src/store/recipes';
import { filterRecipesForPreference, getDietPreference } from '@/src/utils/dietPreference';

const MEALS: { id: MealType; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' }, { id: 'lunch_dinner', label: 'Lunch / Dinner' }, { id: 'snack_dessert', label: 'Snack / Dessert' },
];
const CERTIFICATION_LABEL = { certified: 'SpiceStrong Certified', not_certified: 'Doesn’t Meet SpiceStrong Criteria', unverified: 'Couldn’t Verify Certification' };

export default function SocialRecipeImportScreen() {
  const router = useRouter();
  const color = useRecipeCreationTheme();
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [servings, setServings] = useState('');
  const [previewServings, setPreviewServings] = useState(1);
  const [mealType, setMealType] = useState<MealType>('lunch_dinner');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [draft, setDraft] = useState<SocialRecipeDraft | null>(null);
  const [showDecision, setShowDecision] = useState(false);
  const active = useRef(true);
  const request = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort(); }; }, []);
  const fieldStyle = [styles.input, { color: color.text, borderColor: color.border, backgroundColor: color.card }];
  const beginImport = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    Keyboard.dismiss();
    try {
      const link = normalizeRecipeUrl(url);
      if (servings.trim() && (!Number.isFinite(Number(servings)) || Number(servings) <= 0 || Number(servings) > 100)) throw new Error('Enter a serving count between 1 and 100, or leave it blank.');
      const limit = await checkLimit('ai_recipe');
      if (!limit.allowed) throw new Error(`Recipe import uses your AI recipe allowance. You have used ${limit.used} of ${limit.limit}.`);
      if (controller.signal.aborted) return;
      const result = await importSocialRecipe({ url: link, caption, mealType, servings: servings.trim() ? Number(servings) : undefined,
        signal: controller.signal, onProgress: message => { if (active.current && !controller.signal.aborted) setProgress(message); } });
      if (!active.current || controller.signal.aborted) return;
      await recordUsage('ai_recipe');
      if (!active.current || controller.signal.aborted) return;
      setDraft(result);
      setShowDecision(true);
    } catch (error) {
      if (active.current && !controller.signal.aborted) Alert.alert('Could not import recipe', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      if (request.current === controller) request.current = null;
      if (active.current) { setBusy(false); setProgress(''); }
    }
  };
  const discard = () => { if (savingRef.current) return; setShowDecision(false); setDraft(null); };
  const save = async () => {
    if (!draft || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const preference = await getDietPreference();
      if (filterRecipesForPreference([draft.recipe], preference).length === 0) throw new Error('This recipe conflicts with your diet preference. Change your Dietary Preferences before saving it.');
      await saveAIRecipe(draft.recipe);
      if (!active.current) return;
      setShowDecision(false);
      router.replace({ pathname: '/screens/RecipeOverviewScreen', params: { recipeId: draft.recipe.id, quantityTier: '2-3 servings' } });
    } catch (error) {
      if (active.current) Alert.alert('Could not save recipe', error instanceof Error ? error.message : 'Please try again.');
    } finally { savingRef.current = false; if (active.current) setSaving(false); }
  };
  const decisionBody = draft && <>
    <Ionicons name={draft.certification.status === 'certified' ? 'shield-checkmark-outline' : 'information-circle-outline'} size={38} color={color.primary} />
    <BrandCopy style={[styles.heading, { color: color.text }]}>{CERTIFICATION_LABEL[draft.certification.status]}</BrandCopy>
    <Text style={[styles.body, { color: color.secondary }]}>This checks <BrandName />’s protein, calorie, ingredient, cooking-step, and recipe-quality rules. Nutrition is an estimate.</Text>
    {draft.certification.issues.map((issue, i) => <Text key={i} style={[styles.body, { color: color.secondary }]}>• {issue}</Text>)}
    {!!draft.recipe.reviewResult?.suggestions.length && <>
      <Text style={[styles.label, { color: color.text }]}>Suggested improvements</Text>
      {draft.recipe.reviewResult.suggestions.map((suggestion, i) => <Text key={i} style={[styles.body, { color: color.secondary }]}>• {suggestion}</Text>)}
    </>}
    {draft.warnings.length > 0 && <Text style={[styles.body, { color: color.secondary }]}>{draft.warnings.join('\n')}</Text>}
    <Text style={[styles.body, { color: color.secondary }]}>You can save this recipe privately even if it is not certified, or discard it.</Text>
  </>;
  const stats = draft ? getCompletionStats(draft.recipe) : null;
  return <SafeAreaView style={[styles.screen, { backgroundColor: color.background }]}>
    <RecipeCreationHeader title="Social Recipe Import" />
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!draft ? <>
          <Text style={[styles.heading, { color: color.text }]}>Found something worth cooking?</Text>
          <Text style={[styles.body, { color: color.secondary }]}>Paste a public Facebook, YouTube, TikTok, Instagram, or recipe website link. Private posts may need the recipe caption.</Text>
          <View style={styles.platforms}>
            <Ionicons name="logo-facebook" size={24} color="#1877F2" accessibilityLabel="Facebook" />
            <Ionicons name="logo-youtube" size={24} color="#FF0000" accessibilityLabel="YouTube" />
            <View style={styles.tiktokLogo} accessible accessibilityLabel="TikTok">
              <Ionicons name="logo-tiktok" size={24} color="#25F4EE" style={styles.tiktokCyan} />
              <Ionicons name="logo-tiktok" size={24} color="#FE2C55" style={styles.tiktokPink} />
              <Ionicons name="logo-tiktok" size={24} color={color.text} />
            </View>
            <Ionicons name="logo-instagram" size={24} color="#C13584" accessibilityLabel="Instagram" />
            <Ionicons name="globe-outline" size={24} color={color.primary} accessibilityLabel="Recipe websites" />
          </View>
          <Text style={[styles.label, { color: color.text }]}>Recipe link</Text>
          <TextInput accessibilityLabel="Recipe or social media link" style={fieldStyle} value={url} onChangeText={setUrl} placeholder="https://…" placeholderTextColor={color.secondary} autoCapitalize="none" autoCorrect={false} maxLength={2048} keyboardType="url" editable={!busy} />
          <Text style={[styles.label, { color: color.text }]}>Meal type</Text>
          <View style={styles.choices}>{MEALS.map(meal => <TouchableOpacity key={meal.id} accessibilityRole="radio" accessibilityState={{ checked: mealType === meal.id }} onPress={() => setMealType(meal.id)} disabled={busy} style={[styles.choice, { borderColor: mealType === meal.id ? color.primary : color.border, backgroundColor: color.card }]}><Text style={{ color: mealType === meal.id ? color.primary : color.text, fontWeight: '600' }}>{meal.label}</Text></TouchableOpacity>)}</View>
          <Text style={[styles.label, { color: color.text }]}>Original servings · optional</Text>
          <TextInput accessibilityLabel="Original recipe servings" style={fieldStyle} value={servings} onChangeText={setServings} keyboardType="decimal-pad" placeholder="Use the source’s serving count if it is missing" placeholderTextColor={color.secondary} editable={!busy} />
          <Text style={[styles.label, { color: color.text }]}>Recipe caption · optional</Text>
          <TextInput accessibilityLabel="Original recipe caption, ingredients and directions" multiline style={[fieldStyle, styles.caption]} value={caption} onChangeText={setCaption} maxLength={24000} placeholder="Paste the original ingredients and directions if the link doesn’t contain them." placeholderTextColor={color.secondary} editable={!busy} />
          <Text style={[styles.small, { color: color.secondary }]}>Uses one AI recipe credit after a successful import. The original recipe is preserved; nothing is saved until you choose Save.</Text>
          {busy ? <View style={[styles.progress, { borderColor: color.border, backgroundColor: color.card }]}>
            <ActivityIndicator color={color.primary} /><Text accessibilityLiveRegion="polite" style={[styles.body, { color: color.text }]}>{progress || 'Preparing import…'}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => request.current?.abort()} style={styles.secondaryButton}><Text style={{ color: color.danger }}>Cancel import</Text></TouchableOpacity>
          </View> : <TouchableOpacity accessibilityRole="button" onPress={beginImport} disabled={!url.trim()} style={[styles.button, { backgroundColor: color.primary, opacity: url.trim() ? 1 : 0.5 }]}><Text style={styles.buttonText}>Import Recipe</Text></TouchableOpacity>}
        </> : <>
          <View style={[styles.statusCard, { backgroundColor: color.card, borderColor: color.border }]}>{decisionBody}</View>
          {draft.recipe.sourceImageUrl && <Image source={{ uri: draft.recipe.sourceImageUrl }} style={styles.recipeImage} contentFit="cover" accessibilityLabel={draft.recipe.name} />}
          <Text style={[styles.heading, { color: color.text }]}>{draft.recipe.name}</Text>
          <Text style={[styles.body, { color: color.secondary }]}>{draft.recipe.description}</Text>
          <Text selectable style={[styles.small, { color: color.secondary }]}>{draft.recipe.sourceLabel} · {draft.recipe.sourceUrl}</Text>
          <Text style={[styles.body, { color: color.text }]}>{stats && draft.recipe.aiNutrition ? `${stats.calories} kcal · ${stats.proteinG}g protein · ${stats.carbsG}g carbs · ${stats.fatG}g fat per serving` : 'Nutrition could not be verified.'}</Text>
          <ServingSelector value={previewServings} onChange={setPreviewServings} label="Serving Size" />
          <Text style={[styles.label, { color: color.text }]}>Ingredients</Text>
          {recipeIngredients(draft.recipe, previewServings).map((item, i) => <Text key={i} style={[styles.body, { color: color.text }]}>• {item.quantity} {item.name}</Text>)}
          <Text style={[styles.label, { color: color.text }]}>Cooking steps</Text>
          {recipeSteps(draft.recipe, previewServings).map((step, i) => <View key={i} style={styles.step}><Text style={[styles.label, { color: color.text }]}>{i + 1}. {step.title}</Text><Text style={[styles.body, { color: color.secondary }]}>{step.description}</Text>{!!step.timerMinutes && <Text style={{ color: color.primary }}>{step.timerMinutes} min timer</Text>}</View>)}
          <TouchableOpacity accessibilityRole="button" onPress={save} disabled={saving} style={[styles.button, { backgroundColor: color.primary }]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Save Recipe</Text>}</TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={discard} disabled={saving} style={styles.secondaryButton}><Text style={{ color: color.danger, fontWeight: '700' }}>Discard Recipe</Text></TouchableOpacity>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
    <Modal visible={showDecision && !!draft} transparent animationType="fade" onRequestClose={() => { if (!saving) setShowDecision(false); }}>
      <View style={styles.backdrop}><View style={[styles.modal, { backgroundColor: color.background }]}>
        <ScrollView contentContainerStyle={styles.decisionContent}>{decisionBody}</ScrollView>
        <TouchableOpacity accessibilityRole="button" onPress={save} disabled={saving} style={[styles.button, { backgroundColor: color.primary }]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Save Recipe</Text>}</TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={() => setShowDecision(false)} disabled={saving} style={styles.secondaryButton}><Text style={{ color: color.primary, fontWeight: '700' }}>Review Full Recipe</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={discard} disabled={saving} style={styles.secondaryButton}><Text style={{ color: color.danger, fontWeight: '700' }}>Discard</Text></TouchableOpacity>
      </View></View>
    </Modal>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: 20, gap: 14, paddingBottom: 40 },
  heading: { fontSize: 23, fontWeight: '700', lineHeight: 30 }, body: { fontSize: 14, lineHeight: 22 },
  small: { fontSize: 12, lineHeight: 19 }, label: { fontSize: 15, fontWeight: '700', marginTop: 6 },
  platforms: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingVertical: 8 },
  tiktokLogo: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  tiktokCyan: { position: 'absolute', left: 0, top: 0 },
  tiktokPink: { position: 'absolute', left: 4, top: 4 },
  input: { borderWidth: 1, borderRadius: 14, padding: 14, fontSize: 15, minHeight: 50 },
  caption: { minHeight: 120, textAlignVertical: 'top' }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1 },
  button: { minHeight: 50, padding: 15, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', padding: 10 },
  progress: { padding: 20, borderWidth: 1, borderRadius: 18, gap: 12 },
  statusCard: { padding: 20, borderWidth: 1, borderRadius: 20, gap: 12 }, step: { gap: 8, paddingBottom: 12 },
  recipeImage: { width: '100%', height: 200, borderRadius: 20 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  modal: { maxHeight: '85%', borderRadius: 24, padding: 20 }, decisionContent: { gap: 12, paddingBottom: 20 },
});


