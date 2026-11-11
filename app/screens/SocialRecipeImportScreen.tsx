import { ProcessingRing } from '@/components/ProcessingRing';
import { BrandCopy } from '@/components/BrandName';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { RecipeCreationHeader, useRecipeCreationTheme } from '@/components/RecipeCreationHeader';
import { importSocialRecipe, normalizeRecipeUrl, type SocialRecipeDraft } from '@/services/socialRecipeImportService';
import { checkLimit, recordUsage } from '@/services/subscriptionService';
import { saveAIRecipe } from '@/services/recipeService';
import { getCompletionStats } from '@/src/store/recipes';
import { filterRecipesForPreference, getDietPreference } from '@/src/utils/dietPreference';

const CERTIFICATION_LABEL = { certified: 'SpiceStrong Approved', not_certified: 'SpiceStrong Rejected', unverified: 'SpiceStrong Not Verified' };

export default function SocialRecipeImportScreen() {
  const router = useRouter();
  const { sharedUrl, shareId } = useLocalSearchParams<{ sharedUrl?: string; shareId?: string }>();
  const color = useRecipeCreationTheme();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [draft, setDraft] = useState<SocialRecipeDraft | null>(null);
  const active = useRef(true);
  const request = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  useEffect(() => {
    if (typeof sharedUrl !== 'string' || savingRef.current) return;
    try {
      const link = normalizeRecipeUrl(sharedUrl);
      request.current?.abort();
      setDraft(null);
      setUrl(link);
    } catch {}
  }, [sharedUrl, shareId]);
  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort(); }; }, []);
  const fieldStyle = [styles.input, { color: color.text, borderColor: color.border, backgroundColor: color.card }];
  const beginImport = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setProgress('Preparing import…');
    setBusy(true);
    Keyboard.dismiss();
    try {
      const link = normalizeRecipeUrl(url);
      const limit = await checkLimit('ai_recipe');
      if (!limit.allowed) throw new Error(`Recipe import uses your AI recipe allowance. You have used ${limit.used} of ${limit.limit}.`);
      if (controller.signal.aborted) return;
      const result = await importSocialRecipe({ url: link, mealType: 'lunch_dinner',
        signal: controller.signal, onProgress: message => { if (active.current && !controller.signal.aborted) setProgress(message); } });
      if (!active.current || controller.signal.aborted) return;
      await recordUsage('ai_recipe');
      if (!active.current || controller.signal.aborted) return;
      setDraft(result);
    } catch (error) {
      if (active.current && !controller.signal.aborted) Alert.alert('Could not import recipe', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      if (request.current === controller) request.current = null;
      if (active.current) { setBusy(false); setProgress(''); }
    }
  };
  const discard = () => { if (savingRef.current) return; setDraft(null); };
  const save = async () => {
    if (!draft || savingRef.current) return;
    if (draft.certification.status !== 'certified') {
      Alert.alert('Cannot save recipe', 'Only recipes that meet SpiceStrong criteria can be saved.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const preference = await getDietPreference();
      if (filterRecipesForPreference([draft.recipe], preference).length === 0) throw new Error('This recipe conflicts with your diet preference. Change your Dietary Preferences before saving it.');
      await saveAIRecipe(draft.recipe);
      if (!active.current) return;
      router.replace({ pathname: '/screens/RecipeOverviewScreen', params: { recipeId: draft.recipe.id, quantityTier: '2-3 servings' } });
    } catch (error) {
      if (active.current) Alert.alert('Could not save recipe', error instanceof Error ? error.message : 'Please try again.');
    } finally { savingRef.current = false; if (active.current) setSaving(false); }
  };
  const approved = draft?.certification.status === 'certified';
  const statusColor = approved ? '#248044' : '#C83232';
  const decisionBody = draft && <>
    <Ionicons name={approved ? 'checkmark-circle' : 'close-circle'} size={30} color={statusColor} />
    <BrandCopy style={[styles.heading, { color: statusColor }]}>{CERTIFICATION_LABEL[draft.certification.status]}</BrandCopy>
    <Text style={[styles.body, { color: color.secondary }]}>{approved ? "Meets SpiceStrong recipe criteria. Nutrition is an estimate." : "Doesn’t meet SpiceStrong criteria, or approval could not be verified. This recipe cannot be saved."}</Text>
    {draft.certification.issues.map((issue, i) => <Text key={i} style={[styles.body, { color: color.secondary }]}>• {issue}</Text>)}
    {!!draft.recipe.reviewResult?.suggestions.length && <>
      <Text style={[styles.label, { color: color.text }]}>Suggested improvements</Text>
      {draft.recipe.reviewResult.suggestions.map((suggestion, i) => <Text key={i} style={[styles.body, { color: color.secondary }]}>• {suggestion}</Text>)}
    </>}
    {draft.warnings.length > 0 && <Text style={[styles.body, { color: color.secondary }]}>{draft.warnings.join('\n')}</Text>}
    <Text style={[styles.body, { color: color.secondary }]}>{draft.certification.status === 'certified' ? 'This recipe meets SpiceStrong criteria. Save it or cancel.' : 'Save is unavailable because this recipe does not meet SpiceStrong criteria or could not be verified. Cancel to try another recipe.'}</Text>
  </>;
  const stats = draft ? getCompletionStats(draft.recipe) : null;
  return <SafeAreaView style={[styles.screen, { backgroundColor: color.background }]}>
    <RecipeCreationHeader title="Social Recipe Import" />
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!draft ? <>
          <Text style={[styles.heading, { color: color.text }]}>Found something worth cooking?</Text>
          <Text style={[styles.body, { color: color.secondary }]}>Paste a public Facebook, YouTube, TikTok, Instagram, or recipe website link. The link must provide accessible ingredients, directions, and serving information.</Text>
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
          <Text style={[styles.small, { color: color.secondary }]}>Uses one AI recipe credit after a successful import. The original recipe is preserved; nothing is saved until you choose Save.</Text>
          {busy ? <View style={[styles.progress, { borderColor: color.border, backgroundColor: color.card }]}>
            <ProcessingRing color={color.primary} trackColor={color.border} size={104} expectedMs={45000} sublabel="Estimated progress · video analysis may take a few minutes" />
            <Text accessibilityLiveRegion="polite" style={[styles.body, { color: color.text, textAlign: 'center' }]}>{progress || 'Preparing import…'}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => request.current?.abort()} style={styles.secondaryButton}><Text style={{ color: color.danger }}>Cancel import</Text></TouchableOpacity>
          </View> : <TouchableOpacity accessibilityRole="button" onPress={beginImport} disabled={!url.trim()} style={[styles.button, { backgroundColor: color.primary, opacity: url.trim() ? 1 : 0.5 }]}><Text style={styles.buttonText}>Import Recipe</Text></TouchableOpacity>}
        </> : <>
          <View style={[styles.previewCard, { backgroundColor: color.card, borderColor: color.border }]}>
            {draft.recipe.sourceImageUrl
              ? <Image source={{ uri: draft.recipe.sourceImageUrl }} style={styles.previewImage} contentFit="cover" accessibilityLabel={draft.recipe.name} />
              : <View style={[styles.previewImage, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="restaurant-outline" size={38} color={color.primary} /></View>}
            <View style={{ flex: 1, padding: 12, gap: 8 }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: color.text }} numberOfLines={3}>{draft.recipe.name}</Text>
              <Text style={[styles.small, { color: color.secondary }]} numberOfLines={3}>{draft.recipe.description}</Text>
              <Text style={[styles.small, { color: color.secondary }]}>{draft.recipe.sourceLabel}</Text>
              <Text style={[styles.body, { color: color.text }]}>{stats && draft.recipe.aiNutrition ? `${stats.calories} kcal · ${stats.proteinG}g protein · ${stats.carbsG}g carbs · ${stats.fatG}g fat per serving` : 'Nutrition could not be verified.'}</Text>
            </View>
          </View>
          <View style={[styles.statusCard, { backgroundColor: color.card, borderColor: statusColor }]}>{decisionBody}</View>
          {approved && <TouchableOpacity accessibilityRole="button" onPress={save} disabled={saving} style={[styles.button, { backgroundColor: color.primary }]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Save Recipe</Text>}</TouchableOpacity>}
          <TouchableOpacity accessibilityRole="button" onPress={discard} disabled={saving} style={styles.secondaryButton}><Text style={{ color: color.danger, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>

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
  button: { minHeight: 50, padding: 15, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', padding: 10 },
  progress: { padding: 20, borderWidth: 1, borderRadius: 18, gap: 12 },
  statusCard: { padding: 20, borderWidth: 1, borderRadius: 20, gap: 12 }, step: { gap: 8, paddingBottom: 12 },
  previewCard: { flexDirection: 'row', borderRadius: 18, borderWidth: 1, overflow: 'hidden', minHeight: 170 },
  previewImage: { width: '40%', alignSelf: 'stretch' },
});


