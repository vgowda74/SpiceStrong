import { Typography } from '@/src/theme/typography';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, useRef } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { saveRecipe, getRecipes, getCompletionStats, type SavedRecipe, type QuantityTier, type IngredientsByTier } from '../../src/store/recipes';
import { ServingSelector } from '@/components/ServingSelector';
import { ManualNutritionFields, emptyNutritionFields, nutritionFieldsFrom, readManualNutrition } from '@/components/ManualNutritionFields';
import { calculateManualRecipeNutrition } from '@/services/manualRecipeNutritionService';
import { recipeIngredients, recipeSteps, scaleIngredientQuantity, scaleRecipeInstruction } from '@/src/utils/recipeServings';

const defaultIngredientsByTier = (): IngredientsByTier => ({
  '2-3 servings': [{ name: '', quantity: '' }],
  '4-6 servings': [],
});

export default function CustomRecipeScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{
    proteinId: string;
    proteinName: string;
    proteinEmoji: string;
    recipeId?: string;
  }>();
  const { proteinId, proteinName, proteinEmoji, recipeId } = params;
  const recipeIdStr = typeof recipeId === 'string' ? recipeId : Array.isArray(recipeId) ? recipeId[0] : undefined;

  const [recipeName, setRecipeName] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [ingredientsByTier, setIngredientsByTier] = useState<IngredientsByTier>(defaultIngredientsByTier);
  const selectedTier: QuantityTier = '2-3 servings';
  const [recipeServings, setRecipeServings] = useState(1);
  const [manualNutritionEnabled, setManualNutritionEnabled] = useState(false);
  const [manualNutritionFields, setManualNutritionFields] = useState(emptyNutritionFields);
  const [steps, setSteps] = useState([{ title: '', description: '' }]);
  const [chefTip, setChefTip] = useState('');
  const [existingId, setExistingId] = useState<string | null>(null);
  const [originalRecipe, setOriginalRecipe] = useState<SavedRecipe | null>(null);
  const [existingCreatedAt, setExistingCreatedAt] = useState<number>(Date.now());
  const [loaded, setLoaded] = useState(!recipeIdStr);

  useEffect(() => {
    if (!recipeIdStr) {
      setLoaded(true);
      return;
    }
    getRecipes().then((all) => {
      const recipe = all.find((r) => r.id === recipeIdStr);
      if (recipe) {
        setOriginalRecipe(recipe);
        if (recipe.manualNutritionPerServing) {
          setManualNutritionEnabled(true);
          setManualNutritionFields(nutritionFieldsFrom(recipe.manualNutritionPerServing));
        }
        setRecipeName(recipe.name);
        setIngredientsByTier({
          '2-3 servings': recipeIngredients(recipe, 1),
          '4-6 servings': [],
        });
        setSteps(recipe.steps.length > 0 ? recipeSteps(recipe, 1) : [{ title: '', description: '' }]);
        setChefTip(recipe.chefTip ?? '');
        setExistingId(recipe.id);
        setExistingCreatedAt(recipe.createdAt ?? Date.now());
      }
      setLoaded(true);
    });
  }, [recipeIdStr]);

  const currentIngredients = ingredientsByTier[selectedTier];
  const changeServings = (count: number) => {
    setSteps(previous => previous.map(step => ({ ...step, description: scaleRecipeInstruction(step.description, count / recipeServings) })));
    setIngredientsByTier(previous => ({ '2-3 servings': previous['2-3 servings'].map(item => ({ ...item, quantity: scaleIngredientQuantity(item.quantity, count / recipeServings) })), '4-6 servings': [] }));
    setRecipeServings(count);
  };
  const addIngredient = () => {
    setIngredientsByTier((prev) => ({
      ...prev,
      [selectedTier]: [...prev[selectedTier], { name: '', quantity: '' }],
    }));
  };
  const addStep = () => setSteps([...steps, { title: '', description: '' }]);

  const updateIngredient = (tier: QuantityTier, index: number, field: 'name' | 'quantity', value: string) => {
    setIngredientsByTier((prev) => {
      const list = [...prev[tier]];
      if (list[index]) list[index] = { ...list[index], [field]: value };
      return { ...prev, [tier]: list };
    });
  };

  const updateStep = (index: number, field: 'title' | 'description', value: string) => {
    const updated = [...steps];
    updated[index][field] = value;
    setSteps(updated);
  };

const handleSave = async () => {
    if (savingRef.current) return;
    if (!recipeName.trim()) {
      Alert.alert('Missing Info', 'Please enter a recipe name.');
      return;
    }
    const mainTier = ingredientsByTier['2-3 servings'].filter((i) => i.name.trim());
    if (mainTier.length === 0) {
      Alert.alert('Missing Info', 'Please add at least one ingredient.');
      return;
    }
    if (!steps[0].description.trim()) {
      Alert.alert('Missing Info', 'Please add at least one cooking step.');
      return;
    }

    let manualNutrition;
    try { manualNutrition = readManualNutrition(manualNutritionEnabled, manualNutritionFields); }
    catch (error) { Alert.alert('Check nutrition', error instanceof Error ? error.message : 'Check your per-serving values.'); return; }
    savingRef.current = true; setSaving(true);
    try {
    const isUpdate = !!existingId;
    const nutrition = originalRecipe ? getCompletionStats(originalRecipe) : null;
    const recipeToSave = {
      ...originalRecipe,
      id: existingId ?? Date.now().toString(),
      name: recipeName,
      proteinId: proteinId as string,
      proteinName: proteinName as string,
      proteinEmoji: proteinEmoji as string,
      ingredients: { ...ingredientsByTier, '4-6 servings': ingredientsByTier['2-3 servings'].map(item => ({ ...item, quantity: scaleIngredientQuantity(item.quantity, 2) })) },
      servingBasis: { ingredients: recipeServings, nutrition: recipeServings },
      manualNutritionPerServing: manualNutrition,
      aiNutrition: nutrition ? { calories: nutrition.calories * recipeServings, proteinG: nutrition.proteinG * recipeServings, carbsG: nutrition.carbsG * recipeServings, fatG: nutrition.fatG * recipeServings, fiberG: nutrition.fiberG * recipeServings, sugarG: nutrition.sugarG * recipeServings, sodiumMg: nutrition.sodiumMg * recipeServings } : undefined,
      steps,
      chefTip,
      createdAt: isUpdate ? existingCreatedAt : Date.now(),
    };

    const calculated = await calculateManualRecipeNutrition(recipeToSave);
    await saveRecipe(calculated);
    Alert.alert(isUpdate ? 'Updated!' : 'Saved!', `${recipeName} has been ${isUpdate ? 'updated' : 'saved'}.${calculated.nutritionCalculation?.status === 'unavailable' ? '\nNutrition is unavailable. Open the recipe and tap Calculate Nutrition to retry.' : '\nCalories and macros are per serving.'}`, [
      { text: 'OK', onPress: () => router.back() }
    ]);
    } catch { Alert.alert('Could not save recipe', 'Please try again.'); }
    finally { savingRef.current = false; setSaving(false); }
  };

  return (
    <View style={styles.screen}>
      <View style={{
        ...StyleSheet.absoluteFillObject,
        backgroundColor: themeColor('rgba(0,0,0,0.45)'),
      }} />
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
        <Text style={styles.backText}>←</Text>
      </TouchableOpacity>

      <Text style={styles.header}>{existingId ? 'Edit' : 'New'} {proteinEmoji} {proteinName} Recipe</Text>

      {/* Recipe Name */}
      <Text style={styles.sectionTitle}>Recipe Name</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. Spicy Chicken Curry"
        placeholderTextColor={themeColor("#555")}
        value={recipeName}
        onChangeText={setRecipeName}
      />

      {/* Ingredients */}
      <Text style={styles.sectionTitle}>Ingredients</Text>
      <ServingSelector value={recipeServings} onChange={changeServings} label="Serving Size" />
      {currentIngredients.length === 0 ? (
        <TouchableOpacity style={styles.addBtn} onPress={addIngredient}>
          <Text style={styles.addBtnText}>+ Add first ingredient</Text>
        </TouchableOpacity>
      ) : (
        <>
          {currentIngredients.map((ing, i) => (
            <View key={i} style={styles.row}>
              <TextInput
                style={[styles.input, styles.flex2]}
                placeholder="Ingredient"
                placeholderTextColor={themeColor("#555")}
                value={ing.name}
                onChangeText={(v) => updateIngredient(selectedTier, i, 'name', v)}
              />
              <TextInput
                style={[styles.input, styles.flex1]}
                placeholder="Qty"
                placeholderTextColor={themeColor("#555")}
                value={ing.quantity}
                onChangeText={(v) => updateIngredient(selectedTier, i, 'quantity', v)}
              />
            </View>
          ))}
          <TouchableOpacity style={styles.addBtn} onPress={addIngredient}>
            <Text style={styles.addBtnText}>+ Add Ingredient</Text>
          </TouchableOpacity>
        </>
      )}

      {/* Steps */}
      <Text style={styles.sectionTitle}>Cooking Steps</Text>
      {steps.map((step, i) => (
        <View key={i} style={styles.stepCard}>
          <Text style={styles.stepNumber}>Step {i + 1}</Text>
          <TextInput
            style={styles.input}
            placeholder="Step title (e.g. Marinate)"
            placeholderTextColor={themeColor("#555")}
            value={step.title}
            onChangeText={v => updateStep(i, 'title', v)}
          />
          <TextInput
            style={[styles.input, styles.multiline]}
            placeholder="Describe what to do..."
            placeholderTextColor={themeColor("#555")}
            value={step.description}
            onChangeText={v => updateStep(i, 'description', v)}
            multiline
            numberOfLines={3}
          />
        </View>
      ))}
      <TouchableOpacity style={styles.addBtn} onPress={addStep}>
        <Text style={styles.addBtnText}>+ Add Step</Text>
      </TouchableOpacity>

      {/* Chef's Tip */}
      <Text style={styles.sectionTitle}>Chef's Tip (optional)</Text>
      <TextInput
        style={[styles.input, styles.multiline]}
        placeholder="Any secret tips?"
        placeholderTextColor={themeColor("#555")}
        value={chefTip}
        onChangeText={setChefTip}
        multiline
        numberOfLines={3}
      />

      <ManualNutritionFields enabled={manualNutritionEnabled} onEnabledChange={setManualNutritionEnabled} value={manualNutritionFields} onChange={setManualNutritionFields} disabled={saving} />
      <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
        <Text style={styles.saveBtnText}>{saving ? 'Calculating nutrition & saving…' : 'Save Recipe'}</Text>
      </TouchableOpacity>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0D0B09' },
  container: { flex: 1 },
  content: { padding: 16, paddingTop: 60, paddingBottom: 60 },
  backBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    backgroundColor: 'rgba(13,11,9,0.54)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  backText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 28, lineHeight: 30, fontWeight: '700' },
  header: { fontFamily: Typography.fontFamily, fontSize: Typography.pageTitle, fontWeight: 'bold', color: '#FFFFFF', marginBottom: 24 },
  sectionTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: 'bold', color: '#8F3A1F', marginTop: 24, marginBottom: 10 },
  tierTabs: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tierTab: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10, backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#333', alignItems: 'center' },
  tierTabActive: { borderColor: '#8F3A1F', backgroundColor: '#2A1A14' },
  tierTabText: { fontFamily: Typography.fontFamily, color: '#999', fontSize: 13, fontWeight: '600' },
  tierTabTextActive: { color: '#8F3A1F' },
  input: { backgroundColor: '#1A1A1A', borderRadius: 10, padding: 12, color: '#FFFFFF', borderWidth: 1, borderColor: '#333', marginBottom: 8 },
  multiline: { height: 80, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 8 },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  stepCard: { backgroundColor: '#1A1A1A', borderRadius: 12, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: '#333' },
  stepNumber: { fontFamily: Typography.fontFamily, color: '#8F3A1F', fontWeight: 'bold', marginBottom: 8 },
  addBtn: { borderWidth: 1, borderColor: '#8F3A1F', borderRadius: 10, padding: 12, alignItems: 'center', marginBottom: 8 },
  addBtnText: { fontFamily: Typography.fontFamily, color: '#8F3A1F', fontWeight: 'bold' },
  saveBtn: { backgroundColor: '#8F3A1F', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 32 },
  saveBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.cardTitle, fontWeight: 'bold' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;

