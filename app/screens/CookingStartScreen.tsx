import { Typography } from '@/src/theme/typography';
import { Alert } from 'react-native';
import { accountPreferences } from '@/services/accountData';
import { BrandName } from '@/components/BrandName';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { SavedRecipe } from '../../src/store/recipes';
import { useRecipeLoad } from '@/hooks/useRecipeLoad';
import { openAmazonFresh } from '../../src/utils/shoppingListHelper';

const ORANGE = '#8F3A1F';

function getCookTimeMin(recipe: SavedRecipe): number {
  const total = recipe.steps.reduce((acc, s) => acc + (s.timerMinutes ?? 0), 0);
  return total > 0 ? total : recipe.steps.length * 8;
}

export default function CookingStartScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ recipeId: string; quantityTier?: string; servings?: string }>();
  const recipeId = typeof params.recipeId === 'string' ? params.recipeId : Array.isArray(params.recipeId) ? params.recipeId[0] : undefined;
  const quantityTier = typeof params.quantityTier === 'string' ? params.quantityTier : Array.isArray(params.quantityTier) ? params.quantityTier?.[0] : undefined;

  const GLOBAL_CART_KEY = 'globalShoppingList';
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const { recipe, loading, error, retry, prepareForNavigation } = useRecipeLoad(recipeId);
  const [cartItems, setCartItems] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    setCartItems({});
    if (!recipeId) return;
    // Cart loading is independent from the recipe and must not block cooking.
    void accountPreferences.getItem(GLOBAL_CART_KEY).then((stored) => {
      if (!active || !stored) return;
      const parsed = JSON.parse(stored);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) setCartItems(parsed);
    }).catch(() => {});
    return () => { active = false; };
  }, [recipeId]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const r = recipe;
  if (!r) {
    return (
      <View style={styles.bg}>
        <View style={styles.center}>
          <Text accessibilityLiveRegion="polite" style={styles.loadingText}>{loading ? 'Loading recipe…' : error ? 'Could not load recipe' : 'Recipe not found'}</Text>
          {error && <Text style={styles.loadingDetail}>{error}</Text>}
          <View style={styles.loadingActions}>
            {!loading && <TouchableOpacity accessibilityRole="button" style={styles.retryBtn} onPress={retry}><Text style={styles.retryText}>Retry</Text></TouchableOpacity>}
            <TouchableOpacity accessibilityRole="button" style={styles.retryBtn} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/screens/HomeHubScreen'); }}><Text style={styles.retryText}>Go Back</Text></TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  const cookTime = getCookTimeMin(r);
  const difficulty = 'Medium';
  const cartKeys = Object.keys(cartItems);
  const hasCart = cartKeys.length > 0;

  const handleStart = () => {
    prepareForNavigation();
    const query: Record<string, string> = { recipeId: r.id };
    if (quantityTier) query.quantityTier = quantityTier;
    if (recipe?.mealPrep) query.servings = "5";
    else if (params.servings) query.servings = String(params.servings);
    router.replace({ pathname: '/screens/IngredientChecklistScreen', params: query });
  };

  const handleShareCart = async () => {
    // Group by recipe for sharing
    const grouped: Record<string, string[]> = {};
    Object.entries(cartItems).forEach(([key, recipeName]) => {
      if (!grouped[recipeName]) grouped[recipeName] = [];
      const [name, qty] = key.split('|||');
      grouped[recipeName].push(`  • ${qty} ${name}`);
    });
    const sections = Object.entries(grouped).map(([recipeName, items]) =>
      `📌 ${recipeName}\n${items.join('\n')}`
    ).join('\n\n');
    const message = `🛒 Shopping List\n\n${sections}\n\nCooked with SpiceStrong 💪`;
    try {
      await Share.share({ message });
    } catch (_) {}
  };

  const handleClearCart = () => {
    setCartItems({});
    void accountPreferences.removeItem(GLOBAL_CART_KEY).catch(() => Alert.alert('Could not clear the shopping list', 'Check your connection and try again.'));
  };

  return (
    <View style={styles.bg}>
      <View style={styles.overlay} />
      <View style={styles.container}>
        <Animated.Text style={[styles.emoji, { transform: [{ scale: pulseAnim }] }]}>👨‍🍳</Animated.Text>
        <Text style={styles.title}>Great Choice!</Text>
        <Text style={styles.subtitle}>Let's Cook Together</Text>

        <View style={styles.card}>
          <Text style={styles.recipeName}>{r.name}</Text>
          <View style={styles.pillsRow}>
            <View style={styles.pill}><Text style={styles.pillText}>🍗 {r.proteinName}</Text></View>
            <View style={styles.pill}><Text style={styles.pillText}>⏱ {cookTime} min</Text></View>
            <View style={styles.pill}><Text style={styles.pillText}>🔥 {difficulty}</Text></View>
          </View>
        </View>

        <Text style={styles.motivating}>
          Follow each step carefully and take your time — <BrandName /> will guide you through every step.
        </Text>

        <View style={styles.tipBox}>
          <Text style={styles.tipLabel}>💡 Chef Tip</Text>
          <Text style={styles.tipText}>
            Read each step once before starting the timer — it makes cooking much smoother.
          </Text>
        </View>

        {hasCart && (
          <View>
            <View style={styles.cartActionsRow}>
              <TouchableOpacity style={styles.shareCartBtn} onPress={handleShareCart} activeOpacity={0.8}>
                <Ionicons name="cart" size={20} color={themeColor("#4CAF50")} />
                <Text style={styles.shareCartText}>Share List</Text>
                <View style={styles.shareCartBadge}>
                  <Text style={styles.shareCartBadgeText}>{cartKeys.length}</Text>
                </View>
                <Ionicons name="share-outline" size={18} color={themeColor("rgba(255,255,255,0.6)")} style={{ marginLeft: 4 }} />
              </TouchableOpacity>

              <TouchableOpacity style={styles.clearCartBtn} onPress={handleClearCart} activeOpacity={0.8}>
                <Ionicons name="trash-outline" size={18} color={themeColor("#FF6B6B")} />
                <Text style={styles.clearCartText}>Clear</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.amazonFreshBtn}
              onPress={() => openAmazonFresh(cartItems, false)}
              activeOpacity={0.8}
            >
              <Text style={styles.amazonFreshBtnText}>🛒 Shop on Amazon Fresh</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity style={styles.btnWrap} onPress={handleStart} activeOpacity={0.85}>
          <LinearGradient colors={themeColor(['#A94724', '#742B17'])} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.btn}>
            <Text style={styles.btnText}>Let's Start Cooking! 🚀</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: '#0D0B09' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.7)' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 14 },
  loadingText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body },
  loadingDetail: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.75)', fontSize: Typography.label, lineHeight: 21, textAlign: 'center' },
  loadingActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  retryBtn: { minHeight: 44, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
  retryText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  container: { flex: 1, paddingTop: 56, paddingHorizontal: 24, alignItems: 'center' },
  emoji: { fontSize: 80, marginBottom: 16 },
  title: {
    fontSize: Typography.pageTitle,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Typography.fontFamily,
    textAlign: 'center',
  },
  subtitle: { fontFamily: Typography.fontFamily, fontSize: Typography.body, color: 'rgba(255,255,255,0.85)', marginBottom: 32 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 20,
    padding: 20,
    marginHorizontal: 24,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  recipeName: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: '#FFFFFF', marginBottom: 16 },
  pillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    backgroundColor: 'rgba(143,58,31,0.3)',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  pillText: { fontFamily: Typography.fontFamily, color: ORANGE, fontWeight: '700', fontSize: 13 },
  motivating: { fontFamily: Typography.fontFamily,
    fontSize: 15,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
    marginHorizontal: 24,
    marginTop: 20,
  },
  tipBox: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 24,
    marginTop: 16,
    borderLeftWidth: 4,
    borderLeftColor: ORANGE,
    alignSelf: 'stretch',
  },
  tipLabel: { fontFamily: Typography.fontFamily, color: ORANGE, fontWeight: '600', fontSize: 13, marginBottom: 6 },
  tipText: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.8)', fontSize: Typography.label },
  cartActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 24,
    marginTop: 20,
    gap: 10,
  },
  shareCartBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(76, 175, 80, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(76, 175, 80, 0.4)',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 8,
  },
  clearCartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 107, 107, 0.3)',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 6,
  },
  clearCartText: { fontFamily: Typography.fontFamily,
    color: '#FF6B6B',
    fontSize: Typography.label,
    fontWeight: '700',
  },
  amazonFreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,153,0,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,153,0,0.4)',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  amazonFreshBtnText: { fontFamily: Typography.fontFamily,
    color: '#FF9900',
    fontSize: 15,
    fontWeight: '600',
  },
  shareCartText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  shareCartBadge: {
    backgroundColor: '#4CAF50',
    borderRadius: 10,
    minWidth: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  shareCartBadgeText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: Typography.caption,
    fontWeight: '700',
  },
  btnWrap: {
    marginHorizontal: 24,
    marginBottom: 40,
    marginTop: 'auto',
    width: '100%',
    maxWidth: 400,
    shadowColor: ORANGE,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 8,
  },
  btn: {
    backgroundColor: ORANGE,
    borderRadius: 16,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '600', color: '#FFFFFF' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
