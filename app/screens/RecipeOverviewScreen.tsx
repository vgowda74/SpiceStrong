import { Typography } from '@/src/theme/typography';
import { BrandCopy } from '@/components/BrandName';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
/**
 * RecipeOverviewScreen.tsx — SpiceStrong
 * Shows a quick overview of a recipe when the user taps a recipe card,
 * with ingredient list and Start Cooking / Back buttons.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';

import { getCompletionStats } from '../../src/store/recipes';
import { useRecipeLoad } from '@/hooks/useRecipeLoad';
import { ServingSelector } from '@/components/ServingSelector';
import { RecipeNutritionRecovery } from '@/components/RecipeNutritionRecovery';
import { recipeIngredients, recipeNote, servingsFromParams, servingLabel } from '@/src/utils/recipeServings';
import { type BuiltInRecipe } from '../../src/data/builtInRecipes';
import { getRecipeCardImage } from '../../src/data/recipeImages';
import { getRecipeImageUrls } from '../../services/recipeService';
// imageCacheService no longer needed — expo-image handles caching
import { loadRecipeImages, watchBuilderImages } from '../../services/imageGenerationService';
import { useAuth } from '@/src/auth/AuthProvider';
import { trackEvent } from '../../services/analyticsService';
import { logScreenView } from '../../services/firebaseAnalytics';

const ORANGE = '#8F3A1F';
const CARD_WHITE = '#FFFFFF';

export default function RecipeOverviewScreen() {
  const themeColor = useAppThemeColor();
  const { theme } = useAppTheme();
  const themedStyles = useThemedStyles(baseStyles);
  const styles = theme === 'performance' ? {
    ...themedStyles,
    screen: [themedStyles.screen, lightStyles.screen],
    overlay: [themedStyles.overlay, lightStyles.overlay],
    loadingWrap: [themedStyles.loadingWrap, lightStyles.screen],
    loadingText: [themedStyles.loadingText, lightStyles.text],
    infoCard: [themedStyles.infoCard, lightStyles.infoCard],
    recipeName: [themedStyles.recipeName, lightStyles.text],
    sectionTitle: [themedStyles.sectionTitle, lightStyles.text],
    description: [themedStyles.description, lightStyles.secondaryText],
    ingredientName: [themedStyles.ingredientName, lightStyles.text],
    ingredientRow: [themedStyles.ingredientRow, lightStyles.ingredientRow],
    macroCard: [themedStyles.macroCard, lightStyles.macroCard],
    macroCardTitle: [themedStyles.macroCardTitle, lightStyles.secondaryText],
    macroCardValue: [themedStyles.macroCardValue, lightStyles.text],
    macroCardProtein: [themedStyles.macroCardProtein, lightStyles.blueText],
    macroCardLabel: [themedStyles.macroCardLabel, lightStyles.secondaryText],
    macroCardDivider: [themedStyles.macroCardDivider, lightStyles.divider],
    statBadge: [themedStyles.statBadge, lightStyles.statBadge],
    statText: [themedStyles.statText, lightStyles.blueText],
    backBtn: [themedStyles.backBtn, lightStyles.backBtn],
    backText: [themedStyles.backText, lightStyles.backText],
    bottomBar: [themedStyles.bottomBar, lightStyles.bottomBar],
    backButton: [themedStyles.backButton, lightStyles.backButton],
    backButtonText: [themedStyles.backButtonText, lightStyles.text],
    startButton: [themedStyles.startButton, lightStyles.startButton],
    startButtonText: [themedStyles.startButtonText, lightStyles.onPrimary],
  } : themedStyles;
  const router = useRouter();
  const params = useLocalSearchParams<{
    recipeId: string;
    quantityTier: string;
    servings?: string;
  }>();

  const recipeId = params.recipeId ?? '';
  const owner = useAuth().session?.user.id;
  const [requestedServings, setServings] = useState(servingsFromParams(params.servings, params.quantityTier));
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const { recipe, loading, error: loadError, retry, setRecipe, prepareForNavigation } = useRecipeLoad(recipeId);
  const servings = recipe?.mealPrep ? 5 : requestedServings;
  const [heroImageUri, setHeroImageUri] = useState<string | null>(null);
  const [builderHeroUri, setBuilderHeroUri] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState('');

  useEffect(() => {
    logScreenView('RecipeOverviewScreen');
    setCheckedIngredients({});
    setServings(servingsFromParams(params.servings, params.quantityTier));
  }, [recipeId, params.quantityTier, params.servings]);

  useEffect(() => {
    let active = true;
    setHeroImageUri(null);
    setBuilderHeroUri(null);
    setPhotoStatus('');
    if (!recipeId) return;
    let receivedUpdate = false;
    const stepPhotoStatus = (stepImages: Record<string, string | null>) =>
      Object.values(stepImages).some(uri => !uri) ? 'Some step photos are unavailable.' : '';
    const unsubscribe = watchBuilderImages(owner, recipeId, ({ images, pending }) => {
      receivedUpdate = true;
      setPhotoStatus(pending ? 'Preparing recipe photos…' : stepPhotoStatus(images.stepImages));
      if (images.dishImage) setBuilderHeroUri(images.dishImage);
    });
    void getRecipeImageUrls(recipeId).then(urls => {
      if (active && urls.heroUrl) setHeroImageUri(urls.heroUrl);
    }).catch(() => {});
    void loadRecipeImages(recipeId).then(images => {
      if (!active || !images || receivedUpdate) return;
      setBuilderHeroUri(images.dishImage);
      setPhotoStatus(stepPhotoStatus(images.stepImages));
    }).catch(() => {});
    return () => { active = false; unsubscribe(); };
  }, [recipeId, owner]);

  useEffect(() => {
    if (!recipe) return;
    trackEvent('recipe_viewed', { screen: 'RecipeOverviewScreen', recipeId: recipe.id,
      proteinId: recipe.proteinId, metadata: { recipeName: recipe.name, quantityTier: params.quantityTier } });
  }, [recipe, params.quantityTier]);

  if (!recipe) {
    return (
      <View style={styles.loadingWrap}>
        <Text accessibilityLiveRegion="polite" style={styles.loadingText}>{loading ? 'Loading...' : loadError || 'Recipe not found.'}</Text>
        {!loading && <TouchableOpacity accessibilityRole="button" onPress={retry} style={{ padding: 14 }}><Text style={styles.loadingText}>Try Again</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/screens/HomeHubScreen'); }} style={{ padding: 14 }}><Text style={styles.loadingText}>Go back</Text></TouchableOpacity>
      </View>
    );
  }

  const quantityTier = String(servings); // Checklist keys distinguish quantities after scaling.
  const ingredients = recipeIngredients(recipe, servings);
  const gatheredCount = ingredients.filter((_, index) => checkedIngredients[quantityTier + '-' + index]).length;
  const timeMinutes = (recipe as BuiltInRecipe).timeMinutes ?? null;
  const stats = getCompletionStats(recipe, servings);
  const gradient: readonly [string, string] = (recipe as BuiltInRecipe).gradient ?? ['#8B4513', '#5D2E0C'];
  const builtInImage = getRecipeCardImage(recipe.id);
  // Image fallback: Supabase/AI URI → built-in static → null (emoji)
  const heroUri = heroImageUri || builderHeroUri || recipe.sourceImageUrl;
  const cardImage = heroUri ? { uri: heroUri } : builtInImage;
  const heroIsAI = !!builderHeroUri && !heroImageUri;
  const stepsCount = recipe.steps?.length ?? 0;
  const hasNutrition = stats.calories > 0;

  return (
    <View style={styles.screen}>
      <View style={styles.overlay} />
      <View style={styles.container}>
        {/* Back button */}
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Hero section */}
          <View style={styles.heroWrap}>
            <LinearGradient colors={themeColor([gradient[0], gradient[1]])} style={styles.heroGradient}>
              {cardImage ? (
                <Image source={cardImage} style={styles.heroImage} contentFit={recipe.mealPrep ? "contain" : "cover"} cachePolicy="memory-disk" transition={200} />
              ) : (
                <Text style={styles.heroEmoji}>{recipe.proteinEmoji}</Text>
              )}
            </LinearGradient>
            {heroIsAI && <Text style={{ fontFamily: Typography.fontFamily, position: 'absolute', bottom: 8, right: 10, color: '#FFFFFF', backgroundColor: '#000000AA', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, fontSize: 10 }}>AI image</Text>}
          </View>

          {/* Recipe info */}
          <View style={styles.infoCard}>
            <Text style={styles.recipeName}>{recipe.name.replace(/^High-Protein\s+/i, '')}</Text>
            {!!photoStatus && <Text accessibilityLiveRegion="polite" style={styles.description}>{photoStatus}</Text>}
            {recipe.sourceUrl && (
              <View style={{ marginBottom: 14, gap: 6 }}>
                <Text style={styles.description}>{recipe.sourceLabel ?? 'Imported recipe'}</Text>
                <Text selectable style={styles.description}>{recipe.sourceUrl}</Text>
                {recipe.certification && (
                  <BrandCopy style={styles.statText}>
                    {recipe.certification.status === 'certified' ? 'SpiceStrong Certified'
                      : recipe.certification.status === 'not_certified' ? 'Not SpiceStrong Certified'
                        : 'SpiceStrong certification unverified'}
                  </BrandCopy>
                )}
              </View>
            )}

            {/* Quick stats: cook time, steps */}
            <View style={styles.statsRow}>
              {timeMinutes != null && (
                <View style={styles.statBadge}>
                  <Text style={styles.statEmoji}>⏱️</Text>
                  <Text style={styles.statText}>{timeMinutes} min</Text>
                </View>
              )}
              {stepsCount > 0 && (
                <View style={styles.statBadge}>
                  <Text style={styles.statEmoji}>👣</Text>
                  <Text style={styles.statText}>{stepsCount} steps</Text>
                </View>
              )}
              <View style={styles.statBadge}>
                <Text style={styles.statEmoji}>🍽</Text>
                <Text style={styles.statText}>{servingLabel(servings)}</Text>
              </View>
            </View>

            {/* Per-serving nutrition */}
            <RecipeNutritionRecovery recipe={recipe} onUpdated={setRecipe} />
            {hasNutrition && (
              <View style={styles.macroCard}>
                <Text style={styles.macroCardTitle}>{recipe.mealPrep ? "Per Container · Estimate" : "Per Serving"}</Text>
                <View style={styles.macroCardRow}>
                  <View style={styles.macroCardItem}>
                    <Text style={styles.macroCardValue}>{stats.calories}</Text>
                    <Text style={styles.macroCardLabel}>kcal</Text>
                  </View>
                  <View style={styles.macroCardDivider} />
                  <View style={styles.macroCardItem}>
                    <Text style={[styles.macroCardValue, styles.macroCardProtein]}>{stats.proteinG}g</Text>
                    <Text style={styles.macroCardLabel}>Protein</Text>
                  </View>
                  <View style={styles.macroCardDivider} />
                  <View style={styles.macroCardItem}>
                    <Text style={styles.macroCardValue}>{stats.carbsG}g</Text>
                    <Text style={styles.macroCardLabel}>Carbs</Text>
                  </View>
                  <View style={styles.macroCardDivider} />
                  <View style={styles.macroCardItem}>
                    <Text style={styles.macroCardValue}>{stats.fatG}g</Text>
                    <Text style={styles.macroCardLabel}>Fat</Text>
                  </View>
                </View>
              </View>
            )}

            {/* One-line description */}
            {(recipe.description || recipe.chefTip) ? (
              <Text style={styles.description} numberOfLines={2}>
                {recipe.description || recipeNote(recipe.chefTip)}
              </Text>
            ) : null}

            {/* Serving choices and optional preparation checklist */}
            {recipe.mealPrep ? <View style={styles.ingredientSection}>
              <Text style={styles.sectionTitle}>Meal Prep · 5 fixed portions</Text>
              <Text style={styles.description}>All ingredients and steps make five equal {recipe.mealPrep.coldServing ? 'breakfast jars' : 'containers'}. No serving adjustment is needed.</Text>
              <Text style={styles.description}>{recipe.mealPrep.storage}</Text>
              <Text style={styles.description}>{recipe.mealPrep.reheating}</Text>
            </View> : <ServingSelector value={servings} onChange={setServings} label="Serving Size" />}
            {ingredients.length > 0 && (
              <View style={styles.ingredientSection}>
                <Text style={styles.sectionTitle}>Ingredients · {gatheredCount}/{ingredients.length} ready</Text>
                {ingredients.map((ing, i) => (
                  <TouchableOpacity key={quantityTier + '-' + i} style={styles.ingredientRow}
                    accessibilityRole="checkbox" accessibilityState={{ checked: !!checkedIngredients[quantityTier + '-' + i] }}
                    accessibilityLabel={[ing.quantity, ing.name].filter(Boolean).join(' ')}
                    onPress={() => setCheckedIngredients(current => ({ ...current, [quantityTier + '-' + i]: !current[quantityTier + '-' + i] }))}>
                    <Text style={styles.ingredientName}>{checkedIngredients[quantityTier + '-' + i] ? '☑' : '☐'}  {ing.quantity} {ing.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <TouchableOpacity style={styles.ingredientRow} onPress={() => { prepareForNavigation(); router.push({
              pathname: '/screens/IngredientChecklistScreen', params: { recipeId: recipe.id, servings: String(servings) },
            }); }}>
              <Text style={styles.ingredientName}>Shopping tools & ingredient details →</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        {/* Bottom buttons */}
        <View style={styles.bottomBar}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.8}>
            <Text style={styles.backButtonText}>← Back</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.startButton}
            onPress={() => {
              prepareForNavigation();
              router.push({
                pathname: '/screens/IngredientChecklistScreen',
                params: { recipeId: recipe.id, servings: String(servings) },
              });
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.startButtonText}>Start Cooking 🔥</Text>
          </TouchableOpacity>
        </View>
      </View>

    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0D0B09' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  container: { flex: 1 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1A0A00' },
  loadingText: { fontFamily: Typography.fontFamily, color: '#fff', fontSize: Typography.body },

  backBtn: {
    position: 'absolute',
    top: 52,
    left: 16,
    zIndex: 10,
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13,11,9,0.54)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  backText: { fontFamily: Typography.fontFamily,
    color: CARD_WHITE,
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 30,
    ...Platform.select({
      ios: { textShadowColor: 'rgba(0,0,0,0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
    }),
  },

  scroll: { paddingTop: 0, paddingBottom: 100 },

  // Hero
  heroWrap: {
    height: 220,
    overflow: 'hidden',
  },
  heroGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroImage: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    width: '100%',
    height: '100%',
  },
  heroEmoji: {
    fontSize: 80,
    ...Platform.select({
      ios: { textShadowColor: 'rgba(0,0,0,0.2)', textShadowOffset: { width: 2, height: 4 }, textShadowRadius: 8 },
    }),
  },

  // Info card
  infoCard: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    marginHorizontal: 16,
    marginTop: -24,
    borderRadius: 20,
    padding: 20,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
      android: { elevation: 8 },
    }),
  },
  recipeName: { fontFamily: Typography.fontFamily,
    fontSize: Typography.cardTitle,
    fontWeight: '700',
    color: '#1A1A1A',
    marginBottom: 12,
  },

  // Stats
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  statBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF3ED',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 4,
  },
  statEmoji: { fontSize: 13 },
  statText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600', color: '#8B4513' },

  // Per-serving macro card
  macroCard: {
    backgroundColor: '#FFF8F4',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#F0E4DC',
    padding: 14,
    marginBottom: 14,
  },
  macroCardTitle: { fontFamily: Typography.fontFamily,
    fontSize: 11,
    fontWeight: '700',
    color: '#8B7355',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 10,
  },
  macroCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  macroCardItem: { alignItems: 'center', flex: 1 },
  macroCardValue: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: '#1A1A1A' },
  macroCardProtein: { color: '#8F3A1F' },
  macroCardLabel: { fontFamily: Typography.fontFamily, fontSize: 11, color: '#8B7355', marginTop: 2 },
  macroCardDivider: { width: 1, height: 30, backgroundColor: '#F0E4DC' },

  // Description
  description: { fontFamily: Typography.fontFamily,
    fontSize: Typography.label,
    color: '#555',
    lineHeight: 20,
    marginBottom: 16,
  },

  // Ingredients
  ingredientSection: { marginTop: 4 },
  sectionTitle: { fontFamily: Typography.fontFamily,
    fontSize: 17,
    fontWeight: '700',
    color: '#1A1A1A',
    marginBottom: 12,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EDE9E3',
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: ORANGE,
    marginRight: 10,
  },
  ingredientName: { fontFamily: Typography.fontFamily,
    flex: 1,
    fontSize: Typography.label,
    fontWeight: '600',
    color: '#333',
  },

  // Bottom bar
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    paddingTop: 12,
    gap: 12,
    backgroundColor: 'rgba(26,10,0,0.9)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  backButton: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  backButtonText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: Typography.body,
    fontWeight: '600',
  },
  editButton: {
    backgroundColor: 'rgba(143,58,31,0.2)',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.5)',
  },
  editButtonText: { fontFamily: Typography.fontFamily,
    color: '#8F3A1F',
    fontSize: Typography.body,
    fontWeight: '600',
  },
  startButton: {
    flex: 2,
    backgroundColor: ORANGE,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: ORANGE, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  startButtonText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },

});

// Share the original palette with themed component styles.
const baseStyles = styles;

// Explicit light surfaces avoid translating legacy light-card text into white.
const lightStyles = StyleSheet.create({
  screen: { backgroundColor: '#FFFFFF' },
  overlay: { backgroundColor: 'transparent' },
  infoCard: { backgroundColor: '#FFFFFF', shadowOpacity: 0.06 },
  text: { color: '#172334' },
  secondaryText: { color: '#526175' },
  blueText: { color: '#1664D9' },
  onPrimary: { color: '#FFFFFF' },
  macroCard: { backgroundColor: '#F3F6FA', borderColor: '#DCE4EF' },
  divider: { backgroundColor: '#DCE4EF' },
  ingredientRow: { borderBottomColor: '#E4E9F0' },
  statBadge: { backgroundColor: '#EDF4FF' },
  backBtn: { backgroundColor: 'rgba(255,255,255,0.94)', borderColor: '#D7E0EC' },
  backText: { color: '#172334', textShadowColor: 'transparent', textShadowRadius: 0 },
  bottomBar: { backgroundColor: '#FFFFFF', borderTopColor: '#DCE4EF' },
  backButton: { backgroundColor: '#F3F6FA', borderColor: '#DCE4EF' },
  startButton: { backgroundColor: '#1664D9', shadowColor: '#1664D9', shadowOpacity: 0.16 },
});

