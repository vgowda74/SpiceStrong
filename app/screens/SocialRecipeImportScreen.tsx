import { Typography } from '@/src/theme/typography';
import { RecipeImportProgress } from '@/components/RecipeImportProgress';
import SessionKeepAwake from '@/components/SessionKeepAwake';
import { BrandCopy } from '@/components/BrandName';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { RecipeCreationHeader, useRecipeCreationTheme } from '@/components/RecipeCreationHeader';
import { importSocialRecipe, normalizeRecipeUrl, type SocialRecipeDraft } from '@/services/socialRecipeImportService';
import { checkLimit, recordUsage } from '@/services/subscriptionService';
import { saveAIRecipe } from '@/services/recipeService';
import { accountId, readRecord } from '@/services/accountData';
import { generateAllRecipeImages, saveRecipeImages } from '@/services/imageGenerationService';
import type { SavedRecipe } from '@/src/store/recipes';
import { getCompletionStats } from '@/src/store/recipes';
import { filterRecipesForPreference, getDietPreference } from '@/src/utils/dietPreference';
import { RecipeImportTutorial, type ImportTutorialKind } from '@/components/RecipeImportTutorial';
import { exploreCategoryForVideo, getSavedWorkoutVideos, isNonMuscleWorkoutVideoCategory, saveWorkoutVideo, workoutVideoPlatform, WORKOUT_VIDEO_BODY_AREAS, WORKOUT_VIDEO_TYPES, WORKOUT_VIDEO_COVERAGES, musclesForWorkoutCategory, type WorkoutVideoCategory, type WorkoutVideoCoverage } from '@/services/workoutVideoLibraryService';

const CERTIFICATION_LABEL = { certified: 'SpiceStrong Approved', not_certified: 'SpiceStrong Rejected', unverified: 'SpiceStrong Not Verified' };

export default function SocialRecipeImportScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);
  const { sharedUrl, shareId, mode } = useLocalSearchParams<{ sharedUrl?: string; shareId?: string; mode?: string }>();
  const color = useRecipeCreationTheme();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [draft, setDraft] = useState<SocialRecipeDraft | null>(null);
  const [tutorial, setTutorial] = useState<ImportTutorialKind | null>(null);
  const [importMode, setImportMode] = useState<'recipe' | 'workout'>(mode === 'workout' ? 'workout' : 'recipe');
  const [workoutTitle, setWorkoutTitle] = useState('');
  const [workoutCategory, setWorkoutCategory] = useState<WorkoutVideoCategory>('Full body');
  const [workoutCoverage, setWorkoutCoverage] = useState<WorkoutVideoCoverage>('Full workout');
  const [workoutMuscle, setWorkoutMuscle] = useState('Chest');
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const workoutType = isNonMuscleWorkoutVideoCategory(workoutCategory) ? workoutCategory : 'Strength Training';
  const [savingWorkout, setSavingWorkout] = useState(false);
  const active = useRef(true);
  const request = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  useEffect(() => {
    if (typeof sharedUrl !== 'string' || savingRef.current) return;
    try {
      const link = normalizeRecipeUrl(sharedUrl);
      if (request.current) { setCancelling(true); request.current.abort(); }
      setDraft(null);
      setUrl(link);
      setImportMode('recipe');
    } catch {}
  }, [sharedUrl, shareId]);
  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort(); }; }, []);
  useEffect(() => {
    const listener = AppState.addEventListener('change', setAppState);
    return () => listener.remove();
  }, []);
  const fieldStyle = [styles.input, { color: color.text, borderColor: color.border, backgroundColor: color.card }];
  const beginImport = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setCancelling(false);
    setProgress('Preparing your import…');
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
      if (active.current) { setBusy(false); setCancelling(false); setProgress(''); }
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
      if (filterRecipesForPreference([draft.recipe], preference).length === 0) throw new Error('This recipe conflicts with your diet preference. Change your Dietary Choices before saving it.');
      const owner = await accountId();
      const recipe = draft.recipe;
      await saveAIRecipe(recipe);
      void (async () => {
        const images = await generateAllRecipeImages(recipe, recipe.sourceImageUrl);
        const latest = await readRecord<SavedRecipe>(owner, 'recipe', recipe.id);
        if (latest && latest.name === recipe.name && latest.steps.length === recipe.steps.length &&
          latest.steps.every((step, i) => step.title === recipe.steps[i].title && step.description === recipe.steps[i].description &&
            step.imagePrompt === recipe.steps[i].imagePrompt && !step.photoUri && !step.photoStorageUrl)) {
          await saveRecipeImages(recipe.id, images, owner);
        }
      })().catch(error => console.warn('[SpiceStrong] Imported recipe images could not be saved:', error));
      if (!active.current) return;
      router.replace({ pathname: '/screens/RecipeOverviewScreen', params: { recipeId: draft.recipe.id, quantityTier: '2-3 servings' } });
    } catch (error) {
      if (active.current) Alert.alert('Could not save recipe', error instanceof Error ? error.message : 'Please try again.');
    } finally { savingRef.current = false; if (active.current) setSaving(false); }
  };
  const importWorkout = async () => {
    if (savingWorkout) return;
    if (!url.trim()) { Alert.alert('Video link needed', 'Share or paste a public workout video link first.'); return; }
    if (!workoutTitle.trim()) { Alert.alert('Workout name needed', 'Add a short name so you can find this video in Explore Workouts.'); return; }
    const availableMuscles = musclesForWorkoutCategory(workoutCategory);
    const coverage = isNonMuscleWorkoutVideoCategory(workoutCategory) ? 'Full workout' : workoutCoverage;
    if (coverage === 'Specific muscle group' && !availableMuscles.includes(workoutMuscle)) {
      Alert.alert('Choose a muscle group', 'Select a muscle group that matches the workout category.'); return;
    }
    const platform = workoutVideoPlatform(url);
    if (!platform) { Alert.alert('Supported video link needed', 'Use a direct YouTube, Instagram, TikTok, or Facebook video link.'); return; }
    setSavingWorkout(true);
    try {
      const owner = await accountId();
      const existing = await getSavedWorkoutVideos(owner);
      const duplicate = existing.find(item => item.url === url.trim());
      if (duplicate) { Alert.alert('Already saved', 'This video is already in Explore Workouts.'); return; }
      await saveWorkoutVideo(owner, {
        id: `workout-video-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: workoutTitle.trim().slice(0, 100), url: url.trim(), platform,
        category: workoutCategory, coverage,
        ...(coverage === 'Specific muscle group' ? { muscle: workoutMuscle } : {}),
      });
      router.replace({ pathname: '/screens/DiscoverWorkoutsScreen', params: { category: exploreCategoryForVideo(workoutCategory) } });
    } catch (error) {
      Alert.alert('Could not import workout', error instanceof Error ? error.message : 'Please check the link and try again.');
    } finally { setSavingWorkout(false); }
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
    {busy && !cancelling && focused && appState === 'active' && <SessionKeepAwake scope="recipe-import" />}
    <RecipeCreationHeader title="Social Media Imports" titleSize={22} />
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {!draft && <View accessibilityRole="tablist" style={[styles.importTabs, { borderColor: color.border, backgroundColor: color.card }]}>
        {(['recipe', 'workout'] as const).map(mode => <TouchableOpacity key={mode} accessibilityRole="tab" accessibilityState={{ selected: importMode === mode }}
          onPress={() => setImportMode(mode)} style={[styles.importTab, importMode === mode && { backgroundColor: color.primary }]}>
          <Ionicons name={mode === 'recipe' ? 'restaurant-outline' : 'barbell-outline'} size={19} color={importMode === mode ? '#FFFFFF' : color.secondary} />
          <Text style={[styles.importTabText, { color: importMode === mode ? '#FFFFFF' : color.secondary }]}>{mode === 'recipe' ? 'Recipe' : 'Workout'}</Text>
        </TouchableOpacity>)}
      </View>}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!draft && importMode === 'recipe' ? <>
          <View style={[styles.platforms, { backgroundColor: color.background === '#FFFFFF' ? '#FCEADD' : '#352116' }]}>
            {([
              { label: 'Instagram', icon: 'logo-instagram', tint: '#D83F70' },
              { label: 'TikTok', icon: 'logo-tiktok', tint: '#151515' },
              { label: 'YouTube', icon: 'logo-youtube', tint: '#F00016' },
              { label: 'Facebook', icon: 'logo-facebook', tint: '#1877F2' },
            ] as const).map(item => <View key={item.label} accessible accessibilityLabel={item.label} style={[styles.platformTile, { backgroundColor: color.card, borderColor: color.border }]}>
              <View style={[styles.platformIcon, { backgroundColor: item.tint }]}><Ionicons name={item.icon} size={27} color="#FFFFFF" /></View>
              <Text style={[styles.platformName, { color: color.text }]}>{item.label}</Text>
            </View>)}
          </View>
          <View style={styles.tutorials}>
            {([{ kind: 'copy', label: 'Watch how to copy a link' }, { kind: 'share', label: 'Watch how to share to SpiceStrong' }] as const).map(item =>
              <TouchableOpacity key={item.kind} accessibilityRole="button" accessibilityLabel={`${item.label}. Opens video tutorial.`} onPress={() => setTutorial(item.kind)}
                style={[styles.tutorialButton, { backgroundColor: color.card, borderColor: color.border }]} activeOpacity={0.8}>
                <Ionicons name="play-circle" size={29} color={color.primary} />
                <Text style={[styles.tutorialLabel, { color: color.text }]}>{item.label}</Text>
                <Ionicons name="chevron-forward" size={20} color={color.primary} />
              </TouchableOpacity>)}
          </View>
          <Text style={[styles.linkLabel, { color: color.primary }]}>RECIPE LINK</Text>
          <TextInput accessibilityLabel="Recipe or social media link" style={fieldStyle} value={url} onChangeText={setUrl} placeholder="Paste a social post or recipe website link" placeholderTextColor={color.secondary} autoCapitalize="none" autoCorrect={false} maxLength={2048} keyboardType="url" editable={!busy} />
          {busy ? <View style={[styles.progress, { borderColor: color.border, backgroundColor: color.card }]}>
            <RecipeImportProgress message={cancelling ? 'Cancelling import…' : progress || 'Preparing your import…'} running={!cancelling && focused && appState === 'active'} />
            <TouchableOpacity accessibilityRole="button" disabled={cancelling} accessibilityState={{ disabled: cancelling }} onPress={() => { setCancelling(true); request.current?.abort(); }} style={styles.secondaryButton}><Text style={{ color: color.danger }}>{cancelling ? 'Cancelling…' : 'Cancel import'}</Text></TouchableOpacity>
          </View> : <TouchableOpacity accessibilityRole="button" onPress={beginImport} disabled={!url.trim()} style={[styles.button, styles.importButton, { backgroundColor: color.primary, opacity: url.trim() ? 1 : 0.5 }]}><Ionicons name="sparkles" size={22} color="#FFFFFF" /><Text style={styles.buttonText}>Import Recipe</Text></TouchableOpacity>}
          <Text style={[styles.small, { color: color.secondary }]}>Use a public post or recipe website with accessible ingredients, directions, and servings. One AI recipe credit is used after a successful import. Review before saving.</Text>
        </> : !draft ? <>
          <View style={[styles.workoutImportCard, { backgroundColor: color.card, borderColor: color.border }]}>
            <View style={[styles.workoutImportIcon, { backgroundColor: color.background, borderColor: color.border }]}>
              <Ionicons name="videocam-outline" size={24} color={color.primary} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[styles.heading, { color: color.text, fontSize: Typography.cardTitle, lineHeight: 24 }]}>Add a workout video</Text>
              <Text style={[styles.body, { color: color.secondary, fontSize: Typography.caption, lineHeight: 18 }]}>Choose how this video should be categorized. SpiceStrong won’t guess from the video.</Text>
            </View>
          </View>
          <Text style={[styles.linkLabel, { color: color.primary }]}>VIDEO LINK</Text>
          <TextInput accessibilityLabel="Workout video link" style={fieldStyle} value={url} onChangeText={setUrl} placeholder="Paste a public workout video link" placeholderTextColor={color.secondary} autoCapitalize="none" autoCorrect={false} maxLength={2048} keyboardType="url" />
          <Text style={[styles.label, { color: color.text }]}>Workout name</Text>
          <TextInput accessibilityLabel="Workout video name" style={fieldStyle} value={workoutTitle} onChangeText={setWorkoutTitle} placeholder="For example, upper-body workout" placeholderTextColor={color.secondary} maxLength={100} />
          <Text style={[styles.label, { color: color.text }]}>Workout category</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Workout category: ${workoutType}`} accessibilityHint="Choose a workout category" onPress={() => setCategoryPickerOpen(true)} style={[fieldStyle, styles.categorySelect]}>
            <Text style={{ flex: 1, color: color.text, fontFamily: Typography.fontFamily, fontSize: Typography.body }}>{workoutType}</Text>
            <Ionicons name="chevron-down" size={20} color={color.secondary} />
          </TouchableOpacity>
          {!isNonMuscleWorkoutVideoCategory(workoutCategory) && <>
            <Text style={[styles.label, { color: color.text }]}>Body area</Text>
            <View style={styles.choiceGrid}>{WORKOUT_VIDEO_BODY_AREAS.map(area => <TouchableOpacity key={area} accessibilityRole="radio" accessibilityState={{ selected: workoutCategory === area }} onPress={() => {
              setWorkoutCategory(area); const muscles = musclesForWorkoutCategory(area);
              if (!muscles.includes(workoutMuscle)) setWorkoutMuscle(muscles[0] ?? '');
            }} style={[styles.choiceChip, { borderColor: color.border, backgroundColor: workoutCategory === area ? color.primary : color.card }]}>
              <Text style={{ color: workoutCategory === area ? '#FFFFFF' : color.text, fontFamily: Typography.fontFamily, fontWeight: '700' }}>{area}</Text>
            </TouchableOpacity>)}</View>
            <Text style={[styles.label, { color: color.text }]}>Video type</Text>
            <View style={styles.choiceGrid}>{WORKOUT_VIDEO_COVERAGES.map(coverage => <TouchableOpacity key={coverage} accessibilityRole="radio" accessibilityState={{ selected: workoutCoverage === coverage }} onPress={() => setWorkoutCoverage(coverage)} style={[styles.choiceChip, { borderColor: color.border, backgroundColor: workoutCoverage === coverage ? color.primary : color.card }]}>
              <Text style={{ color: workoutCoverage === coverage ? '#FFFFFF' : color.text, fontFamily: Typography.fontFamily, fontWeight: '700' }}>{coverage}</Text>
            </TouchableOpacity>)}</View>
          </>}
          {workoutCoverage === 'Specific muscle group' && !isNonMuscleWorkoutVideoCategory(workoutCategory) && <>
            <Text style={[styles.label, { color: color.text }]}>Choose a muscle group</Text>
            <View style={styles.choiceGrid}>{musclesForWorkoutCategory(workoutCategory).map(muscle => <TouchableOpacity key={muscle} accessibilityRole="radio" accessibilityState={{ selected: workoutMuscle === muscle }} onPress={() => setWorkoutMuscle(muscle)} style={[styles.choiceChip, { borderColor: color.border, backgroundColor: workoutMuscle === muscle ? color.primary : color.card }]}>
              <Text style={{ color: workoutMuscle === muscle ? '#FFFFFF' : color.text, fontFamily: Typography.fontFamily, fontWeight: '700' }}>{muscle}</Text>
            </TouchableOpacity>)}</View>
          </>}
          <TouchableOpacity accessibilityRole="button" onPress={() => void importWorkout()} disabled={savingWorkout} style={[styles.button, styles.importButton, { backgroundColor: color.primary, opacity: savingWorkout ? 0.6 : 1 }]}>
            {savingWorkout ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="download-outline" size={22} color="#FFFFFF" /><Text style={styles.buttonText}>Import Workout</Text></>}
          </TouchableOpacity>
          <Text style={[styles.small, { color: color.secondary }]}>Saved in Explore Workouts under its category. Warm-up and Cool-down appear in Stretch & Flex.</Text>
        </> : <>
          <View style={[styles.previewCard, { backgroundColor: color.card, borderColor: color.border }]}>
            {draft.recipe.sourceImageUrl
              ? <Image source={{ uri: draft.recipe.sourceImageUrl }} style={styles.previewImage} contentFit="cover" accessibilityLabel={draft.recipe.name} />
              : <View style={[styles.previewImage, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="restaurant-outline" size={38} color={color.primary} /></View>}
            <View style={{ flex: 1, padding: 12, gap: 8 }}>
              <Text style={{ fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: color.text }} numberOfLines={3}>{draft.recipe.name}</Text>
              <Text style={[styles.small, { color: color.secondary }]} numberOfLines={3}>{draft.recipe.description}</Text>
              <Text style={[styles.small, { color: color.secondary }]}>{draft.recipe.sourceLabel}</Text>
              <Text style={[styles.body, { color: color.text }]}>{stats && draft.recipe.aiNutrition ? `${stats.calories} kcal · ${stats.proteinG}g protein · ${stats.carbsG}g carbs · ${stats.fatG}g fat per serving` : 'Nutrition could not be verified.'}</Text>
            </View>
          </View>
          <View style={[styles.statusCard, { backgroundColor: color.card, borderColor: statusColor }]}>{decisionBody}</View>
          {approved && <TouchableOpacity accessibilityRole="button" onPress={save} disabled={saving} style={[styles.button, { backgroundColor: color.primary }]}>{saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Save Recipe</Text>}</TouchableOpacity>}
          <TouchableOpacity accessibilityRole="button" onPress={discard} disabled={saving} style={styles.secondaryButton}><Text style={{ fontFamily: Typography.fontFamily, color: color.danger, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
    {tutorial && <RecipeImportTutorial kind={tutorial} onClose={() => setTutorial(null)} />}
    <Modal visible={categoryPickerOpen} transparent animationType="fade" onRequestClose={() => setCategoryPickerOpen(false)}>
      <View style={styles.modalBackdrop}><View style={[styles.categoryModal, { backgroundColor: color.card, borderColor: color.border }]}>
        <Text style={[styles.heading, { color: color.text }]}>Choose a category</Text>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 8 }}>
        {WORKOUT_VIDEO_TYPES.map(type => <TouchableOpacity key={type} accessibilityRole="radio" accessibilityState={{ selected: workoutType === type }} onPress={() => {
          const category: WorkoutVideoCategory = type === 'Strength Training' ? 'Full body' : type;
          setWorkoutCategory(category);
          if (isNonMuscleWorkoutVideoCategory(category)) { setWorkoutCoverage('Full workout'); setWorkoutMuscle(''); }
          const muscles = musclesForWorkoutCategory(category);
          if (muscles.length && !muscles.includes(workoutMuscle)) setWorkoutMuscle(muscles[0]);
          setCategoryPickerOpen(false);
        }} style={[styles.categoryOption, { borderColor: color.border }]}>
          <Text style={[styles.body, { flex: 1, color: color.text }]}>{type}</Text>
          {workoutType === type && <Ionicons name="checkmark-circle" size={22} color={color.primary} />}
        </TouchableOpacity>)}
        </ScrollView>
        <TouchableOpacity accessibilityRole="button" onPress={() => setCategoryPickerOpen(false)} style={styles.secondaryButton}><Text style={{ color: color.primary, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
      </View></View>
    </Modal>

  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: 20, paddingTop: 4, gap: 14, paddingBottom: 40 },
  importTabs: { flexDirection: 'row', gap: 6, marginHorizontal: 20, marginTop: 2, marginBottom: 10, padding: 5, borderRadius: 16, borderWidth: 1 },
  importTab: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 12, paddingHorizontal: 10 },
  importTabText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700' },
  workoutImportCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderRadius: 16 },
  workoutImportIcon: { width: 42, height: 42, borderWidth: 1, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  choiceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceChip: { minHeight: 42, paddingHorizontal: 13, paddingVertical: 10, borderWidth: 1, borderRadius: 20, justifyContent: 'center' },
  categorySelect: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.62)', justifyContent: 'center', padding: 20 },
  categoryModal: { width: '100%', maxHeight: '88%', borderWidth: 1, borderRadius: 20, padding: 18, gap: 8 },
  categoryOption: { minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  heading: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', lineHeight: 30 }, body: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 22 },
  small: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, lineHeight: 19 }, label: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600', marginTop: 6 },
  platforms: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, padding: 16, borderRadius: 22, marginBottom: 12 },
  platformTile: { width: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 8, paddingVertical: 13, borderRadius: 13, borderWidth: 1 },
  platformIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  platformName: { fontFamily: Typography.fontFamily, flexShrink: 1, fontSize: Typography.label, fontWeight: '700' },
  tutorials: { gap: 16, marginBottom: 12 },
  tutorialButton: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 40, paddingHorizontal: 14, paddingVertical: 16, minHeight: 64, shadowColor: '#000000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 12, elevation: 2 },
  tutorialLabel: { fontFamily: Typography.fontFamily, flex: 1, fontSize: Typography.body, lineHeight: 22, fontWeight: '600' },
  linkLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600', letterSpacing: 1, marginTop: 2 },
  input: { fontFamily: Typography.fontFamily, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, fontSize: Typography.body, minHeight: 58 },
  importButton: { flexDirection: 'row', gap: 10, marginTop: 16, minHeight: 62, borderRadius: 22 },
  button: { minHeight: 50, padding: 15, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
  secondaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', padding: 10 },
  progress: { padding: 20, borderWidth: 1, borderRadius: 18, gap: 12 },
  statusCard: { padding: 20, borderWidth: 1, borderRadius: 20, gap: 12 }, step: { gap: 8, paddingBottom: 12 },
  previewCard: { flexDirection: 'row', borderRadius: 18, borderWidth: 1, overflow: 'hidden', minHeight: 170 },
  previewImage: { width: '40%', alignSelf: 'stretch' },
});


