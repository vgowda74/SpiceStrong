import { Typography } from '@/src/theme/typography';
import { accountId, assertAccount } from '@/services/accountData';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
/**
 * AddRecipeScreen.tsx — Full 5-step recipe creation wizard.
 * Allows users to submit their own recipes with photos, voice input, and auto nutrition.
 *
 * Steps: Basics → Ingredients → Cooking Steps → Hero Image → Review & Submit
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet, TextInput,
  Alert, Platform, ActivityIndicator, KeyboardAvoidingView,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { type QuantityTier, type IngredientsByTier, type CookingStep, type SavedRecipe, saveRecipe, getRecipeById, getCompletionStats } from '../../src/store/recipes';
import { calculateManualRecipeNutrition, nutritionIngredientKey } from '@/services/manualRecipeNutritionService';
import { prepareManualCookingSteps } from '@/services/manualCookingSteps';
import { ServingSelector } from '@/components/ServingSelector';
import { ManualNutritionFields, emptyNutritionFields, nutritionFieldsFrom, readManualNutrition } from '@/components/ManualNutritionFields';
import { recipeIngredients, recipeSteps, scaleIngredientQuantity, scaleRecipeInstruction } from '@/src/utils/recipeServings';
import { saveAIRecipe, uploadRecipeHeroImage, uploadStepImage, updateRecipeStatus } from '../../services/recipeService';
import { generateAllRecipeImages, saveRecipeImages, loadRecipeImages } from '../../services/imageGenerationService';
import { submitRecipeForReview, reviewRecipe } from '../../services/recipeReviewService';
import { INGREDIENT_MAP, CATEGORY_EMOJI } from '../../src/data/ingredientMapping';
import { PROTEINS } from '../../src/theme';
import { filterProteinsForPreference, filterRecipesForPreference, getDietPreference, isNonVegProteinId, type DietPreference } from '../../src/utils/dietPreference';
import VoiceInput from '../../components/VoiceInput';
import { HomeButton } from '../../components/HomeButton';

type WizardStep = 'basics' | 'ingredients' | 'steps' | 'hero' | 'review';
const WIZARD_STEPS: WizardStep[] = ['basics', 'ingredients', 'steps', 'hero', 'review'];
const STEP_LABELS = ['Basics', 'Ingredients', 'Steps', 'Photo', 'Review'];

const MEAL_TYPES = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch_dinner', label: 'Lunch / Dinner' },
  { key: 'snack_dessert', label: 'Snack / Dessert' },
] as const;

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;

const CUISINES = ['Indian', 'Thai', 'Mediterranean', 'Chinese', 'Mexican', 'American', 'Other'];

function defaultIngredientsByTier(): IngredientsByTier {
  return { '2-3 servings': [{ name: '', quantity: '' }], '4-6 servings': [] };
}

export default function AddRecipeScreen() {
  const themeColor = useAppThemeColor();
  const { theme } = useAppTheme();
  const themedStyles = useThemedStyles(baseStyles);
  const styles = theme === 'performance' ? {
    ...themedStyles,
    screen: [themedStyles.screen, lightStyles.screen],
    headerTitle: [themedStyles.headerTitle, lightStyles.text],
    input: [themedStyles.input, lightStyles.text, lightStyles.input],
    readOnlyText: [themedStyles.readOnlyText, lightStyles.text],
    stepLabel: [themedStyles.stepLabel, lightStyles.text],
    reviewStepTitle: [themedStyles.reviewStepTitle, lightStyles.text],
    sectionSub: [themedStyles.sectionSub, lightStyles.secondaryText],
    proteinChipText: [themedStyles.proteinChipText, lightStyles.secondaryText],
    chipText: [themedStyles.chipText, lightStyles.secondaryText],
    tierTabText: [themedStyles.tierTabText, lightStyles.secondaryText],
    progressLabel: [themedStyles.progressLabel, lightStyles.secondaryText],
    miniLabel: [themedStyles.miniLabel, lightStyles.secondaryText],
    heroPickerSub: [themedStyles.heroPickerSub, lightStyles.secondaryText],
    reviewDescription: [themedStyles.reviewDescription, lightStyles.secondaryText],
    reviewMetaItem: [themedStyles.reviewMetaItem, lightStyles.secondaryText],
    reviewIngredient: [themedStyles.reviewIngredient, lightStyles.secondaryText],
    reviewStepDesc: [themedStyles.reviewStepDesc, lightStyles.secondaryText],
    disclaimerText: [themedStyles.disclaimerText, lightStyles.secondaryText],
    proteinChip: [themedStyles.proteinChip, lightStyles.surface],
    chip: [themedStyles.chip, lightStyles.surface],
    tierTab: [themedStyles.tierTab, lightStyles.surface],
    stepCard: [themedStyles.stepCard, lightStyles.surface],
    reviewCard: [themedStyles.reviewCard, lightStyles.surface],
    disclaimer: [themedStyles.disclaimer, lightStyles.surface],
    saveDraftBtn: [themedStyles.saveDraftBtn, lightStyles.surface],
    proteinChipActive: [themedStyles.proteinChipActive, lightStyles.activeSurface],
    chipActive: [themedStyles.chipActive, lightStyles.activeSurface],
    tierTabActive: [themedStyles.tierTabActive, lightStyles.activeSurface],
    progressDotActive: [themedStyles.progressDotActive, lightStyles.activeSurface],
    proteinChipTextActive: [themedStyles.proteinChipTextActive, lightStyles.blueText],
    chipTextActive: [themedStyles.chipTextActive, lightStyles.blueText],
    tierTabTextActive: [themedStyles.tierTabTextActive, lightStyles.blueText],
    progressLabelActive: [themedStyles.progressLabelActive, lightStyles.blueText],
    nextBtnText: [themedStyles.nextBtnText, lightStyles.onPrimary],
    submitBtnText: [themedStyles.submitBtnText, lightStyles.onPrimary],
    publishBtnText: [themedStyles.publishBtnText, lightStyles.onPrimary],
    stepBadgeText: [themedStyles.stepBadgeText, lightStyles.onPrimary],
    reviewStepBadgeText: [themedStyles.reviewStepBadgeText, lightStyles.onPrimary],
    stepPhotoOverlayText: [themedStyles.stepPhotoOverlayText, lightStyles.onPrimary],
    heroOverlayText: [themedStyles.heroOverlayText, lightStyles.onPrimary],
    readOnlyField: [themedStyles.readOnlyField, lightStyles.readOnly],
    bottomBar: [themedStyles.bottomBar, lightStyles.bottomBar],
    backBtn: [themedStyles.backBtn, lightStyles.backBtn],
    progressDot: [themedStyles.progressDot, lightStyles.progressDot],
    progressDotText: [themedStyles.progressDotText, lightStyles.secondaryText2],
    saveDraftBtnText: [themedStyles.saveDraftBtnText, lightStyles.darkText],
  } : themedStyles;
  const router = useRouter();
  const params = useLocalSearchParams<{
    proteinId: string;
    proteinName: string;
    proteinEmoji: string;
    editRecipeId?: string;
    fromMenu?: string;
    copyAsNew?: string;
    copyId?: string;
  }>();
  const { proteinEmoji } = params;
  const isCopyAsNew = params.copyAsNew === 'true';
  const isEditing = !!params.editRecipeId;

  // Protein can be overridden when coming from menu (user picks or Claude detects)
  const [proteinId, setProteinId] = useState(params.proteinId || '');
  const [proteinName, setProteinName] = useState(params.proteinName || '');
  const [selectedProteinEmoji, setSelectedProteinEmoji] = useState(params.proteinEmoji || '🍽');
  const [dietPreference, setDietPreferenceState] = useState<DietPreference | null>('veg');

  // Wizard state
  const [currentStep, setCurrentStep] = useState<WizardStep>('basics');
  const [submitting, setSubmitting] = useState(false);
  const [preparingSteps, setPreparingSteps] = useState(false);
  const stepRequest = useRef(0);
  const reviewedStepsKey = useRef('');
  useEffect(() => () => { stepRequest.current++; }, []);

  // Step 1: Basics
  const [recipeName, setRecipeName] = useState('');
  const [description, setDescription] = useState('');
  const [mealType, setMealType] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<string | null>(null);
  const [cookTime, setCookTime] = useState('');
  const [cuisine, setCuisine] = useState<string | null>(null);

  // Step 2: Ingredients
  const [ingredientsByTier, setIngredientsByTier] = useState<IngredientsByTier>(defaultIngredientsByTier);
  const selectedTier: QuantityTier = '2-3 servings';
  const [recipeServings, setRecipeServings] = useState(1);
  const [manualNutritionEnabled, setManualNutritionEnabled] = useState(false);
  const [manualNutritionFields, setManualNutritionFields] = useState(emptyNutritionFields);

  // Step 3: Cooking Steps
  const [steps, setSteps] = useState<(CookingStep & { photoUri?: string })[]>([
    { title: '', description: '', emoji: '🔥' },
  ]);

  // Step 4: Hero Image
  const [heroImageUri, setHeroImageUri] = useState<string | null>(null);
  // Nutrition from Edamam
  const [extractedNutrition, setExtractedNutrition] = useState<{ calories: number; proteinG: number; carbsG: number; fatG: number; fiberG: number; sugarG: number; sodiumMg: number } | null>(null);
  const allowedProteins = filterProteinsForPreference(PROTEINS, dietPreference);

  // ── Load existing recipe when editing ──
  useFocusEffect(useCallback(() => {
    let active = true;
    setDietPreferenceState('veg');
    void getDietPreference().then((preference) => {
      if (!active) return;
      setDietPreferenceState(preference);
      if (preference === 'veg' && isNonVegProteinId(proteinId)) {
        const fallback = PROTEINS.find((p) => p.id === 'paneer') ?? PROTEINS.find((p) => p.category === 'VEG');
        if (fallback) {
          setProteinId(fallback.id);
          setProteinName(fallback.name);
          setSelectedProteinEmoji(fallback.emoji);
        }
      }
    });
    return () => { active = false; };
  }, [proteinId]));

  useEffect(() => {
    if (!params.editRecipeId) return;
    (async () => {
      const existing = await getRecipeById(params.editRecipeId!);
      if (!existing) return;

      // Populate basics
      setRecipeName(existing.name);
      setDescription(existing.description || '');
      setMealType(existing.mealType || null);
      setDifficulty(existing.difficulty || null);
      setCookTime(existing.timeMinutes ? `${existing.timeMinutes} min` : '');
      setCuisine(existing.cuisine || null);
      if (existing.manualNutritionPerServing) {
        setManualNutritionEnabled(true);
        setManualNutritionFields(nutritionFieldsFrom(existing.manualNutritionPerServing));
      }

      // Populate ingredients
      if (existing.ingredients) {
        setIngredientsByTier({ '2-3 servings': recipeIngredients(existing, 1), '4-6 servings': [] });
        const stats = getCompletionStats(existing);
        if (stats.calories > 0) setExtractedNutrition({ calories: stats.calories, proteinG: stats.proteinG, carbsG: stats.carbsG, fatG: stats.fatG, fiberG: stats.fiberG, sugarG: stats.sugarG, sodiumMg: stats.sodiumMg });
      }

      // Populate steps
      if (existing.steps?.length > 0) {
        setSteps(recipeSteps(existing, 1).map(s => ({
          ...s,
          photoUri: (s as any).photoUri || (s as any).photoStorageUrl || undefined,
        })));
      }

      // Load images
      const imgs = await loadRecipeImages(params.editRecipeId!);
      if (imgs?.dishImage) setHeroImageUri(imgs.dishImage);
      if (imgs?.stepImages) {
        setSteps(prev => prev.map((s, i) => ({
          ...s,
          photoUri: s.photoUri || imgs.stepImages[String(i)] || undefined,
        })));
      }
    })();
  }, [params.editRecipeId]);

  // --- Helpers ---
  const currentStepIndex = WIZARD_STEPS.indexOf(currentStep);

  const currentIngredients = ingredientsByTier[selectedTier];
  const changeServings = (count: number) => {
    const factor = count / recipeServings;
    setSteps(previous => previous.map(step => ({ ...step, description: scaleRecipeInstruction(step.description, factor) })));
    setIngredientsByTier(previous => ({ '2-3 servings': previous['2-3 servings'].map(item => ({ ...item, quantity: scaleIngredientQuantity(item.quantity, factor) })), '4-6 servings': [] }));
    setExtractedNutrition(previous => previous ? Object.fromEntries(Object.entries(previous).map(([key, value]) => [key, value * factor])) as typeof previous : null);
    setRecipeServings(count);
  };

  const addIngredient = () => {
    setIngredientsByTier(prev => ({
      ...prev,
      [selectedTier]: [...prev[selectedTier], { name: '', quantity: '' }],
    }));
  };

  const updateIngredient = (tier: QuantityTier, index: number, field: 'name' | 'quantity', value: string) => {
    setIngredientsByTier(prev => {
      const list = [...prev[tier]];
      if (list[index]) list[index] = { ...list[index], [field]: value };
      return { ...prev, [tier]: list };
    });
  };

  const removeIngredient = (tier: QuantityTier, index: number) => {
    setIngredientsByTier(prev => {
      const list = prev[tier].filter((_, i) => i !== index);
      return { ...prev, [tier]: list.length > 0 ? list : [{ name: '', quantity: '' }] };
    });
  };

  const addStep = () => {
    setSteps([...steps, { title: '', description: '', emoji: '🍳' }]);
  };

  const updateStep = (index: number, field: string, value: string | number) => {
    setSteps(previous => previous.map((step, i) => i === index
      ? { ...step, [field]: value, imagePrompt: field === 'title' || field === 'description' ? undefined : step.imagePrompt }
      : step));
  };

  const removeStep = (index: number) => {
    if (steps.length <= 1) return;
    setSteps(steps.filter((_, i) => i !== index));
  };

  // --- Image Picker ---
  const pickImage = useCallback(async (source: 'camera' | 'gallery'): Promise<string | null> => {
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: false,
    };

    let result;
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera Permission', 'Please enable camera access in Settings.');
        return null;
      }
      result = await ImagePicker.launchCameraAsync(options);
    } else {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Photo Library Permission', 'Please enable photo access in Settings.');
        return null;
      }
      result = await ImagePicker.launchImageLibraryAsync(options);
    }

    if (!result.canceled && result.assets[0]) {
      return result.assets[0].uri;
    }
    return null;
  }, []);

  const showImagePicker = useCallback(async (onSelect: (uri: string) => void) => {
    Alert.alert('Add Photo', 'Choose a source', [
      { text: 'Camera', onPress: async () => { const uri = await pickImage('camera'); if (uri) onSelect(uri); } },
      { text: 'Gallery', onPress: async () => { const uri = await pickImage('gallery'); if (uri) onSelect(uri); } },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }, [pickImage]);

  // --- Validation ---
  const validateStep = (): boolean => {
    switch (currentStep) {
      case 'basics':
        if (!recipeName.trim()) { Alert.alert('Missing Info', 'Please enter a recipe name.'); return false; }
        if (!mealType) { Alert.alert('Missing Info', 'Please select a meal type.'); return false; }
        if (!difficulty) { Alert.alert('Missing Info', 'Please select difficulty.'); return false; }
        return true;
      case 'ingredients':
        const validIngs = ingredientsByTier['2-3 servings'].filter(i => i.name.trim());
        if (validIngs.length < 2) { Alert.alert('Missing Info', 'Please add at least 2 ingredients.'); return false; }
        return true;
      case 'steps':
        if (!steps[0]?.description?.trim()) { Alert.alert('Missing Info', 'Please add at least one cooking step.'); return false; }
        return true;
      case 'hero':
        if (!heroImageUri) { Alert.alert('Missing Photo', 'Please add a photo of the finished dish.'); return false; }
        return true;
      default:
        return true;
    }
  };

  const goNext = async () => {
    if (!validateStep()) return;
    if (currentStep === 'steps') {
      const authored = steps.filter(s => s.description.trim());
      const key = (list: CookingStep[]) => JSON.stringify([recipeName, description, currentIngredients, list]);
      if (reviewedStepsKey.current !== key(authored)) {
        const request = ++stepRequest.current;
        setPreparingSteps(true);
        try {
          const prepared = await prepareManualCookingSteps(recipeName, currentIngredients, authored, description);
          if (request !== stepRequest.current) return;
          setSteps(prepared);
          reviewedStepsKey.current = key(prepared);
        } catch {
          if (request !== stepRequest.current) return;
          Alert.alert('Cooking directions', 'Your original steps are ready to review. Automatic formatting was unavailable.');
        } finally {
          if (request === stepRequest.current) setPreparingSteps(false);
        }
      }
    }
    const next = WIZARD_STEPS[currentStepIndex + 1];
    if (next) setCurrentStep(next);
  };

  const goBack = () => {
    stepRequest.current++;
    setPreparingSteps(false);
    if (currentStep === 'basics') {
      router.back();
      return;
    }
    let prevIdx = currentStepIndex - 1;
    const prev = WIZARD_STEPS[prevIdx];
    if (prev) setCurrentStep(prev);
  };

  // --- Submit ---
  const handleSubmit = async (publish: boolean = false) => {
    let manualNutrition;
    try { manualNutrition = readManualNutrition(manualNutritionEnabled, manualNutritionFields); }
    catch (error) { Alert.alert('Check nutrition', error instanceof Error ? error.message : 'Check your per-serving values.'); return; }
    setSubmitting(true);
    try {
      const owner = await accountId();
      const recipeId = isCopyAsNew ? (params.copyId || `copy-${Date.now()}`) : isEditing ? params.editRecipeId! : `user-${Date.now()}`;
      const timeMatch = cookTime.match(/(\d+)/);
      const timeMinutes = timeMatch ? parseInt(timeMatch[1], 10) : undefined;

      const finalProteinId = proteinId || 'my_recipes';
      const finalProteinName = proteinName || 'My Recipes';
      const finalProteinEmoji = selectedProteinEmoji || '🍽';

      let recipe: SavedRecipe = {
        id: recipeId,
        name: recipeName.trim(),
        proteinId: finalProteinId,
        proteinName: finalProteinName,
        proteinEmoji: finalProteinEmoji,
        description: description.trim() || undefined,
        ingredients: { ...ingredientsByTier, '4-6 servings': ingredientsByTier['2-3 servings'].map(item => ({ ...item, quantity: scaleIngredientQuantity(item.quantity, 2) })) },
        servingBasis: { ingredients: recipeServings, nutrition: recipeServings },
        steps: steps.filter(s => s.description.trim()),
        chefTip: `User recipe — ${finalProteinName}`,
        createdAt: Date.now(),
        mealType: mealType as any,
        difficulty: difficulty as any,
        cuisine: cuisine || undefined,
        timeMinutes,
        status: 'ready' as const,
        source: 'user' as const,
        aiNutrition: extractedNutrition || undefined,
        manualNutritionPerServing: manualNutrition,
      };

      if (!filterRecipesForPreference([recipe], await getDietPreference()).length) {
        Alert.alert('Vegetarian Mode', 'This recipe includes non-vegetarian ingredients. Update the recipe or your Dietary Choices before saving.');
        return;
      }
      // Nutrition is independent of image generation and community approval.
      recipe = await calculateManualRecipeNutrition(recipe);
      const nutritionNotice = recipe.nutritionCalculation?.status === 'unavailable' ? '\n\nNutrition is not available yet. Open the recipe and tap Calculate Nutrition to retry.' : '\n\nCalories and macros have been calculated per serving.';
      const savePersonalRecipe = async () => {
        await assertAccount(owner);
        if (!filterRecipesForPreference([recipe], await getDietPreference()).length) {
          throw new Error('This recipe no longer matches your Dietary Choices.');
        }
        const photos = Object.fromEntries(recipe.steps.flatMap((step, i) => step.photoUri ? [[String(i), step.photoUri]] : []));
        if (heroImageUri || Object.keys(photos).length) {
          await saveRecipeImages(recipeId, { dishImage: heroImageUri, ingredientImages: {}, stepImages: photos });
        }
        await assertAccount(owner);
        await saveRecipe(recipe);
      };
      if (publish) {
        const reviewResult = await reviewRecipe(recipe as any);

        if (!reviewResult.approved) {
          const issueList = reviewResult.issues.slice(0, 3).join('\n• ');
          const suggestions = reviewResult.suggestions.slice(0, 2);
          // Build friendly, actionable feedback — deduplicated
          const seen = new Set<string>();
          const friendlyIssues = reviewResult.issues.slice(0, 6).map((issue) => {
            let friendly = '';
            if (issue.includes('Too many ingredients')) friendly = '📝 Simplify to 15 or fewer ingredients';
            else if (issue.includes('Too few steps')) friendly = '📝 Add more detailed steps (at least 4)';
            else if (issue.includes('Too many steps')) friendly = '📝 Combine some steps (maximum 8)';
            else if (issue.includes('Vague quantity') || issue.includes('Missing quantity')) friendly = '📏 Use exact measurements for all ingredients';
            else if (issue.includes('description') || issue.includes('Description')) friendly = '✏️ Add a description mentioning the protein';
            else if (issue.includes('protein density') || issue.includes('6.4')) friendly = '💪 Add more protein to meet the 6.4g/100cal standard';
            else friendly = `📝 ${issue}`;
            if (seen.has(friendly)) return null;
            seen.add(friendly);
            return friendly;
          }).filter(Boolean);
          const friendlyList = friendlyIssues.join('\n');

          Alert.alert(
            'Just a Few Tweaks 💪',
            `"${recipeName}" is a great recipe! To publish on SpiceStrong, please adjust:\n\n${friendlyList}${suggestions.length > 0 ? '\n\n💡 ' + suggestions[0] : ''}`,
            [
              { text: 'Save & Fix Later', onPress: async () => {
                await savePersonalRecipe();
                Alert.alert('Saved! 💾', `"${recipeName}" is saved. Edit and publish when ready.`, [{ text: 'OK', onPress: () => router.back() }]);
              }},
              { text: 'Fix Now', style: 'cancel' },
            ],
          );
          setSubmitting(false);
          return;
        }

        // Passed validation — save and publish
        await savePersonalRecipe();
        Alert.alert(
          'Published! 🎉',
          `"${recipeName}" passed quality review and is now being shared with the community!`,
          [{ text: 'OK', onPress: () => router.back() }],
        );
      } else {
        // ── SAVE FLOW: save locally without validation ──
        await savePersonalRecipe();
        Alert.alert(
          'Saved! 💾',
          `"${recipeName}" has been saved to your recipes.${nutritionNotice}`,
          [{ text: 'OK', onPress: () => router.back() }],
        );
      }

      // Background: generate AI images + upload to Supabase + review pipeline
      (async () => {
        try {
          // 1. Generate AI hero + step images (context-aware)
          console.log('[SpiceStrong] Starting AI image generation for recipe:', recipeName.trim());
          const aiImages = await generateAllRecipeImages(recipe, heroImageUri);
          await assertAccount(owner);
          const selected = await loadRecipeImages(recipeId);
          if (selected?.dishImage) aiImages.dishImage = selected.dishImage;
          aiImages.stepImages = { ...aiImages.stepImages, ...selected?.stepImages };
          await saveRecipeImages(recipeId, aiImages);
          if (!publish) return;

          // 2. Upload hero image to Supabase Storage
          if (aiImages.dishImage) {
            await uploadRecipeHeroImage(recipeId, aiImages.dishImage);
          }

          // 3. Upload step photos to Supabase Storage
          for (const [idx, uri] of Object.entries(aiImages.stepImages)) {
            if (uri) {
              try {
                await uploadStepImage(recipeId, parseInt(idx, 10), uri);
              } catch (e) {
                console.warn(`[SpiceStrong] Step ${idx} image upload failed:`, e);
              }
            }
          }

          // Image work must not overwrite a newer nutrition repair or ingredient edit.
          const latest = await getRecipeById(recipeId);
          if (!latest || nutritionIngredientKey(latest) !== nutritionIngredientKey(recipe)) return;
          recipe = latest;
          // 4. Mark recipe as ready
          recipe.status = 'ready' as const;
          await assertAccount(owner);
          await saveAIRecipe(recipe);
          updateRecipeStatus(recipeId, 'ready').catch(() => {});

          // 5. Run review + nutrition + classification pipeline
          await submitRecipeForReview(recipe);
        } catch (err) {
          console.error('[SpiceStrong] Background recipe processing failed:', err);
          // The recipe was already saved as ready before background work started.
        }
      })();
    } catch (err) {
      console.error('[SpiceStrong] Recipe submission failed:', err);
      Alert.alert('Error', 'Failed to save recipe. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- Get ingredient category emoji ---
  const getIngredientEmoji = (name: string): string => {
    const lower = name.toLowerCase().trim();
    // Check exact match first, then partial match
    if (INGREDIENT_MAP[lower]) return CATEGORY_EMOJI[INGREDIENT_MAP[lower].category] || '📦';
    // Try partial match — find first key that the name contains
    for (const key of Object.keys(INGREDIENT_MAP)) {
      if (lower.includes(key) || key.includes(lower)) {
        return CATEGORY_EMOJI[INGREDIENT_MAP[key].category] || '📦';
      }
    }
    return '📦';
  };

  // --- Render ---
  return (
    <View style={styles.screen}>
      <View style={StyleSheet.absoluteFillObject}>
        <View style={{ flex: 1, backgroundColor: theme === 'performance' ? '#FFFFFF' : themeColor('rgba(0,0,0,0.55)') }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={goBack} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color={themeColor("#FFFFFF")} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {currentStepIndex === 4 ? 'Review Recipe' : isEditing ? `${proteinEmoji} Edit Recipe` : `${proteinEmoji} Add Your Recipe`}
          </Text>
          <HomeButton />
        </View>

        {/* Progress Bar */}
        <View style={styles.progressBar}>
          {WIZARD_STEPS.map((step, i) => (
            <View key={step} style={styles.progressItem}>
              <View style={[
                styles.progressDot,
                i <= currentStepIndex && styles.progressDotActive,
                i < currentStepIndex && styles.progressDotDone,
              ]}>
                {i < currentStepIndex ? (
                  <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                ) : (
                  <Text style={[styles.progressDotText, i <= currentStepIndex && { color: theme === 'performance' ? '#1664D9' : themeColor('#FFF') }]}>
                    {i + 1}
                  </Text>
                )}
              </View>
              <Text style={[styles.progressLabel, i <= currentStepIndex && styles.progressLabelActive]}>
                {STEP_LABELS[i]}
              </Text>
            </View>
          ))}
        </View>

        <ScrollView style={styles.scrollView} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

          {/* ========== STEP 1: BASICS ========== */}
          {currentStep === 'basics' && (
            <>
              {/* Protein selector — shown when editing or from menu */}
              <Text style={styles.sectionTitle}>Protein Type *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16, maxHeight: 44 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {allowedProteins.map((p) => (
                    <TouchableOpacity
                      key={p.id}
                      style={[styles.proteinChip, proteinId === p.id && styles.proteinChipActive]}
                      onPress={() => { setProteinId(p.id); setProteinName(p.name); setSelectedProteinEmoji(p.emoji); }}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.proteinChipEmoji}>{p.emoji}</Text>
                      <Text style={[styles.proteinChipText, proteinId === p.id && styles.proteinChipTextActive]}>{p.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <Text style={styles.sectionTitle}>Recipe Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Spicy Tandoori Chicken"
                placeholderTextColor={themeColor("#666")}
                value={recipeName}
                onChangeText={setRecipeName}
              />

              <Text style={styles.sectionTitle}>Description</Text>
              <TextInput
                style={[styles.input, styles.multiline]}
                placeholder="A brief description of your recipe..."
                placeholderTextColor={themeColor("#666")}
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={3}
              />

              <Text style={styles.sectionTitle}>Protein</Text>
              <View style={[styles.input, styles.readOnlyField]}>
                <Text style={styles.readOnlyText}>{proteinEmoji} {proteinName}</Text>
              </View>

              <Text style={styles.sectionTitle}>Meal Type *</Text>
              <View style={styles.chipRow}>
                {MEAL_TYPES.map(mt => (
                  <TouchableOpacity
                    key={mt.key}
                    style={[styles.chip, mealType === mt.key && styles.chipActive]}
                    onPress={() => setMealType(mt.key)}
                  >
                    <Text style={[styles.chipText, mealType === mt.key && styles.chipTextActive]}>
                      {mt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.sectionTitle}>Difficulty *</Text>
              <View style={styles.chipRow}>
                {DIFFICULTIES.map(d => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.chip, difficulty === d && styles.chipActive]}
                    onPress={() => setDifficulty(d)}
                  >
                    <Text style={[styles.chipText, difficulty === d && styles.chipTextActive]}>{d}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.sectionTitle}>Cook Time</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 30 min"
                placeholderTextColor={themeColor("#666")}
                value={cookTime}
                onChangeText={setCookTime}
              />

              <Text style={styles.sectionTitle}>Cuisine</Text>
              <View style={styles.chipRow}>
                {CUISINES.map(c => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.chip, cuisine === c && styles.chipActive]}
                    onPress={() => setCuisine(c)}
                  >
                    <Text style={[styles.chipText, cuisine === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          {/* ========== STEP 2: INGREDIENTS ========== */}
          {currentStep === 'ingredients' && (
            <>
              <Text style={styles.sectionTitle}>Ingredients</Text>
              <ServingSelector value={recipeServings} onChange={changeServings} label="Serving Size" />

              {currentIngredients.map((ing, i) => (
                <View key={i} style={styles.ingredientRow}>
                  <Text style={styles.ingredientEmoji}>{getIngredientEmoji(ing.name)}</Text>
                  <TextInput
                    style={[styles.input, { flex: 2, marginBottom: 0 }]}
                    placeholder="Ingredient"
                    placeholderTextColor={themeColor("#666")}
                    value={ing.name}
                    onChangeText={v => updateIngredient(selectedTier, i, 'name', v)}
                  />
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    placeholder="Qty"
                    placeholderTextColor={themeColor("#666")}
                    value={ing.quantity}
                    onChangeText={v => updateIngredient(selectedTier, i, 'quantity', v)}
                  />
                  <TouchableOpacity onPress={() => removeIngredient(selectedTier, i)} style={styles.removeBtn}>
                    <Ionicons name="close-circle" size={22} color={themeColor("rgba(255,255,255,0.3)")} />
                  </TouchableOpacity>
                </View>
              ))}

              <TouchableOpacity style={styles.addBtn} onPress={addIngredient}>
                <Ionicons name="add-circle-outline" size={18} color={themeColor("#8F3A1F")} />
                <Text style={styles.addBtnText}>Add Ingredient</Text>
              </TouchableOpacity>
            </>
          )}

          {/* ========== STEP 3: COOKING STEPS ========== */}
          {currentStep === 'steps' && (
            <View pointerEvents={preparingSteps ? 'none' : 'auto'}>
              <Text style={styles.sectionTitle}>Cooking Steps</Text>

              {steps.map((step, i) => (
                <View key={i} style={styles.stepCard}>
                  <View style={styles.stepHeader}>
                    <View style={styles.stepBadge}>
                      <Text style={styles.stepBadgeText}>{i + 1}</Text>
                    </View>
                    <Text style={styles.stepLabel}>Step {i + 1}</Text>
                    {steps.length > 1 && (
                      <TouchableOpacity onPress={() => removeStep(i)} style={{ marginLeft: 'auto' }}>
                        <Ionicons name="trash-outline" size={18} color={themeColor("rgba(255,255,255,0.3)")} />
                      </TouchableOpacity>
                    )}
                  </View>

                  <TextInput
                    style={styles.input}
                    placeholder="Step title (e.g. Marinate the chicken)"
                    placeholderTextColor={themeColor("#666")}
                    value={step.title}
                    onChangeText={v => updateStep(i, 'title', v)}
                  />

                  <View style={styles.descriptionRow}>
                    <TextInput
                      style={[styles.input, styles.multiline, { flex: 1, marginBottom: 0 }]}
                      placeholder="Describe what to do... or tap the mic to speak"
                      placeholderTextColor={themeColor("#666")}
                      value={step.description}
                      onChangeText={v => updateStep(i, 'description', v)}
                      multiline
                      numberOfLines={3}
                    />
                    <VoiceInput
                      onTranscript={(text) => {
                        const current = step.description;
                        updateStep(i, 'description', current ? `${current} ${text}` : text);
                      }}
                      onTimerDetected={(minutes) => {
                        updateStep(i, 'timerMinutes', minutes);
                      }}
                    />
                  </View>

                  <View style={styles.stepExtras}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.miniLabel}>Timer (min)</Text>
                      <TextInput
                        style={[styles.input, styles.miniInput]}
                        placeholder="0"
                        placeholderTextColor={themeColor("#666")}
                        value={step.timerMinutes ? String(step.timerMinutes) : ''}
                        onChangeText={v => updateStep(i, 'timerMinutes', parseInt(v) || 0)}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={{ flex: 2 }}>
                      <Text style={styles.miniLabel}>Tip (optional)</Text>
                      <TextInput
                        style={[styles.input, styles.miniInput]}
                        placeholder="Chef's tip for this step"
                        placeholderTextColor={themeColor("#666")}
                        value={step.tip || ''}
                        onChangeText={v => updateStep(i, 'tip', v)}
                      />
                    </View>
                  </View>

                  {/* Step Photo */}
                  {step.photoUri ? (
                    <TouchableOpacity
                      style={styles.stepPhotoPreview}
                      onPress={() => showImagePicker(uri => updateStep(i, 'photoUri', uri))}
                    >
                      <Image source={{ uri: step.photoUri }} style={styles.stepPhotoImage} contentFit="cover" />
                      <View style={styles.stepPhotoOverlay}>
                        <Ionicons name="camera" size={16} color={themeColor("#FFF")} />
                        <Text style={styles.stepPhotoOverlayText}>Change</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.stepPhotoBtn}
                      onPress={() => showImagePicker(uri => updateStep(i, 'photoUri', uri))}
                    >
                      <Ionicons name="camera-outline" size={20} color={themeColor("#8F3A1F")} />
                      <Text style={styles.stepPhotoBtnText}>Add Step Photo</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}

              <TouchableOpacity style={styles.addBtn} onPress={addStep}>
                <Ionicons name="add-circle-outline" size={18} color={themeColor("#8F3A1F")} />
                <Text style={styles.addBtnText}>Add Step</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ========== STEP 4: HERO IMAGE ========== */}
          {currentStep === 'hero' && (
            <>
              <Text style={styles.sectionTitle}>Final Dish Photo</Text>
              <Text style={styles.sectionSub}>
                Take a photo of your finished dish — this will be the recipe cover image.
              </Text>

              {heroImageUri ? (
                <TouchableOpacity
                  style={styles.heroPreview}
                  onPress={() => showImagePicker(uri => setHeroImageUri(uri))}
                >
                  <Image source={{ uri: heroImageUri }} style={styles.heroImage} contentFit="cover" />
                  <View style={styles.heroOverlay}>
                    <Ionicons name="camera" size={24} color={themeColor("#FFF")} />
                    <Text style={styles.heroOverlayText}>Change Photo</Text>
                  </View>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.heroPickerArea}
                  onPress={() => showImagePicker(uri => setHeroImageUri(uri))}
                >
                  <Ionicons name="camera-outline" size={48} color={themeColor("#8F3A1F")} />
                  <Text style={styles.heroPickerText}>Tap to add photo</Text>
                  <Text style={styles.heroPickerSub}>Camera or Gallery</Text>
                </TouchableOpacity>
              )}
            </>
          )}

          {/* ========== STEP 5: REVIEW ========== */}
          {currentStep === 'review' && (
            <>
              <Text style={styles.sectionTitle}>Review Your Recipe</Text>

              {/* Hero Image Preview */}
              {heroImageUri && (
                <Image source={{ uri: heroImageUri }} style={styles.reviewHero} contentFit="cover" />
              )}

              {/* Recipe Details */}
              <View style={styles.reviewCard}>
                <Text style={styles.reviewRecipeName}>{recipeName}</Text>
                {description ? <Text style={styles.reviewDescription}>{description}</Text> : null}
                <View style={styles.reviewMeta}>
                  <Text style={styles.reviewMetaItem}>{proteinEmoji} {proteinName}</Text>
                  {difficulty && <Text style={styles.reviewMetaItem}>📊 {difficulty}</Text>}
                  {cookTime && <Text style={styles.reviewMetaItem}>⏱️ {cookTime}</Text>}
                  {cuisine && <Text style={styles.reviewMetaItem}>🌍 {cuisine}</Text>}
                </View>
              </View>

              {/* Ingredients */}
              <View style={styles.reviewCard}>
                <Text style={styles.reviewSectionTitle}>
                  Ingredients ({ingredientsByTier['2-3 servings'].filter(i => i.name.trim()).length})
                </Text>
                {ingredientsByTier['2-3 servings'].filter(i => i.name.trim()).map((ing, i) => (
                  <Text key={i} style={styles.reviewIngredient}>
                    {getIngredientEmoji(ing.name)} {ing.quantity} {ing.name}
                  </Text>
                ))}
              </View>

              {/* Steps */}
              <View style={styles.reviewCard}>
                <Text style={styles.reviewSectionTitle}>
                  Cooking Steps ({steps.filter(s => s.description.trim()).length})
                </Text>
                {steps.filter(s => s.description.trim()).map((step, i) => (
                  <View key={i} style={styles.reviewStep}>
                    <View style={styles.reviewStepBadge}>
                      <Text style={styles.reviewStepBadgeText}>{i + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      {step.title ? <Text style={styles.reviewStepTitle}>{step.title}</Text> : null}
                      <Text style={styles.reviewStepDesc}>{step.description}</Text>
                      {step.timerMinutes ? (
                        <Text style={styles.reviewStepTimer}>⏱️ {step.timerMinutes} min</Text>
                      ) : null}
                    </View>
                    {step.photoUri && (
                      <Image source={{ uri: step.photoUri }} style={styles.reviewStepPhoto} contentFit="cover" />
                    )}
                  </View>
                ))}
              </View>

              <ManualNutritionFields enabled={manualNutritionEnabled} onEnabledChange={setManualNutritionEnabled} value={manualNutritionFields} onChange={setManualNutritionFields} disabled={submitting} />
              {/* Info note */}
              <View style={styles.disclaimer}>
                <Ionicons name="bookmark-outline" size={16} color={themeColor("rgba(255,255,255,0.5)")} />
                <Text style={styles.disclaimerText}>
                  Your recipe will be saved to your device for personal use.
                </Text>
              </View>
            </>
          )}
        </ScrollView>

        {/* Bottom Navigation */}
        <View style={styles.bottomBar}>
          {currentStep === 'review' ? (
            <TouchableOpacity
              style={[styles.nextBtn, submitting && styles.submitBtnDisabled]}
              onPress={() => handleSubmit(false)}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.nextBtnText}>Save Recipe</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.nextBtn} onPress={goNext} disabled={preparingSteps} activeOpacity={0.85}>
              <Text style={styles.nextBtnText}>{preparingSteps ? 'Preparing cooking steps…' : 'Continue'}</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0D0B09' },
  // Protein picker chips
  proteinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  proteinChipActive: { borderColor: '#8F3A1F', backgroundColor: 'rgba(143,58,31,0.15)' },
  proteinChipEmoji: { fontSize: 18 },
  proteinChipText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.60)' },
  proteinChipTextActive: { color: '#8F3A1F' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  backBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(13,11,9,0.54)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  headerTitle: {
    flex: 1,
    fontSize: Typography.sectionTitle,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Typography.fontFamily,
    textAlign: 'center',
    marginHorizontal: 8,
  },
  progressBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  progressItem: { alignItems: 'center', gap: 4 },
  progressDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressDotActive: {
    borderColor: '#8F3A1F',
    backgroundColor: 'rgba(143,58,31,0.2)',
  },
  progressDotDone: {
    backgroundColor: '#8F3A1F',
    borderColor: '#8F3A1F',
  },
  progressDotText: { fontFamily: Typography.fontFamily, fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.4)' },
  progressLabel: { fontFamily: Typography.fontFamily, fontSize: 10, color: 'rgba(255,255,255,0.3)', fontWeight: '600' },
  progressLabelActive: { color: '#8F3A1F' },

  scrollView: { flex: 1 },
  content: { padding: 16, paddingBottom: 100 },

  sectionTitle: { fontFamily: Typography.fontFamily,
    fontSize: 15,
    fontWeight: '700',
    color: '#8F3A1F',
    marginTop: 20,
    marginBottom: 8,
  },
  sectionSub: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    color: 'rgba(255,255,255,0.5)',
    marginBottom: 16,
  },

  input: { fontFamily: Typography.fontFamily,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    padding: 14,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    marginBottom: 8,
    fontSize: 15,
  },
  multiline: { height: 80, textAlignVertical: 'top' },
  readOnlyField: { backgroundColor: 'rgba(255,255,255,0.05)' },
  readOnlyText: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.7)', fontSize: 15 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  chipActive: {
    backgroundColor: 'rgba(143,58,31,0.2)',
    borderColor: '#8F3A1F',
  },
  chipText: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.6)', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#8F3A1F' },

  // Ingredients
  tierTabs: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tierTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
  },
  tierTabActive: { borderColor: '#8F3A1F', backgroundColor: 'rgba(143,58,31,0.15)' },
  tierTabText: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: '600' },
  tierTabTextActive: { color: '#8F3A1F' },

  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  ingredientEmoji: { fontSize: 18, width: 28, textAlign: 'center' },
  removeBtn: { padding: 4 },

  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.4)',
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
  },
  addBtnText: { fontFamily: Typography.fontFamily, color: '#8F3A1F', fontWeight: '600', fontSize: Typography.label },

  // Steps
  stepCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  stepHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#8F3A1F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { fontFamily: Typography.fontFamily, color: '#FFF', fontSize: Typography.caption, fontWeight: '700' },
  stepLabel: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '600', fontSize: Typography.label },

  descriptionRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },

  stepExtras: { flexDirection: 'row', gap: 8, marginTop: 8 },
  miniLabel: { fontFamily: Typography.fontFamily, fontSize: 11, color: 'rgba(255,255,255,0.4)', marginBottom: 4, fontWeight: '600' },
  miniInput: { fontFamily: Typography.fontFamily, marginBottom: 0, padding: 10, fontSize: 13 },

  stepPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.3)',
    borderStyle: 'dashed',
    marginTop: 10,
  },
  stepPhotoBtnText: { fontFamily: Typography.fontFamily, color: '#8F3A1F', fontSize: 13, fontWeight: '600' },
  stepPhotoPreview: { marginTop: 10, borderRadius: 10, overflow: 'hidden', height: 120 },
  stepPhotoImage: { width: '100%', height: '100%' },
  stepPhotoOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  stepPhotoOverlayText: { fontFamily: Typography.fontFamily, color: '#FFF', fontSize: 13, fontWeight: '600' },

  // Hero Image
  heroPickerArea: {
    height: 250,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(143,58,31,0.3)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    gap: 8,
  },
  heroPickerText: { fontFamily: Typography.fontFamily, color: '#8F3A1F', fontSize: Typography.body, fontWeight: '700' },
  heroPickerSub: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.4)', fontSize: 13 },
  heroPreview: { height: 250, borderRadius: 16, overflow: 'hidden' },
  heroImage: { width: '100%', height: '100%' },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroOverlayText: { fontFamily: Typography.fontFamily, color: '#FFF', fontSize: 15, fontWeight: '600' },

  // Review
  reviewHero: { width: '100%', height: 200, borderRadius: 14, marginBottom: 16 },
  reviewCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  reviewRecipeName: {
    fontSize: Typography.cardTitle,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Typography.fontFamily,
    marginBottom: 6,
  },
  reviewDescription: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.6)', marginBottom: 10 },
  reviewMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  reviewMetaItem: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.5)', fontWeight: '600' },
  reviewSectionTitle: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', color: '#8F3A1F', marginBottom: 10 },
  reviewIngredient: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.7)', marginBottom: 4 },
  reviewStep: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
    alignItems: 'flex-start',
  },
  reviewStepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#8F3A1F',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  reviewStepBadgeText: { fontFamily: Typography.fontFamily, color: '#FFF', fontSize: 10, fontWeight: '700' },
  reviewStepTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', color: '#FFFFFF', marginBottom: 2 },
  reviewStepDesc: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.6)', lineHeight: 18 },
  reviewStepTimer: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: '#8F3A1F', marginTop: 4, fontWeight: '600' },
  reviewStepPhoto: { width: 60, height: 60, borderRadius: 8 },

  disclaimer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    marginTop: 8,
  },
  disclaimerText: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.4)', fontSize: Typography.caption, flex: 1 },

  // Bottom Bar
  bottomBar: {
    paddingHorizontal: 16,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    paddingTop: 12,
    backgroundColor: 'rgba(26,10,0,0.9)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#8F3A1F',
    borderRadius: 14,
    padding: 16,
  },
  nextBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#8F3A1F',
    borderRadius: 14,
    padding: 16,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
  reviewBtnRow: { flexDirection: 'row', gap: 10 },
  saveDraftBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.20)',
  },
  saveDraftBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  publishBtn: {
    flex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#8F3A1F',
    borderRadius: 14,
    padding: 16,
  },
  publishBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;

// Performance Blue uses explicit form colors across all five wizard steps.
const lightStyles = StyleSheet.create({
  screen: { backgroundColor: '#FFFFFF' },
  text: { color: '#172334' },
  secondaryText: { color: '#526175' },
  secondaryText2: { color: '#526175' },
  darkText: { color: '#172334' },
  blueText: { color: '#1664D9' },
  onPrimary: { color: '#FFFFFF' },
  surface: { backgroundColor: '#F3F6FA', borderColor: '#DCE4EF' },
  activeSurface: { backgroundColor: '#EDF4FF', borderColor: '#1664D9' },
  input: { color: '#172334', backgroundColor: '#F8FAFD', borderColor: '#CCD7E5' },
  readOnly: { backgroundColor: '#F3F6FA' },
  bottomBar: { backgroundColor: '#FFFFFF', borderTopColor: '#DCE4EF' },
  backBtn: { backgroundColor: '#F3F6FA', borderColor: '#DCE4EF', shadowOpacity: 0.06 },
  progressDot: { backgroundColor: '#F3F6FA', borderColor: '#CCD7E5' },
});

