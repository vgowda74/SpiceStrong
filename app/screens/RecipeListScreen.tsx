import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import { useAuth } from '@/src/auth/AuthProvider';
import { HomeButton } from '@/components/HomeButton';
import { getRecipeNavigationGeneration, rememberRecipeForNavigation, subscribeRecipeNavigation } from '@/services/recipeNavigationCache';
import { ServingSelector } from '@/components/ServingSelector';
import { isPremium } from '@/services/subscriptionService';
import { needsRecipeNutrition, nutritionIngredientKey, repairManualRecipeNutrition } from '@/services/manualRecipeNutritionService';
import { getRecipes as getLocalNutritionRecipes } from '@/src/store/recipes';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Dimensions,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';

import RecipeCard, { type RecipeDifficulty, type CardNutrition } from '../../components/RecipeCard';
import { CommunityReviewsModal } from '../../components/CommunityReviewsModal';
import { getAllRecipesForProteinWithRefresh, getAllRecipesForProtein, getCompletionStats, SavedRecipe, type MealType } from '../../src/store/recipes';
import { type NutritionInfo, BUILTIN_RECIPES } from '../../src/data/builtInRecipes';
import { adminDeactivateRecipe, adminPublishRecipe, getCachedRecipeImageUrlsForRecipes, deleteAIRecipe } from '../../services/recipeService';
import { getDietaryRestrictions, applyDietaryFilter } from '../../services/dietaryService';
import { getPantryIngredientNames } from '../../services/pantryService';
import {
  addToMealPlan,
  SLOT_LABELS,
  TRACKER_SLOT_ORDER,
  type MealSlot,
} from '../../services/mealPlanService';
import { getRecipeCardImage } from '../../src/data/recipeImages';
import { loadRecipeImages } from '../../services/imageGenerationService';
import type { ImageSourcePropType } from 'react-native';
import { getRatings, getFavourites, toggleFavourite, getCookCounts, type RatingsMap, type CookCountMap } from '../../src/store/ratingsFavourites';
import { ProfileMenu } from '../../components/ProfileMenu';
import { getRecipeRatings, type RecipeRatings } from '../../services/ratingsService';
import { saveRecipe as saveLocalRecipe } from '../../src/store/recipes';
import { Premium } from '../../src/theme/premium';
import { isAdmin } from '../../services/adminService';
import { filterRecipesForPreference, getDietPreference, isNonVegProteinId } from '../../src/utils/dietPreference';

const screenWidth = Dimensions.get('window').width;
// imageCacheService no longer needed — expo-image handles caching

const builtInIds = new Set(BUILTIN_RECIPES.map((r) => r.id));

/** Protein header images — keyed by protein ID */
const PROTEIN_HEADER_IMAGES: Record<string, ImageSourcePropType> = {
  chicken: require('../../assets/images/Protein/Chicken.jpg'),
  beef: require('../../assets/images/Protein/Beef.jpg'),
  lamb: require('../../assets/images/Protein/Lamb.jpg'),
  goat: require('../../assets/images/Protein/goat.jpg'),
  pork: require('../../assets/images/Protein/Pork.jpg'),
  fish: require('../../assets/images/Protein/Fish.jpg'),
  prawns: require('../../assets/images/Protein/Prawn.jpg'),
  eggs: require('../../assets/images/Protein/Egg.jpg'),
  paneer: require('../../assets/images/Protein/paneer.png'),
  tofu: require('../../assets/images/Protein/Tofu.jpg'),
  soy: require('../../assets/images/Protein/Soy.jpg'),
  beans: require('../../assets/images/Protein/Beans.jpg'),
  milk: require('../../assets/images/Protein/Dairy.jpg'),
  whey: require('../../assets/images/Protein/ProteinPowder.jpg'),
};

function imageSourceToUri(source: ImageSourcePropType | undefined): string | null {
  if (!source || typeof source === 'number') return null;
  if (Array.isArray(source)) {
    const first = source.find((item) => item && typeof item !== 'number' && typeof item.uri === 'string');
    return first && typeof first !== 'number' ? first.uri ?? null : null;
  }
  return typeof source.uri === 'string' ? source.uri : null;
}

function prefetchImageSources(sources: (ImageSourcePropType | undefined)[]): void {
  const uris = Array.from(new Set(sources.map(imageSourceToUri).filter((uri): uri is string => Boolean(uri))));
  uris.slice(0, 8).forEach((uri) => {
    Image.prefetch(uri, { cachePolicy: 'disk' }).catch(() => {});
  });
}
// AsyncStorage no longer needed — deleteAIRecipe handles all cleanup

const HEADER_ORANGE = Premium.color.spice;
const DARK_PILL = Premium.color.ink;
const LIGHT_BG = '#FAF7F2';
const CARD_WHITE = Premium.color.cream;
const CREAM_LABEL = Premium.color.creamMuted;
const WARM_CREAM = '#FDF8F3';
const TAB_INACTIVE = 'rgba(248,241,232,0.08)';
const TAB_ACTIVE_BG = Premium.color.cream;

type FilterTab = 'meal_prep' | 'all' | 'breakfast' | 'lunch_dinner' | 'snack_dessert' | 'favourites' | 'lunch' | 'dinner' | 'snack' | 'dessert';

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'meal_prep', label: 'Meal Prep' },
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch_dinner', label: 'Lunch/Dinner' },
  { key: 'snack_dessert', label: 'Snack/Dessert' },
  { key: 'favourites', label: 'Favourites' },
];
const DISCOVERY_TABS: { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'meal_prep', label: 'Meal Prep' }, { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' }, { key: 'dinner', label: 'Dinner' },
  { key: 'snack', label: 'Snacks' }, { key: 'dessert', label: 'Dessert' }, { key: 'favourites', label: 'Favourites' },
];

export default function RecipeListScreen() {
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const stackHeader = windowWidth < 360 || fontScale > 1.25;
  const owner = useAuth().session?.user.id;
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const loadCycle = useRef(0);
  const nutritionLocalIds = useRef<Promise<Set<string>> | null>(null);
  const nutritionRepairAttempts = useRef(new Set<string>());
  const favouriteMutation = useRef(0);
  const themeColor = useAppThemeColor();
  const { theme } = useAppTheme();
  const calendarAccent = theme === 'performance' ? '#1664D9' : '#8F3A1F';
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{
    proteinId: string;
    proteinName: string;
    proteinEmoji: string;
    // Filter params returned from RecipeFilterScreen
    filterApplied?: string;
    f_fitnessGoal?: string;
    f_proteinRange?: string;
    f_carbsRange?: string;
    f_fatRange?: string;
    f_spiceLevel?: string;
    f_cookingTime?: string;
    f_difficulty?: string;
    f_meatType?: string;
    f_cookingMethod?: string;
    f_cuisine?: string;
    f_calorieRange?: string;
    f_mealPrep?: string;
    q?: string;
    category?: FilterTab;
    date?: string;
  }>();
  const { proteinId, proteinName, proteinEmoji } = params;
  const isDiscovery = proteinId === 'all';
  const [search, setSearch] = useState(params.q ?? '');

  const [recipeState, setRecipeState] = useState(() => ({ recipes: [] as SavedRecipe[], generation: getRecipeNavigationGeneration() }));
  const { recipes, generation: recipesGeneration } = recipeState;
  const recipesGenerationRef = useRef(recipesGeneration);
  recipesGenerationRef.current = recipesGeneration;
  const setRecipes = useCallback((update: SavedRecipe[] | ((current: SavedRecipe[]) => SavedRecipe[])) => {
    setRecipeState(current => ({ ...current, recipes: typeof update === 'function' ? update(current.recipes) : update }));
  }, []);
  const replaceLoadedRecipes = useCallback((loaded: SavedRecipe[], generation: number) => {
    setRecipeState(current => generation === getRecipeNavigationGeneration() ? { recipes: loaded, generation } : current);
  }, []);
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const [isAdminUser, setIsAdminUser] = useState(false);
  useEffect(() => { isAdmin().then(setIsAdminUser); }, []);
  useEffect(() => {
    getDietPreference().then((preference) => {
      if (preference === 'veg' && isNonVegProteinId(proteinId)) {
        router.dismissTo('/screens/ProteinSelectionScreen');
      }
    });
  }, [proteinId, router]);
  const [activeFilter, setActiveFilter] = useState<FilterTab>(params.category ?? 'all');
  useEffect(() => {
    if (params.q !== undefined) setSearch(params.q);
    if (params.category) setActiveFilter(params.category);
  }, [params.q, params.category]);
  const [pantryNames, setPantryNames] = useState<string[]>([]);
  const [pantryFilterOn, setPantryFilterOn] = useState(false);
  // ── Advanced filter state (set via RecipeFilterScreen) ──
  const [filterFitnessGoal, setFilterFitnessGoal] = useState<string | null>(null);
  const [filterProteinRange, setFilterProteinRange] = useState<string | null>(null);
  const [filterCarbsRange, setFilterCarbsRange] = useState<string | null>(null);
  const [filterFatRange, setFilterFatRange] = useState<string | null>(null);
  const [filterSpice, setFilterSpice] = useState<string | null>(null);
  const [filterTime, setFilterTime] = useState<string | null>(null);
  const [filterDifficulty, setFilterDifficulty] = useState<string | null>(null);
  const [filterMeatType, setFilterMeatType] = useState<string | null>(null);
  const [filterCookingMethod, setFilterCookingMethod] = useState<string | null>(null);
  const [filterCuisine, setFilterCuisine] = useState<string | null>(null);
  const [filterCalorieRange, setFilterCalorieRange] = useState<string | null>(null);
  const [filterMealPrep, setFilterMealPrep] = useState<string[]>([]);

  // ── Meal Plan modal state ──
  const [mealPlanRecipe, setMealPlanRecipe] = useState<SavedRecipe | null>(null);
  const [mealPlanOpen, setMealPlanOpen] = useState(false);
  const [mpServings, setMpServings] = useState(1);
  const [mpSelectedDate, setMpSelectedDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [mpCalMonth, setMpCalMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });
  useEffect(() => {
    if (!params.date || !/^\d{4}-\d{2}-\d{2}$/.test(params.date)) return;
    const selected = new Date(`${params.date}T12:00:00`);
    if (!Number.isFinite(selected.getTime())) return;
    setMpSelectedDate(params.date);
    setMpCalMonth({ year: selected.getFullYear(), month: selected.getMonth() + 1 });
  }, [params.date]);
  const [mpSelectedSlot, setMpSelectedSlot] = useState<MealSlot | null>(null);
  const [mpAdding, setMpAdding] = useState(false);
  const mpAddLock = useRef(false);
  const premiumCheck = useRef<Promise<boolean> | undefined>(undefined);
  const [addedMessage, setAddedMessage] = useState('');
  const [mpSaveError, setMpSaveError] = useState('');
  useEffect(() => {
    if (!addedMessage) return;
    const timer = setTimeout(() => setAddedMessage(''), 3500);
    return () => clearTimeout(timer);
  }, [addedMessage]);

  const mpToday = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const MP_MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  const mpCalendarDays = useMemo(() => {
    const { year, month } = mpCalMonth;
    const firstDay = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const days: (string | null)[] = Array(firstDay).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      days.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    while (days.length % 7 !== 0) days.push(null);
    return days;
  }, [mpCalMonth]);

  const openMealPlan = (recipe: SavedRecipe) => {
    if (mpAddLock.current) return;
    premiumCheck.current = isPremium().catch(() => false);
    setAddedMessage('');
    setMpSaveError('');
    setMpServings(1);
    setMealPlanRecipe(recipe);
    setMpSelectedSlot((recipe.mealType as MealSlot) ?? null);
    setMealPlanOpen(true);
  };

  const closeMealPlan = () => { if (!mpAddLock.current) setMealPlanOpen(false); };

  const handleAddToMealPlan = async () => {
    if (!mealPlanRecipe || !mpSelectedSlot || mpAddLock.current) return;
    mpAddLock.current = true;
    setMpAdding(true);
    setMpSaveError('');
    setMealPlanOpen(false);
    try {
      const preference = await getDietPreference();
      if (!filterRecipesForPreference([mealPlanRecipe], preference).length) {
        throw new Error('This recipe does not match your current Dietary Choices. Choose a vegetarian recipe.');
      }
      const result = await addToMealPlan(mpSelectedDate, mpSelectedSlot, {
        id: mealPlanRecipe.id, name: mealPlanRecipe.name, proteinName: mealPlanRecipe.proteinName,
        proteinEmoji: mealPlanRecipe.proteinEmoji, mealType: mealPlanRecipe.mealType, loggedServings: mpServings,
      }, { sourceRecipe: mealPlanRecipe, premiumCheck: premiumCheck.current });
      if (!result.success) throw new Error(result.error ?? 'Could not save this meal. Please try again.');
      setAddedMessage(`Added to ${SLOT_LABELS[mpSelectedSlot]} · ${mpSelectedDate}`);
    } catch (error) {
      setMpSaveError(error instanceof Error ? error.message : 'Could not save this meal. Please try again.');
      setMealPlanOpen(true);
    } finally { mpAddLock.current = false; setMpAdding(false); }
  };

  // Pick up filter params returned from RecipeFilterScreen
  useEffect(() => {
    if (params.filterApplied !== 'true') return;
    const str = (v?: string) => (v && v.length > 0) ? v : null;
    const arr = (v?: string): string[] => {
      if (!v || v === '[]') return [];
      try { return JSON.parse(v); } catch { return []; }
    };
    setFilterFitnessGoal(str(params.f_fitnessGoal));
    setFilterProteinRange(str(params.f_proteinRange));
    setFilterCarbsRange(str(params.f_carbsRange));
    setFilterFatRange(str(params.f_fatRange));
    setFilterSpice(str(params.f_spiceLevel));
    setFilterTime(str(params.f_cookingTime));
    setFilterDifficulty(str(params.f_difficulty));
    setFilterMeatType(str(params.f_meatType));
    setFilterCookingMethod(str(params.f_cookingMethod));
    setFilterCuisine(str(params.f_cuisine));
    setFilterCalorieRange(str(params.f_calorieRange));
    setFilterMealPrep(arr(params.f_mealPrep).filter(tag => !["Meal Prep recipes", "Meal prep ready"].includes(tag)));
    console.log('[SpiceStrong] Filters applied:', {
      fitnessGoal: str(params.f_fitnessGoal),
      difficulty: str(params.f_difficulty),
      spice: str(params.f_spiceLevel),
      time: str(params.f_cookingTime),
    });
  }, [params.filterApplied, params.f_fitnessGoal, params.f_proteinRange, params.f_carbsRange, params.f_fatRange, params.f_spiceLevel, params.f_cookingTime, params.f_difficulty, params.f_meatType, params.f_cookingMethod, params.f_cuisine, params.f_calorieRange, params.f_mealPrep]);

  const [ratings, setRatings] = useState<RatingsMap>({});
  const [favourites, setFavourites] = useState<string[]>([]);
  const [cookCounts, setCookCounts] = useState<CookCountMap>({});

  // AI dish images for recipe cards (keyed by recipeId -> local URI)
  const [aiDishImages, setAiDishImages] = useState<Record<string, string>>({});

  // Supabase hero image URIs (keyed by recipeId -> local cached URI)
  const [supabaseHeroImages, setSupabaseHeroImages] = useState<Record<string, string>>({});

  // Loading state for skeleton
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => subscribeRecipeNavigation(() => {
    replaceLoadedRecipes([], getRecipeNavigationGeneration());
    setHasLoaded(false);
    setMealPlanOpen(false);
    setMealPlanRecipe(null);
  }), [replaceLoadedRecipes]);

  // Community ratings cache (persists across re-renders, fetched once per recipeId)
  const communityRatingsCache = useRef<Record<string, RecipeRatings>>({});
  const communityRequests = useRef(new Set<string>());
  const visibleCommunityIds = useRef<string[]>([]);
  const [visibleRecipeIds, setVisibleRecipeIds] = useState<string[]>([]);
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: { item: SavedRecipe }[] }) => {
    const ids = viewableItems.map(({ item }) => item.id);
    visibleCommunityIds.current = ids;
    setVisibleRecipeIds(ids);
  }).current;
  const [communityRatings, setCommunityRatings] = useState<Record<string, RecipeRatings>>({});
  const [communityLoading, setCommunityLoading] = useState<Record<string, boolean>>({});


  // Modal state
  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [reviewModalRecipeId, setReviewModalRecipeId] = useState<string>('');
  const [reviewModalRecipeName, setReviewModalRecipeName] = useState<string>('');

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setLoadFailed(false);
      const cycle = ++loadCycle.current;
      nutritionLocalIds.current = null;
      nutritionRepairAttempts.current.clear();
      const loadGeneration = getRecipeNavigationGeneration();
      // A diet change invalidates previously selectable cards and modal drafts.
      // Keep ordinary same-preference refreshes fast without showing stale meat.
      if (recipesGenerationRef.current !== loadGeneration) {
        replaceLoadedRecipes([], loadGeneration);
        setHasLoaded(false);
        setMealPlanOpen(false);
        setMealPlanRecipe(null);
      }
      const isCurrent = () => !cancelled && cycle === loadCycle.current
        && currentOwner.current === owner && loadGeneration === getRecipeNavigationGeneration();
      // These account details enrich cards/filters, but never gate recipe display.
      void getRatings().then(value => { if (isCurrent()) setRatings(value); }).catch(() => {});
      const favouriteVersion = favouriteMutation.current;
      void getFavourites().then(value => { if (isCurrent() && favouriteVersion === favouriteMutation.current) setFavourites(value); }).catch(() => {});
      void getCookCounts().then(value => { if (isCurrent()) setCookCounts(value); }).catch(() => {});
      void getPantryIngredientNames().then(value => { if (isCurrent()) setPantryNames(value); }).catch(() => {});
      const load = async () => {
        const [result, dietary] = await Promise.all([
          getAllRecipesForProteinWithRefresh(proteinId, owner, loadGeneration),
          getDietaryRestrictions(),
        ]);

        if (!isCurrent()) return;
        // Filter out deleted, stuck building recipes (>10min old), + apply dietary restrictions
        const tenMinAgo = Date.now() - 10 * 60 * 1000;
        const filtered_initial = applyDietaryFilter(
          result.recipes.filter(r =>
            !deletedIdsRef.current.has(r.id) &&
            !(r.status === 'building' && r.createdAt < tenMinAgo)
          ),
          dietary
        );
        replaceLoadedRecipes(filtered_initial, loadGeneration);
        setHasLoaded(true);

        // Load recipe images with type-aware fallback chains:
        // Native recipes (curated): Supabase Storage → built-in static → emoji
        // AI recipes (user-generated): AI-generated → Supabase Storage → emoji
        let imageLoadVersion = 0;
        const loadDishImages = async (allRecipes: SavedRecipe[]) => {
          const version = ++imageLoadVersion;
          // Public hero URLs arrive together from the recipe query/cache. Render
          // those before any private photo lookup or signed-URL request finishes.
          const urls = await getCachedRecipeImageUrlsForRecipes(allRecipes.map(item => item.id));
          if (!isCurrent() || version !== imageLoadVersion) return;
          const heroes = Object.fromEntries(allRecipes.map(item => [item.id, urls[item.id]?.heroUrl ?? '']));
          if (Object.keys(heroes).length) setSupabaseHeroImages(previous => ({ ...previous, ...heroes }));
          const visible = new Set(visibleCommunityIds.current);
          const privateCandidates = allRecipes.filter(item => !builtInIds.has(item.id)
            && !item.id.startsWith('spicestrong-') && !item.id.startsWith('curated-'));
          const ordered = [...privateCandidates.filter(item => visible.has(item.id)), ...privateCandidates.filter(item => !visible.has(item.id))];
          for (let start = 0; start < ordered.length; start += 4) {
            if (!isCurrent() || version !== imageLoadVersion) return;
            await Promise.all(ordered.slice(start, start + 4).map(async item => {
              const dish = (await loadRecipeImages(item.id, { heroOnly: true }))?.dishImage;
              if (!isCurrent() || version !== imageLoadVersion) return;
              // Publish each ready card; one slow lookup must not hold its peers.
              setAiDishImages(previous => previous[item.id] === (dish ?? '') ? previous : { ...previous, [item.id]: dish ?? '' });
            }));
          }
        };

        void loadDishImages(filtered_initial).catch(() => {});

        // Background refresh from Supabase (stale-while-revalidate)
        result.refresh.then(async (fresh) => {
          if (!isCurrent() || !fresh) return;
          // Filter out deleted, stuck building recipes, + apply dietary restrictions
          const filtered_fresh = applyDietaryFilter(
            fresh.filter(r =>
              !deletedIdsRef.current.has(r.id) &&
              !(r.status === 'building' && r.createdAt < tenMinAgo)
            ),
            dietary
          );
          replaceLoadedRecipes(filtered_fresh, loadGeneration);
          await loadDishImages(filtered_fresh);
        }).catch(() => {});
      };
      void load().catch(error => {
        if (isCurrent()) {
          setLoadFailed(true);
          console.warn('[SpiceStrong] Recipe list could not load:', error);
        }
      });
      return () => {
        cancelled = true;
        if (loadCycle.current === cycle) loadCycle.current += 1;
      };
    }, [proteinId, owner, replaceLoadedRecipes, loadAttempt])
  );

  // Repair old local recipes independently of image generation or approval.
  useEffect(() => {
    const candidates = recipes.filter(recipe => recipe.status !== 'building'
      && recipe.nutritionCalculation?.status !== 'unavailable' && needsRecipeNutrition(recipe));
    if (!owner || !candidates.length) return;
    let active = true;
    const cycle = loadCycle.current;
    const generation = getRecipeNavigationGeneration();
    const isCurrent = () => active && currentOwner.current === owner && cycle === loadCycle.current
      && generation === getRecipeNavigationGeneration();
    void (async () => {
      // Membership is stable while this screen stays focused. Reuse its read
      // across refreshes and nutrition updates instead of reloading the library.
      const membership = nutritionLocalIds.current ?? getLocalNutritionRecipes(proteinId).then(items => new Set(items.map(recipe => recipe.id)));
      nutritionLocalIds.current = membership;
      const localIds = await membership.catch(error => {
        if (nutritionLocalIds.current === membership) nutritionLocalIds.current = null;
        throw error;
      });
      for (const recipe of candidates) {
        if (!isCurrent()) break;
        if (!localIds.has(recipe.id)) continue;
        const attempt = `${recipe.id}:${nutritionIngredientKey(recipe)}`;
        if (nutritionRepairAttempts.current.has(attempt)) continue;
        nutritionRepairAttempts.current.add(attempt);
        try {
          const updated = await repairManualRecipeNutrition(recipe);
          if (isCurrent()) setRecipes(current => current.map(item => item.id === updated.id ? updated : item));
        } catch { /* Details screen offers a retry without interrupting browsing. */ }
      }
    })().catch(() => {});
    return () => { active = false; };
  }, [recipes, proteinId, owner, setRecipes]);

  // Poll for building recipes — refresh when they become ready
  useEffect(() => {
    const hasBuilding = recipes.some((r) => r.status === 'building');
    if (!hasBuilding) return;

    let active = true;
    let polling = false;
    const interval = setInterval(async () => {
      if (polling || !active || currentOwner.current !== owner) return;
      polling = true;
      const loadGeneration = getRecipeNavigationGeneration();
      const cycle = loadCycle.current;
      const isNavigationCurrent = () => currentOwner.current === owner && cycle === loadCycle.current
        && loadGeneration === getRecipeNavigationGeneration();
      const isCurrent = () => active && isNavigationCurrent();
      try {
        const allRecipes = await getAllRecipesForProtein(proteinId);
        if (!isCurrent()) return;
        const stillBuilding = allRecipes.some((r) => r.status === 'building');
        replaceLoadedRecipes(allRecipes, loadGeneration);

        // Reload hero images only when recipes finish building.
        if (!stillBuilding) {
          const aiRecipes = allRecipes.filter((r) => !builtInIds.has(r.id));
          await Promise.all(aiRecipes.map(async (r) => {
            const imgs = await loadRecipeImages(r.id, { heroOnly: true });
            // Publishing ready recipes restarts this effect. Their image reads
            // may still finish for the same account/navigation, but not a new one.
            if (isNavigationCurrent() && imgs?.dishImage) {
              const dishImage = imgs.dishImage;
              setAiDishImages(previous => previous[r.id] === dishImage ? previous : { ...previous, [r.id]: dishImage });
            }
          }));
        }
      } catch { /* A later poll or focus refresh retries without blocking cards. */ }
      finally { polling = false; }
    }, 5000);

    return () => { active = false; clearInterval(interval); };
  }, [recipes, proteinId, owner]);

  // Fetch community ratings for visible recipes (cached per recipeId)
  const fetchCommunityRating = useCallback(async (recipeId: string) => {
    if (communityRatingsCache.current[recipeId]) return; // already cached
    const requestKey = `${owner ?? ''}:${loadCycle.current}:${recipeId}`;
    if (communityRequests.current.has(requestKey)) return;
    communityRequests.current.add(requestKey);
    const cycle = loadCycle.current;
    const generation = getRecipeNavigationGeneration();
    const isCurrent = () => currentOwner.current === owner && cycle === loadCycle.current
      && generation === getRecipeNavigationGeneration();
    setCommunityLoading((prev) => ({ ...prev, [recipeId]: true }));
    try {
      const data = await getRecipeRatings(recipeId);
      if (!isCurrent()) return;
      communityRatingsCache.current[recipeId] = data;
      setCommunityRatings((prev) => ({ ...prev, [recipeId]: data }));
    } catch {
      // silently fail
    } finally {
      communityRequests.current.delete(requestKey);
      if (isCurrent()) setCommunityLoading((prev) => ({ ...prev, [recipeId]: false }));
    }
  }, [owner]);

  // Clear cache and re-fetch community ratings every time screen gains focus
  useFocusEffect(
    useCallback(() => {
      // Refresh only once per focus (e.g. after submitting a review), and only
      // for visible cards. Recipe refreshes no longer clear/refetch every rating.
      communityRatingsCache.current = {};
      setCommunityLoading({});
      visibleCommunityIds.current.forEach(id => { void fetchCommunityRating(id); });
    }, [fetchCommunityRating])
  );

  useEffect(() => {
    visibleRecipeIds.forEach(id => { void fetchCommunityRating(id); });
  }, [visibleRecipeIds, fetchCommunityRating]);

  const handleRatingPress = useCallback((recipeId: string, recipeName: string) => {
    const data = communityRatings[recipeId];
    if (data) {
      setReviewModalRecipeId(recipeId);
      setReviewModalRecipeName(recipeName);
      setReviewModalVisible(true);
    }
  }, [communityRatings]);

  const totalCount = recipes.length;


  const handleDelete = (recipe: SavedRecipe) => {
    Alert.alert(
      'Delete Recipe',
      `Delete "${recipe.name}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const success = await deleteAIRecipe(recipe.id, recipe.proteinId);
              if (success) {
                // Track deleted ID so background refresh can't bring it back
                deletedIdsRef.current.add(recipe.id);
                setRecipes((prev) => prev.filter((r) => r.id !== recipe.id));
              }
            } catch (e) {
              console.error('Delete failed', e);
            }
          },
        },
      ]
    );
  };

  const handleToggleFavourite = useCallback(async (recipeId: string, e?: { stopPropagation: () => void }) => {
    e?.stopPropagation();
    favouriteMutation.current += 1;
    const nowFav = await toggleFavourite(recipeId);
    if (currentOwner.current !== owner) return;
    setFavourites((prev) =>
      nowFav ? [...prev, recipeId] : prev.filter((id) => id !== recipeId)
    );
  }, [owner]);

  const handleRecipeMenu = (item: SavedRecipe) => {
    const isCurated = item.source === 'curated' || item.id.startsWith('spicestrong-') || item.id.startsWith('curated-');
    const isOwn = item.source === 'user' || item.source === 'ai';

    const isFav = favourites.includes(item.id);

    const options: { text: string; onPress?: () => void; style?: 'destructive' | 'cancel' }[] = [
      // Favorite
      {
        text: isFav ? '★ Remove from Favourites' : '☆ Add to Favourites',
        onPress: () => handleToggleFavourite(item.id),
      },
      // Add to Meal Plan
      {
        text: '📅 Add to Meal Plan',
        onPress: () => openMealPlan(item),
      },
      // Edit
      {
        text: isCurated ? '✏️ Edit as Copy' : '✏️ Edit',
        onPress: () => {
          if (isCurated) {
            const copyId = `copy-${Date.now()}`;
            router.push({
              pathname: '/screens/AddRecipeScreen',
              params: {
                proteinId: item.proteinId,
                proteinName: item.proteinName,
                proteinEmoji: item.proteinEmoji,
                editRecipeId: item.id,
                copyAsNew: 'true',
                copyId,
              },
            });
          } else {
            router.push({
              pathname: '/screens/AddRecipeScreen',
              params: {
                proteinId: item.proteinId,
                proteinName: item.proteinName,
                proteinEmoji: item.proteinEmoji,
                editRecipeId: item.id,
              },
            });
          }
        },
      },
    ];

    // ── Delete logic ──
    // Admin: can delete ANY recipe (curated via Supabase soft-delete, own via local)
    // Regular users: can only delete their own recipes (user/ai source)
    if (isAdminUser || isOwn) {
      options.push({
        text: '🗑 Delete',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Delete Recipe', `Delete "${item.name}"?`, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                try {
                  if (isAdminUser) {
                    await adminDeactivateRecipe(item.id, item.proteinId);
                  } else {
                    if (!await deleteAIRecipe(item.id, item.proteinId)) throw new Error('Could not delete this recipe. Please try again.');
                  }
                  // Hide immediately in this screen. Only regular user deletes should persist
                  // in the local blocklist; admin moderation is governed by backend is_active.
                  deletedIdsRef.current.add(item.id);
                  setRecipes((prev) => prev.filter((r) => r.id !== item.id));
                  Alert.alert('Deleted', `"${item.name}" removed.`);
                } catch (e: any) {
                  Alert.alert('Error', e?.message || 'Could not delete.');
                }
              },
            },
          ]);
        },
      });
    }


    if (isAdminUser && !isCurated) {
      options.push({
        text: 'Publish for Everyone',
        onPress: () => {
          Alert.alert('Publish Recipe', `Make "${item.name}" visible to all users?`, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Publish',
              onPress: async () => {
                try {
                  await adminPublishRecipe(item);
                  setRecipes((prev) => prev.map((recipe) => recipe.id === item.id ? { ...recipe, source: 'curated', status: 'ready' } : recipe));
                  Alert.alert('Published', `"${item.name}" is now live for all users.`);
                } catch (e: any) {
                  const message = String(e?.message || '');
                  const needsAdminSetup = message.includes('Admin database function is missing')
                    || message.includes('PGRST202')
                    || message.includes('spicestrong_admin_update_recipe');
                  Alert.alert(
                    needsAdminSetup ? 'Admin Setup Needed' : 'Publish Failed',
                    needsAdminSetup
                      ? 'Supabase is missing the admin publish/delete function. Run supabase/admin-device-policies.sql in the Supabase SQL Editor, then try again.'
                      : message || 'Could not publish.',
                  );
                }
              },
            },
          ]);
        },
      });
    }

    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(item.name, 'What would you like to do?', options);
  };

  const renderRecipeCard = (item: SavedRecipe) => {
    const timeMinutes = (item as SavedRecipe & { timeMinutes?: number }).timeMinutes ?? null;
    const difficultyRaw = (item as SavedRecipe & { difficulty?: string }).difficulty ?? '—';
    const proteinPer100g = (item as SavedRecipe & { proteinPer100g?: number }).proteinPer100g ?? null;
    const cardDifficulty: RecipeDifficulty =
      difficultyRaw === 'Medium' ? 'Medium' : difficultyRaw === 'Hard' ? 'Hard' : 'Easy';
    const gradient: readonly [string, string] = (item as SavedRecipe & { gradient?: [string, string] }).gradient ?? ['#8B4513', '#5D2E0C'];
    const builtInImage = getRecipeCardImage(item.id);
    const aiDishUri = aiDishImages[item.id];
    const supabaseHeroUri = supabaseHeroImages[item.id];
    const isNativeRecipe = builtInIds.has(item.id) || item.id.startsWith('spicestrong-') || item.id.startsWith('curated-');
    // Native recipes: Supabase Storage → built-in static → emoji
    // AI recipes: AI-generated → Supabase Storage → emoji
    const cardImage = isNativeRecipe
      ? (supabaseHeroUri ? { uri: supabaseHeroUri } : builtInImage)
      : (aiDishUri ? { uri: aiDishUri } : supabaseHeroUri ? { uri: supabaseHeroUri } : item.sourceImageUrl ? { uri: item.sourceImageUrl } : undefined);
    const cardIndex = listData.findIndex((recipe) => recipe.id === item.id);
    // All nutrition displayed as PER SERVING using getCompletionStats
    const stats = getCompletionStats(item, '2-3 servings');
    // Pipeline per-serving values (from Edamam via classification pipeline) — already per-serving
    const pCal = item.pipelineCalories;
    const pPro = item.pipelineProteinG;
    const pFat = item.pipelineFatG;
    const pCarb = item.pipelineCarbsG;

    const cardNutrition: CardNutrition | undefined = (pCal || pPro) ? {
      calories: pCal ?? 0,
      proteinG: pPro ?? 0,
      fatG: pFat ?? 0,
      carbsG: pCarb ?? 0,
      fiberG: 0,
      sugarG: 0,
      sodiumMg: 0,
    } : stats.calories > 0 ? {
      calories: stats.calories,
      proteinG: stats.proteinG,
      fatG: stats.fatG,
      carbsG: stats.carbsG,
      fiberG: stats.fiberG,
      sugarG: stats.sugarG,
      sodiumMg: stats.sodiumMg,
    } : undefined;
    // Use community rating if available, fall back to personal rating
    const community = communityRatings[item.id];
    const ratingValue = community?.averageRating ?? ratings[item.id];
    const ratingString = ratingValue != null && ratingValue >= 1 ? Number(ratingValue).toFixed(1) : undefined;
    const ratingCount = community?.totalCount;
    const isLoading = communityLoading[item.id] ?? false;
    const description = item.description ?? item.chefTip ?? '';

    return (
      <RecipeCard
        imageFit={item.mealPrep ? "contain" : "cover"}
        name={item.name}
        description={description}
        time={timeMinutes != null ? `${timeMinutes} min` : '—'}
        protein={stats.proteinG > 0 ? `${stats.proteinG}g protein` : '—'}
        difficulty={cardDifficulty}
        rating={ratingString}
        communityCount={ratingCount}
        communityLoading={isLoading}
        cookCount={item.communityCookCount || cookCounts[item.id] || 0}
        emoji={item.proteinEmoji ?? '🍽️'}
        imageSource={cardImage}
        imagePriority={cardIndex >= 0 && cardIndex < 4 ? 'high' : 'normal'}
        isFavorite={favourites.includes(item.id)}
        onFavoriteToggle={(e) => handleToggleFavourite(item.id, e)}
        onPress={() => {
          rememberRecipeForNavigation(owner, item, recipesGeneration);
          router.push({
            pathname: '/screens/RecipeOverviewScreen',
            params: { recipeId: item.id, servings: '1' },
          });
        }}
        onMenuPress={() => handleRecipeMenu(item)}
        onMealPlan={() => openMealPlan(item)}
        onRatingPress={() => handleRatingPress(item.id, item.name)}
        accentColors={gradient}
        nutrition={cardNutrition}
        isBuilding={item.status === 'building'}
      />
    );
  };

  const activeFilterCount = [
    filterFitnessGoal, filterProteinRange, filterCarbsRange, filterFatRange,
    filterSpice, filterTime, filterDifficulty, filterMeatType,
    filterCookingMethod, filterCuisine, filterCalorieRange,
  ].filter(Boolean).length + filterMealPrep.length;
  const openFilters = (initialTab: 'quick' | 'advanced') => router.push({ pathname: '/screens/RecipeFilterScreen', params: {
    proteinId, proteinName, proteinEmoji, initialTab, q: search, category: activeFilter, date: params.date ?? '',
    fitnessGoal: filterFitnessGoal || '', proteinRange: filterProteinRange || '', carbsRange: filterCarbsRange || '', fatRange: filterFatRange || '',
    spiceLevel: filterSpice || '', cookingTime: filterTime || '', difficulty: filterDifficulty || '', meatType: filterMeatType || '',
    cookingMethod: filterCookingMethod || '', cuisine: filterCuisine || '', calorieRange: filterCalorieRange || '', mealPrep: JSON.stringify(filterMealPrep),
  } });

  const listData = useMemo(() => {
    let filtered: SavedRecipe[];
    if (activeFilter === 'all') {
      filtered = recipes;
    } else if (activeFilter === 'meal_prep') {
      filtered = recipes.filter(recipe => !!recipe.mealPrep);
    } else if (activeFilter !== 'favourites') {
      filtered = recipes.filter((r) => {
        const mt: string = r.mealType ?? 'lunch_dinner';
        if (activeFilter === 'lunch' || activeFilter === 'dinner') return mt === activeFilter || mt === 'lunch_dinner';
        if (activeFilter === 'snack' || activeFilter === 'dessert') return mt === activeFilter || mt === 'snack_dessert';
        return mt === activeFilter;
      });
    } else {
      // favourites
      filtered = recipes.filter((r) => favourites.includes(r.id));
    }

    const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (words.length) filtered = filtered.filter(recipe => {
      const text = [recipe.name, recipe.description, recipe.proteinName, recipe.cuisine, recipe.cuisineType,
        ...Object.values(recipe.ingredients).flatMap(items => items.map(item => item.name))].filter(Boolean).join(' ').toLowerCase();
      return words.every(word => text.includes(word));
    });
    // ── Pantry filter (checkbox, applied on top of any tab) ──
    if (pantryFilterOn && pantryNames.length > 0) {
      filtered = filtered.filter((r) => {
        const recipeIngs = (r.ingredients?.['2-3 servings'] ?? []).map((i) => i.name.toLowerCase());
        if (recipeIngs.length === 0) return false;
        const matched = recipeIngs.filter((ing) =>
          pantryNames.some((pn) => ing.includes(pn) || pn.includes(ing))
        );
        return matched.length >= recipeIngs.length * 0.5;
      });
    }

    // ── Apply advanced filters ──
    // Helper: get per-serving nutrition (pipeline values first, then getCompletionStats)
    const perServing = (r: SavedRecipe) => {
      const s = getCompletionStats(r, '2-3 servings');
      return {
        protein: r.pipelineProteinG ?? s.proteinG,
        carbs: r.pipelineCarbsG ?? s.carbsG,
        fat: r.pipelineFatG ?? s.fatG,
        calories: r.pipelineCalories ?? s.calories,
      };
    };

    // Difficulty
    if (filterDifficulty) {
      filtered = filtered.filter(r => r.difficulty?.toLowerCase() === filterDifficulty.toLowerCase());
    }
    // Spice level
    if (filterSpice) {
      filtered = filtered.filter(r => {
        const sl = r.spiceLevel || '';
        return sl.toLowerCase() === filterSpice.toLowerCase();
      });
    }
    // Cooking time
    if (filterTime) {
      filtered = filtered.filter(r => {
        const t = r.timeMinutes ?? 0;
        if (filterTime === 'under15') return t > 0 && t <= 15;
        if (filterTime === '15to30') return t > 15 && t <= 30;
        if (filterTime === '30to60') return t > 30 && t <= 60;
        if (filterTime === '60plus') return t > 60;
        return true;
      });
    }
    // Protein range (per serving)
    if (filterProteinRange) {
      filtered = filtered.filter(r => {
        const pg = perServing(r).protein;
        if (pg === 0) return false; // no data = skip
        if (filterProteinRange === 'Under 20g') return pg < 20;
        if (filterProteinRange === '20-29g') return pg >= 20 && pg < 30;
        if (filterProteinRange === '30-39g') return pg >= 30 && pg < 40;
        if (filterProteinRange === '40g+') return pg >= 40;
        return true;
      });
    }
    // Carbs range (per serving)
    if (filterCarbsRange) {
      filtered = filtered.filter(r => {
        const cg = perServing(r).carbs;
        if (filterCarbsRange === 'Under 20g') return cg < 20;
        if (filterCarbsRange === '20-50g') return cg >= 20 && cg <= 50;
        if (filterCarbsRange === '50g+') return cg > 50;
        return true;
      });
    }
    // Fat range (per serving)
    if (filterFatRange) {
      filtered = filtered.filter(r => {
        const fg = perServing(r).fat;
        if (filterFatRange === 'Under 10g') return fg < 10;
        if (filterFatRange === '10-19g') return fg >= 10 && fg < 20;
        if (filterFatRange === '20g+') return fg >= 20;
        return true;
      });
    }
    // Calorie range (per serving)
    if (filterCalorieRange) {
      filtered = filtered.filter(r => {
        const cal = perServing(r).calories;
        if (cal === 0) return false;
        if (filterCalorieRange === 'under300') return cal < 300;
        if (filterCalorieRange === '300to500') return cal >= 300 && cal <= 500;
        if (filterCalorieRange === '500to700') return cal > 500 && cal <= 700;
        if (filterCalorieRange === '700plus') return cal > 700;
        return true;
      });
    }
    // Cuisine (check both cuisine and cuisineType fields)
    if (filterCuisine) {
      filtered = filtered.filter(r => {
        const c = r.cuisineType || r.cuisine || '';
        return c.toLowerCase().includes(filterCuisine.toLowerCase());
      });
    }
    // Cooking method
    if (filterCookingMethod) {
      filtered = filtered.filter(r => {
        const m = r.cookingMethod || '';
        return m.toLowerCase().includes(filterCookingMethod.toLowerCase());
      });
    }
    // Meal prep / storage tags
    if (filterMealPrep.length > 0) {
      filtered = filtered.filter(r => {
        const tags = (r.storageTags || []).map((t: string) => t.toLowerCase());
        return filterMealPrep.every(m => m === "Meal Prep recipes" ? !!r.mealPrep : tags.some(t => t.includes(m.toLowerCase())));
      });
    }

    return filtered;
  }, [recipes, activeFilter, search, ratings, favourites, pantryNames, pantryFilterOn,
    filterDifficulty, filterSpice, filterTime, filterFitnessGoal,
    filterProteinRange, filterCarbsRange, filterFatRange, filterMeatType,
    filterCookingMethod, filterCuisine,
    filterCalorieRange, filterMealPrep]);

  const visibleCardImages = useMemo(() => {
    return listData.slice(0, 8).map((item) => {
      const builtInImage = getRecipeCardImage(item.id);
      const aiDishUri = aiDishImages[item.id];
      const supabaseHeroUri = supabaseHeroImages[item.id];
      const isNativeRecipe = builtInIds.has(item.id) || item.id.startsWith('spicestrong-') || item.id.startsWith('curated-');
      return isNativeRecipe
        ? (supabaseHeroUri ? { uri: supabaseHeroUri } : builtInImage)
        : (aiDishUri ? { uri: aiDishUri } : supabaseHeroUri ? { uri: supabaseHeroUri } : undefined);
    });
  }, [listData, aiDishImages, supabaseHeroImages]);

  useEffect(() => {
    prefetchImageSources(visibleCardImages);
  }, [visibleCardImages]);

  return (
    <View style={styles.screen}>
      <View style={{
        ...StyleSheet.absoluteFillObject,
        backgroundColor: themeColor('rgba(13,11,9,0.76)'),
      }} />
      <View style={styles.container}>
      <View style={styles.screenContent}>
        <HeaderFrame style={[styles.header, styles.headerOrange]}>
          <HeaderFrame style={styles.headerControls}>
            <BackButton accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.8} />
            <View style={[styles.headerHero, stackHeader && styles.headerHeroStacked]}>
              {!isDiscovery && <View style={styles.headerProteinIconWrap}>
                <LinearGradient
                  colors={themeColor(['rgba(255,255,255,0.35)', 'rgba(255,255,255,0.12)'])}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.headerProteinIconShine}
                />
                <View style={styles.headerProteinIcon}>
                  {proteinId && PROTEIN_HEADER_IMAGES[proteinId] ? (
                    <Image source={PROTEIN_HEADER_IMAGES[proteinId]} style={styles.headerProteinImage} />
                  ) : (
                    <Text style={styles.headerEmoji}>{proteinEmoji}</Text>
                  )}
                </View>
              </View>}
              <Text style={[styles.headerProteinName, isDiscovery && { fontFamily: Typography.fontFamily, fontSize: 26 }]} numberOfLines={fontScale > 1.25 ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.65}>{isDiscovery ? 'Discover Recipes' : proteinName}</Text>
            </View>
            <View style={styles.headerHome}><HomeButton /></View>
          </HeaderFrame>
          <Text style={styles.headerSubtitle}>{isDiscovery ? 'Recipes for your preferences' : 'High-protein recipes'}</Text>
        </HeaderFrame>

        {isDiscovery && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginBottom: 10 }}>
          <TextInput accessibilityLabel="Search all recipes" value={search} onChangeText={setSearch} placeholder="Search recipes…" placeholderTextColor={themeColor('#999999')} returnKeyType="search" autoCorrect={false}
            style={{ fontFamily: Typography.fontFamily, flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: themeColor('#333333'), backgroundColor: themeColor('#1A1A1A'), color: themeColor('#FFFFFF'), fontSize: 15 }} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Filter recipes" onPress={() => openFilters('quick')} style={[styles.filterIconBtn, { width: 48, height: 48 }]}>
            <Ionicons name="options-outline" size={24} color={themeColor('#FFFFFF')} />
          </TouchableOpacity>
        </View>}

        <View style={styles.tabsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.tabsContent, { paddingHorizontal: 16 }]}
          >
            {/* Existing protein-specific filters */}
            {!isDiscovery && <>
            <TouchableOpacity
              style={[styles.filterIconBtn, activeFilterCount > 0 && styles.filterIconBtnActive]}
              onPress={() => router.push({
                pathname: '/screens/RecipeFilterScreen',
                params: {
                  proteinId,
                  proteinName,
                  proteinEmoji,
                  fitnessGoal: filterFitnessGoal || '',
                  proteinRange: filterProteinRange || '',
                  carbsRange: filterCarbsRange || '',
                  fatRange: filterFatRange || '',
                  spiceLevel: filterSpice || '',
                  cookingTime: filterTime || '',
                  difficulty: filterDifficulty || '',
                  meatType: filterMeatType || '',
                  cookingMethod: filterCookingMethod || '',
                  cuisine: filterCuisine || '',
                  calorieRange: filterCalorieRange || '',
                  mealPrep: JSON.stringify(filterMealPrep),
                },
              })}
              activeOpacity={0.85}
            >
              <View style={styles.filterSliderIcon}>
                <View style={styles.filterSliderRow}>
                  <View style={styles.filterSliderBar} />
                  <View style={[styles.filterSliderDot, { left: '65%' }]} />
                </View>
                <View style={styles.filterSliderRow}>
                  <View style={styles.filterSliderBar} />
                  <View style={[styles.filterSliderDot, { left: '30%' }]} />
                </View>
                <View style={styles.filterSliderRow}>
                  <View style={styles.filterSliderBar} />
                  <View style={[styles.filterSliderDot, { left: '55%' }]} />
                </View>
              </View>
              {activeFilterCount > 0 && (
                <View style={styles.filterBadge}>
                  <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
                </View>
              )}
            </TouchableOpacity>
            </>}
            {(isDiscovery ? DISCOVERY_TABS : FILTER_TABS).map((tab) => (
              <TouchableOpacity
                key={tab.key}
                accessibilityRole="button"
                accessibilityState={{ selected: activeFilter === tab.key }}
                accessibilityLabel={tab.label === "Meal Prep" ? "Meal Prep recipes" : tab.label}
                style={[styles.tabPill, activeFilter === tab.key && styles.tabPillActive]}
                onPress={() => setActiveFilter(tab.key)}
                activeOpacity={0.85}
              >
                <Text style={[styles.tabPillText, activeFilter === tab.key && styles.tabPillTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {isDiscovery && (activeFilterCount > 0 || ['lunch', 'dinner', 'snack', 'dessert'].includes(activeFilter)) && <Text style={{ fontFamily: Typography.fontFamily, color: themeColor('#999999'), fontSize: Typography.caption, marginHorizontal: 20, marginBottom: 8 }}>
          {[activeFilterCount > 0 ? `${activeFilterCount} filters applied` : '',
            ['lunch', 'dinner'].includes(activeFilter) ? 'Lunch and dinner share a collection.' : ['snack', 'dessert'].includes(activeFilter) ? 'Snacks and desserts share a collection.' : '',
          ].filter(Boolean).join(' · ')}
        </Text>}

        {/* Pantry filter checkbox */}
        {pantryNames.length > 0 && (
          <View style={styles.pantryCoachWrap}>
            <TouchableOpacity
              style={[styles.pantryCheckRow, { backgroundColor: theme === 'performance' ? (pantryFilterOn ? '#E2EDFF' : '#F0F5FD') : (pantryFilterOn ? '#F4DED6' : '#FBF0EB'), borderColor: pantryFilterOn ? calendarAccent : theme === 'performance' ? '#D3E0F2' : '#E7C8BC' }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: pantryFilterOn }}
              accessibilityLabel="Cook with my pantry only"
              onPress={() => setPantryFilterOn(!pantryFilterOn)}
              activeOpacity={0.75}
            >
              {/* Vegetable emoji background */}
              <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.pantryBgText, { opacity: 0.08 }]}>🥬🥕🍅🥦🌽🫑🧅🥑</Text>
              <View style={[styles.pantryCheckContent, { backgroundColor: 'transparent' }]}>
                <View style={[styles.pantryCheckBox, { borderColor: theme === 'performance' ? '#1664D9' : '#8F3A1F', backgroundColor: pantryFilterOn ? (theme === 'performance' ? '#1664D9' : '#8F3A1F') : 'transparent' }]}>
                  {pantryFilterOn && <Text style={[styles.pantryCheckMark, { color: '#FFFFFF' }]}>✓</Text>}
                </View>
                <View style={styles.pantryCheckTextBlock}>
                  <Text style={[styles.pantryCheckLabel, { color: theme === 'performance' ? '#172334' : '#8F3A1F' }]}>
                    Cook with my pantry only
                  </Text>
                  <Text style={[styles.pantryItemCount, { color: theme === 'performance' ? '#536174' : '#775347' }]}>{pantryNames.length} items in your pantry</Text>
                </View>
              </View>
            </TouchableOpacity>
          </View>
        )}

        {/* Filter modal removed — now using full-screen RecipeFilterScreen */}


      <FlatList
        data={listData}
        onViewableItemsChanged={onViewableItemsChanged}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        ListEmptyComponent={
          loadFailed ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>Couldn’t load recipes</Text>
              <Pressable accessibilityRole="button" onPress={() => setLoadAttempt(value => value + 1)} style={{ padding: 12 }}>
                <Text style={styles.emptySub}>Try again</Text>
              </Pressable>
            </View>
          ) : !hasLoaded ? (
            <View style={styles.skeletonWrap}>
              {[1, 2, 3].map((i) => (
                <View key={i} style={styles.skeletonCard}>
                  <View style={styles.skeletonImage} />
                  <View style={styles.skeletonLines}>
                    <View style={[styles.skeletonLine, { width: '70%' }]} />
                    <View style={[styles.skeletonLine, { width: '50%' }]} />
                    <View style={[styles.skeletonLine, { width: '40%' }]} />
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyEmoji}>🍽️</Text>
              <Text style={styles.emptyTitle}>{recipes.length ? 'No matching recipes' : 'No recipes yet'}</Text>
              <Text style={styles.emptySub}>{recipes.length ? 'Try another search, meal category, or filter.' : 'Add your own recipe or create one with Spice Builder.'}</Text>
            </View>
          )
        }
        renderItem={({ item }) => renderRecipeCard(item)}
      />
      </View>
      </View>
      {/* Community Reviews Modal */}
      <CommunityReviewsModal
        visible={reviewModalVisible}
        onClose={() => setReviewModalVisible(false)}
        recipeName={reviewModalRecipeName}
        ratings={communityRatings[reviewModalRecipeId] ?? {
          averageRating: 0,
          totalCount: 0,
          distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
          reviews: [],
        }}
      />
      {(mpAdding || !!addedMessage) && <View pointerEvents="none" style={{ position: 'absolute', bottom: 40, alignSelf: 'center', borderRadius: 6, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#203529' }}>
        <Text accessibilityLiveRegion="polite" style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' }}>{mpAdding ? 'Adding to Cal Tracker…' : addedMessage}</Text>
      </View>}
      {/* Meal Plan Modal */}
      <Modal visible={mealPlanOpen} transparent animationType="fade" onRequestClose={closeMealPlan} statusBarTranslucent>
        <Pressable style={styles.mpBackdrop} onPress={closeMealPlan}>
          <View style={styles.mpSheet}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close recipe calendar" onPress={event => { event.stopPropagation(); closeMealPlan(); }}
              style={{ position: 'absolute', top: 12, right: 12, zIndex: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: theme === 'performance' ? '#EEF2F7' : '#352C25', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={24} color={theme === 'performance' ? '#172334' : '#F8F1E8'} />
            </TouchableOpacity>
            <ScrollView style={{ maxHeight: Dimensions.get('window').height * 0.85 }} keyboardShouldPersistTaps="handled">
            <Pressable onPress={() => {}} pointerEvents={mpAdding ? 'none' : 'auto'}>
              <View style={styles.mpHandle} />
              <Text style={[styles.mpTitle, { paddingHorizontal: 36 }]}>
                {mealPlanRecipe ? `Add "${mealPlanRecipe.name.replace(/^High-Protein\s+/i, '')}"` : 'Add to Meal Plan'}
              </Text>

              {/* Month navigator */}
              <View style={styles.mpMonthRow}>
                <TouchableOpacity
                  onPress={() => setMpCalMonth(({ year, month }) => month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 })}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Text style={styles.mpNavArrow}>‹</Text>
                </TouchableOpacity>
                <Text style={styles.mpMonthLabel}>
                  {MP_MONTH_NAMES[mpCalMonth.month - 1]} {mpCalMonth.year}
                </Text>
                <TouchableOpacity
                  onPress={() => setMpCalMonth(({ year, month }) => month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 })}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Text style={styles.mpNavArrow}>›</Text>
                </TouchableOpacity>
              </View>

              {/* Day headers */}
              <View style={styles.mpDayHeaders}>
                {['Su','Mo','Tu','We','Th','Fr','Sa'].map((d) => (
                  <Text key={d} style={styles.mpDayHeader}>{d}</Text>
                ))}
              </View>

              {/* Calendar grid */}
              <View style={styles.mpGrid}>
                {Array.from({ length: mpCalendarDays.length / 7 }, (_, week) => (
                  <View key={week} style={{ flexDirection: 'row', alignSelf: 'stretch' }}>
                  {mpCalendarDays.slice(week * 7, week * 7 + 7).map((date, idx) => {
                  if (!date) return <View key={`empty-${idx}`} style={styles.mpDayCell} />;
                  const isToday = date === mpToday;
                  const isSelected = date === mpSelectedDate;
                  const isPast = date < mpToday;
                  return (
                    <TouchableOpacity
                      key={date}
                      style={[
                        styles.mpDayCell,
                        isToday && { borderWidth: 1.5, borderRadius: 6, borderColor: calendarAccent },
                        isSelected && { borderRadius: 6, backgroundColor: calendarAccent },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={date}
                      accessibilityState={{ selected: isSelected, disabled: isPast }}
                      disabled={isPast}
                      onPress={() => !isPast && setMpSelectedDate(date)}
                      activeOpacity={isPast ? 1 : 0.7}
                    >
                      <Text style={[
                        styles.mpDayNum,
                        { color: isSelected ? '#FFFFFF' : theme === 'performance' ? (isPast ? '#697586' : '#172334') : (isPast ? '#B9AA9B' : '#F8F1E8') },
                        isSelected && { fontFamily: Typography.fontFamily, fontWeight: '700' },
                      ]}>
                        {parseInt(date.split('-')[2], 10)}
                      </Text>
                    </TouchableOpacity>
                  );
                  })}
                  </View>
                ))}
              </View>

              <ServingSelector value={mpServings} onChange={setMpServings} label="Servings eaten" disabled={mpAdding} />
              {/* Slot selector */}
              <Text style={styles.mpSlotLabel}>MEAL SLOT</Text>
              {TRACKER_SLOT_ORDER.map((slot) => {
                const selected = mpSelectedSlot === slot;
                const isRecommended = mealPlanRecipe?.mealType === slot
                  || (mealPlanRecipe?.mealType === 'lunch_dinner' && (slot === 'lunch' || slot === 'dinner'))
                  || (mealPlanRecipe?.mealType === 'snack_dessert' && slot === 'others');
                const notRecommended = !!mealPlanRecipe?.mealType && !isRecommended;
                return (
                  <TouchableOpacity
                    key={slot}
                    style={[
                      styles.mpSlot,
                      selected && styles.mpSlotSelected,
                      notRecommended && styles.mpSlotDimmed,
                    ]}
                    onPress={() => setMpSelectedSlot(slot)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.mpSlotLeft}>
                      <Text style={[styles.mpSlotText, selected && styles.mpSlotTextSelected]}>
                        {SLOT_LABELS[slot]}
                      </Text>
                      {isRecommended && (
                        <View style={styles.mpSlotBadge}>
                          <Text style={styles.mpSlotBadgeText}>Recommended</Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}

              {/* Confirm */}
              {!!mpSaveError && <Text accessibilityRole="alert" style={{ color: theme === 'performance' ? '#A51D24' : '#FF9D9D', marginVertical: 8 }}>{mpSaveError}</Text>}
              <TouchableOpacity
                style={[styles.mpConfirmBtn, (!mpSelectedSlot || mpAdding) && styles.mpConfirmBtnDisabled]}
                onPress={handleAddToMealPlan}
                disabled={!mpSelectedSlot || mpAdding}
                activeOpacity={0.8}
              >
                <Text style={styles.mpConfirmText}>{mpAdding ? 'Adding…' : 'Add to Meal Plan'}</Text>
              </TouchableOpacity>
            </Pressable>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0D0B09' },
  container: { flex: 1 },
  screenContent: { flex: 1 },
  headerOrange: {
    backgroundColor: 'transparent',
  },
  header: {
    backgroundColor: 'transparent',
    paddingTop: 60,
    paddingHorizontal: 24,
    paddingBottom: 12,
    zIndex: 1,
  },
  headerControls: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  headerHome: { width: 46, flexShrink: 0 },
  backBtn: {
    zIndex: 2,
    width: 46,
    height: 46,
    flexShrink: 0,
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
    lineHeight: 30,
    fontWeight: '700',
    ...Platform.select({ ios: { textShadowColor: 'rgba(0,0,0,0.2)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 } }),
  },
  headerTitle: { fontFamily: Typography.fontFamily,
    color: CREAM_LABEL,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: 0.8,
    fontWeight: '600',
  },
  headerHero: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  headerHeroStacked: { flexDirection: 'column', gap: 6 },
  headerProteinIconWrap: {
    width: 68,
    height: 68,
    flexShrink: 0,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Premium.color.lineStrong,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOpacity: 0.24,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
      },
      android: { elevation: 4 },
    }),
  },
  headerProteinIconShine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  headerProteinIcon: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderWidth: 1,
    borderColor: Premium.color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerProteinImage: {
    width: 72,
    height: 72,
    borderRadius: 6,
  },
  headerEmoji: { fontSize: 40 },
  headerProteinName: {
    flexShrink: 1,
    minWidth: 0,
    textAlign: 'center',
    fontSize: 34,
    color: CARD_WHITE,
    fontWeight: '700',
    letterSpacing: 0,
    fontFamily: Typography.fontFamily,
    ...Platform.select({ ios: { textShadowColor: 'rgba(0,0,0,0.15)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 4 } }),
  },
  headerSubtitle: { fontFamily: Typography.fontFamily,
    fontSize: Typography.label,
    color: CREAM_LABEL,
    textAlign: 'center',
    marginBottom: 4,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    fontWeight: '500',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  statCol: { alignItems: 'center', minWidth: 80 },
  statNumber: { fontFamily: Typography.fontFamily,
    color: CARD_WHITE,
    fontSize: 19,
    fontWeight: '700',
    ...Platform.select({ ios: { textShadowColor: 'rgba(0,0,0,0.12)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 } }),
  },
  statLabel: { fontFamily: Typography.fontFamily, color: CREAM_LABEL, fontSize: 10, marginTop: 3, letterSpacing: 1, fontWeight: '600' },

  tabsWrap: { backgroundColor: 'transparent', paddingVertical: 12 },
  tabsContent: { flexDirection: 'row', gap: 10 },
  // SpiceBuilder hero card
  spiceBuilderCard: {
    marginHorizontal: 16,
    marginBottom: 10,
    marginTop: 4,
    borderRadius: Premium.radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Premium.color.lineStrong,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
      android: { elevation: 4 },
    }),
  },
  spiceBuilderGradient: {
    borderRadius: 6,
  },
  spiceBuilderContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 18,
    gap: 14,
  },
  spiceBuilderEmoji: { fontSize: 28 },
  spiceBuilderText: { flex: 1 },
  spiceBuilderTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', color: '#FFFFFF' },
  spiceBuilderSub: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.65)', marginTop: 2 },
  spiceBuilderArrow: { fontFamily: Typography.fontFamily, fontSize: Typography.pageTitle, fontWeight: '700', color: 'rgba(255,255,255,0.60)' },

  actionBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    marginTop: 2,
  },
  actionCard: {
    flex: 1,
    backgroundColor: 'rgba(248,241,232,0.08)',
    borderRadius: Premium.radius.lg,
    height: 70,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Premium.color.line,
  },
  actionCardEmoji: { fontSize: 28, marginBottom: 4 },
  actionCardIcon: { width: 36, height: 36, borderRadius: 18, marginBottom: 4 },
  actionCardTitle: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontWeight: '700', fontSize: 15, textAlign: 'center' },
  actionCardSub: { fontFamily: Typography.fontFamily, color: Premium.color.muted, fontWeight: '600', fontSize: Typography.caption, textAlign: 'center', marginTop: 2 },
  tabPill: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: Premium.radius.md,
    backgroundColor: TAB_INACTIVE,
    borderWidth: 1,
    borderColor: Premium.color.line,
  },
  tabPillActive: {
    backgroundColor: TAB_ACTIVE_BG,
    borderColor: Premium.color.cream,
  },
  tabPillText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: Premium.color.creamMuted, fontWeight: '600' },
  tabPillTextActive: { fontFamily: Typography.fontFamily, color: Premium.color.ink, fontWeight: '700' },
  pantryCheckRow: {
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 6,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: 'rgba(34,180,70,0.35)',
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: 'rgba(34,110,50,0.55)',
  },
  pantryCheckRowOn: {
    backgroundColor: 'rgba(34,140,60,0.70)',
    borderColor: 'rgba(80,220,100,0.70)',
  },
  pantryBgText: { fontFamily: Typography.fontFamily,
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    fontSize: 38,
    letterSpacing: 6,
    lineHeight: 50,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    paddingTop: 4,
    opacity: 0.25,
  },
  pantryCheckContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    zIndex: 1,
    backgroundColor: 'rgba(10,40,20,0.45)',
  },
  pantryCheckTextBlock: { flex: 1 },
  pantryCheckBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.60)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pantryCheckBoxOn: {
    backgroundColor: '#4ADE80',
    borderColor: '#4ADE80',
  },
  pantryCheckMark: { fontFamily: Typography.fontFamily, color: '#0A2814', fontSize: Typography.label, fontWeight: '700' },
  pantryCheckLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '600', color: '#FFFFFF' },
  pantryCheckLabelOn: { color: '#FFFFFF' },
  pantryItemCount: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600', color: 'rgba(255,255,255,0.70)', marginTop: 2 },
  pantryCoachWrap: { marginBottom: 4 },
  // Advanced filter icon button
  filterIconBtn: {
    width: 42,
    height: 42,
    borderRadius: Premium.radius.md,
    backgroundColor: TAB_INACTIVE,
    borderWidth: 1,
    borderColor: Premium.color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterIconBtnActive: {
    backgroundColor: 'rgba(248,241,232,0.14)',
    borderColor: Premium.color.lineStrong,
  },
  filterSliderIcon: {
    width: 20,
    height: 16,
    justifyContent: 'space-between',
  },
  filterSliderRow: {
    height: 2,
    width: '100%',
    position: 'relative',
    justifyContent: 'center',
  },
  filterSliderBar: {
    height: 2,
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.8)',
    borderRadius: 1,
  },
  filterSliderDot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    top: -2,
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#8F3A1F',
    borderRadius: 10,
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadgeText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },

  // Filter modal
  /* Old filter modal styles removed — using full-screen RecipeFilterScreen */

  list: { paddingHorizontal: 0, paddingVertical: 10, paddingBottom: 88 },
  actionRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(143,58,31,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.5)',
  },
  editBtnText: { fontFamily: Typography.fontFamily, fontSize: Typography.label },
  deleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: { fontFamily: Typography.fontFamily, fontSize: Typography.body },
  publishBtn: {
    height: 32,
    borderRadius: 6,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(143,58,31,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.5)',
  },
  publishBtnLive: {
    backgroundColor: 'rgba(34,197,94,0.15)',
    borderColor: 'rgba(34,197,94,0.4)',
  },
  publishBtnPending: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.15)',
  },
  publishBtnRejected: {
    backgroundColor: 'rgba(143,58,31,0.2)',
    borderColor: 'rgba(143,58,31,0.5)',
  },
  publishBtnText: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  publishBtnTextLive: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    fontWeight: '600',
    color: '#22C55E',
  },
  publishBtnTextPending: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.5)',
  },
  publishBtnTextRejected: {
    color: '#8F3A1F',
  },

  // Meal plan modal
  mpBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  mpSheet: {
    backgroundColor: '#1A1A1A',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
  },
  mpHandle: {
    width: 40,
    height: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  mpTitle: { fontFamily: Typography.fontFamily,
    fontSize: Typography.body,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 16,
  },
  mpMonthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 8,
  },
  mpNavArrow: { fontSize: 28, color: '#8F3A1F', fontWeight: '700', lineHeight: 32 },
  mpMonthLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '600', color: '#FFFFFF' },
  mpDayHeaders: { flexDirection: 'row', marginBottom: 4 },
  mpDayHeader: { fontFamily: Typography.fontFamily,
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.40)',
    textTransform: 'uppercase',
  },
  mpGrid: { marginBottom: 0, alignSelf: 'stretch', flexShrink: 0 },
  mpDayCell: {
    flex: 1,
    height: 44,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mpDayCellToday: { borderRadius: 6, borderWidth: 1.5, borderColor: '#8F3A1F' },
  mpDayCellSelected: { borderRadius: 6, backgroundColor: '#8F3A1F' },
  mpDayCellPast: { opacity: 0.30 },
  mpDayNum: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '600', color: '#FFFFFF' },
  mpDayNumSelected: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' },
  mpDayNumPast: { color: 'rgba(255,255,255,0.4)' },
  mpSlotLabel: { fontFamily: Typography.fontFamily,
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.40)',
    letterSpacing: 1.5,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  mpSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#252525',
    borderRadius: 6,
    paddingVertical: 13,
    paddingHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  mpSlotSelected: { borderColor: '#8F3A1F', backgroundColor: 'rgba(143,58,31,0.15)' },
  mpSlotFull: { opacity: 0.40 },
  mpSlotDimmed: { opacity: 0.45 },
  mpSlotLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  mpSlotText: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  mpSlotTextSelected: { color: '#8F3A1F' },
  mpSlotTextFull: { color: 'rgba(255,255,255,0.5)' },
  mpSlotCount: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.45)', fontWeight: '600' },
  mpSlotBadge: {
    backgroundColor: 'rgba(143,58,31,0.20)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.40)',
  },
  mpSlotBadgeText: { fontFamily: Typography.fontFamily, fontSize: 10, fontWeight: '700', color: '#8F3A1F', letterSpacing: 0.3 },
  mpConfirmBtn: {
    backgroundColor: '#8F3A1F',
    borderRadius: 6,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  mpConfirmBtnDisabled: { opacity: 0.45 },
  mpConfirmText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700' },

  // Loading skeleton
  skeletonWrap: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 16,
  },
  skeletonCard: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 6,
    padding: 14,
    gap: 14,
  },
  skeletonImage: {
    width: 80,
    height: 80,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  skeletonLines: {
    flex: 1,
    justifyContent: 'center',
    gap: 10,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },

  // Empty state
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 32,
  },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontFamily: Typography.fontFamily, color: '#fff', fontSize: Typography.sectionTitle, fontWeight: '700', marginBottom: 8 },
  emptySub: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.7)', fontSize: Typography.label, textAlign: 'center', lineHeight: 20 },
});

// Share the original palette with themed component styles.
const baseStyles = styles;


