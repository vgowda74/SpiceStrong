import { Typography } from '@/src/theme/typography';
import { maybeShowRatingPrompt } from '../../services/appRatingPromptService';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import { cardDepth } from '@/src/theme/cardDepth';
import { CardButton } from '@/components/CardButton';
import { useRouter, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { Image } from 'expo-image';
import { PROTEINS } from '../../src/theme';
import { filterProteinsForPreference, getDietPreference, type DietPreference } from '../../src/utils/dietPreference';
import { MainBrandHeader } from '@/components/MainBrandHeader';
import { Premium } from '../../src/theme/premium';
import { trackEvent } from '../../services/analyticsService';
import { logScreenView } from '../../services/firebaseAnalytics';
import { FeatureTile } from '@/components/FeatureTile';
import { useAuth } from '@/src/auth/AuthProvider';
import { preloadProteinRecipes } from '@/src/store/recipes';
import { getRecipeNavigationGeneration } from '@/services/recipeNavigationCache';
import { getRecipeBrowseBlocklist } from '@/services/recipeService';
import { getDietaryRestrictions } from '@/services/dietaryService';
import { getDietaryFeatureImage } from '@/src/data/dietaryArtwork';
import { useDietaryArtwork } from '@/hooks/useDietaryArtwork';

/** Custom images for proteins (replaces emoji). */
const PROTEIN_IMAGES: Record<string, ImageSourcePropType> = {
  chicken: require('../../assets/images/Protein/Chicken.jpg'),
  beef: require('../../assets/images/Protein/Beef.jpg'),
  lamb: require('../../assets/images/Protein/Lamb.jpg'),
  goat: require('../../assets/images/Protein/goat.jpg'),
  pork: require('../../assets/images/Protein/Pork.jpg'),
  fish: require('../../assets/images/Protein/Fish.jpg'),
  prawns: require('../../assets/images/Protein/Prawn.jpg'),
  eggs: require('../../assets/images/Protein/Egg.jpg'),
  paneer: require('../../assets/images/Protein/paneer_small.png'),
  tofu: require('../../assets/images/Protein/Tofu.jpg'),
  soy: require('../../assets/images/Protein/Soy.jpg'),
  beans: require('../../assets/images/Protein/Beans.jpg'),
  milk: require('../../assets/images/Protein/Dairy.jpg'),
  whey: require('../../assets/images/Protein/ProteinPowder.jpg'),
};

const screenWidth = Dimensions.get('window').width;
const CARD_WIDTH = (screenWidth - 72) / 2;
const CARD_HEIGHT = 120;

const FILTERS = ['All', 'Non-Veg', 'Vegetarian'] as const;
type Filter = (typeof FILTERS)[number];

/** Enabled proteins — set to empty array to enable all. */
const ENABLED_PROTEINS: string[] = [];

const HEADER_BG = '#2A1005';
const BODY_BG = '#FAF7F2';
const ORANGE = Premium.color.spice;


function filterMatches(filter: Filter, category: 'NON-VEG' | 'VEG'): boolean {
  if (filter === 'All') return true;
  if (filter === 'Non-Veg') return category === 'NON-VEG';
  if (filter === 'Vegetarian') return category === 'VEG';
  return true;
}

type ProteinItem = (typeof PROTEINS)[0];

function ProteinCard({
  item,
  onPress,
  disabled,
}: {
  item: ProteinItem;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles, ["proteinNameOverlay","scanFridgeTitle","scanFridgeSub"]);
  const { theme } = useAppTheme();
  const hasImage = !!PROTEIN_IMAGES[item.id];

  return (
    <CardButton
      accessibilityRole="button" accessibilityLabel={item.name} disabled={disabled}
      style={[styles.card, cardDepth(theme, selectedCardStyle), disabled && styles.cardDisabled]}
      onPress={disabled ? undefined : onPress}
      activeOpacity={disabled ? 1 : 0.8}
    >
      <View style={{ flex: 1, width: '100%', overflow: 'hidden', borderRadius: selectedCardStyle === 'rounded' ? 21 : 5, alignItems: 'center', justifyContent: 'center' }}>
      {hasImage ? (
        <>
          <Image source={PROTEIN_IMAGES[item.id]} style={styles.cardFullImage} contentFit="cover" transition={200} />
          <LinearGradient
            colors={themeColor(['transparent', 'rgba(0,0,0,0.7)'])}
            style={styles.cardGradient}
            pointerEvents="none"
          />
          <Text style={[styles.proteinNameOverlay, disabled && styles.proteinNameDisabled]} numberOfLines={1}>
            {item.name}
          </Text>
        </>
      ) : (
        <>
          <View style={[styles.emojiCircle, disabled && styles.emojiCircleDisabled]}>
            <Text style={styles.emojiText}>{item.emoji}</Text>
          </View>
          <Text style={[styles.proteinName, disabled && styles.proteinNameDisabled]} numberOfLines={1}>
            {item.name}
          </Text>
        </>
      )}
      {disabled && (
        <View style={styles.comingSoonBadge}>
          <Text style={styles.comingSoonText}>🔒 Coming Soon</Text>
        </View>
      )}
      </View>
    </CardButton>
  );
}

export default function ProteinSelectionScreen() {
  const owner = useAuth().session?.user.id;
  const artworkDiet = useDietaryArtwork();
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles, ["proteinNameOverlay","scanFridgeTitle","scanFridgeSub"]);
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const stackActions = width < 350 || fontScale > 1.25;
  const actionWidth = stackActions ? width - 48 : (width - 62) / 2;
  useEffect(() => { logScreenView('ProteinSelectionScreen'); }, []);
  useFocusEffect(useCallback(() => {
    const timer = setTimeout(() => { maybeShowRatingPrompt(router).catch(() => {}); }, 8000);
    return () => clearTimeout(timer);
  }, [router]));
  const [activeFilter, setActiveFilter] = useState<Filter>('All');
  const [dietPreference, setDietPreferenceState] = useState<DietPreference | null>('veg');

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      setDietPreferenceState('veg');
      void getDietPreference().then(value => { if (focused) setDietPreferenceState(value); });
      if (owner) {
        void getRecipeBrowseBlocklist(owner).catch(() => {});
        void getDietaryRestrictions().catch(() => {});
      }
      return () => { focused = false; };
    }, [owner])
  );

  const filtered = useMemo(() => {
    return filterProteinsForPreference(PROTEINS, dietPreference).filter((p) => {
      const matchesFilter = filterMatches(activeFilter, p.category);
      return matchesFilter;
    });
  }, [activeFilter, dietPreference]);

  const nonVeg = filtered.filter((p) => p.category === 'NON-VEG');
  const veg = filtered.filter((p) => p.category === 'VEG');

  const navigateToRecipes = (item: (typeof PROTEINS)[0]) => {
    if (owner) preloadProteinRecipes(owner, item.id, getRecipeNavigationGeneration());
    trackEvent('protein_selected', {
      screen: 'ProteinSelectionScreen',
      proteinId: item.id,
      metadata: { proteinName: item.name, category: item.category },
    });
    router.push({
      pathname: '/screens/RecipeListScreen',
      params: { proteinId: item.id, proteinName: item.name, proteinEmoji: item.emoji },
    });
  };

  return (
    <View style={styles.screen}>
      <View
        pointerEvents="none"
        style={{
          ...StyleSheet.absoluteFillObject,
          backgroundColor: themeColor('rgba(13,11,9,0.72)'),
        }}
      />
      <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled={true}
        keyboardDismissMode="on-drag"
      >
        {/* HEADER */}
        <View style={styles.header}>
          <View style={styles.headerTopRow}>
            <MainBrandHeader showHome />
          </View>
          <Text style={styles.headingLine1} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>What's Your <Text style={styles.headingLine2}>Protein?</Text></Text>
          <View style={{ flexDirection: stackActions ? 'column' : 'row', gap: 14 }}>
            <FeatureTile title="Discover Recipes" image={getDietaryFeatureImage('recipes', require('@/assets/images/home-hub/optimized/recipes.jpg'), artworkDiet)} width={actionWidth} height={136}
              onPress={() => router.push({ pathname: '/screens/RecipeListScreen', params: { proteinId: 'all', proteinName: 'Discover Recipes', proteinEmoji: '🍽️' } })} />
            <FeatureTile title="Create a Recipe" image={require('@/assets/images/home-hub/optimized/pantry.jpg')} width={actionWidth} height={136} tone="plum"
              onPress={() => router.push('/screens/CreateRecipeScreen')} />
          </View>
        </View>

        {/* BODY */}
        <View style={styles.body}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filtersScrollContent}
            style={styles.filtersScroll}
            nestedScrollEnabled={true}
          >
            {FILTERS.map((f) => (
              dietPreference === 'veg' && f !== 'Vegetarian' ? null : (
              <TouchableOpacity
                key={f}
                style={[styles.filterBtn, activeFilter === f && styles.filterActive]}
                onPress={() => setActiveFilter(f)}
              >
                <Text style={[styles.filterText, activeFilter === f && styles.filterTextActive]}>
                  {f}
                </Text>
              </TouchableOpacity>
              )
            ))}
          </ScrollView>


          {nonVeg.length > 0 && (
            <>
              <Text style={styles.sectionHeader}>NON-VEGETARIAN</Text>
              <View style={styles.gridWrap}>
                <FlatList
                  key="two-col"
                  data={nonVeg}
                  numColumns={2}
                  scrollEnabled={false}
                  nestedScrollEnabled={true}
                  keyExtractor={(p) => p.id}
                  renderItem={({ item }) => {
                    const isLocked = ENABLED_PROTEINS.length > 0 && !ENABLED_PROTEINS.includes(item.id);
                    return (
                      <ProteinCard item={item} onPress={() => navigateToRecipes(item)} disabled={isLocked} />
                    );
                  }}
                  columnWrapperStyle={styles.gridRow}
                  initialNumToRender={20}
                />
              </View>
            </>
          )}

          {veg.length > 0 && (
            <>
              <Text style={styles.sectionHeader}>VEGETARIAN</Text>
              <View style={styles.gridWrap}>
                <FlatList
                  key="two-col"
                  data={veg}
                  numColumns={2}
                  scrollEnabled={false}
                  nestedScrollEnabled={true}
                  keyExtractor={(p) => p.id}
                  renderItem={({ item }) => {
                    const isLocked = ENABLED_PROTEINS.length > 0 && !ENABLED_PROTEINS.includes(item.id);
                    return (
                      <ProteinCard item={item} onPress={() => navigateToRecipes(item)} disabled={isLocked} />
                    );
                  }}
                  columnWrapperStyle={styles.gridRow}
                  initialNumToRender={20}
                />
              </View>
            </>
          )}
        </View>
      </ScrollView>

      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0D0B09',
  },
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  header: {
    backgroundColor: 'transparent',
    paddingTop: 90,
    paddingHorizontal: 24,
    paddingBottom: 0,
  },
  headerTopRow: {
    marginHorizontal: -24,
    marginBottom: 18,
  },
  headingLine1: {
    fontSize: Typography.sectionTitle,
    lineHeight: 28,
    fontWeight: '700',
    color: Premium.color.cream,
    fontFamily: Typography.fontFamily,
    textAlign: 'center',
    marginBottom: 18,
  },
  headingLine2: {
    color: ORANGE,
  },
  body: {
    backgroundColor: 'transparent',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    paddingTop: 18,
    paddingHorizontal: 24,
  },
  filtersScroll: {
    marginBottom: 16,
  },
  filtersScrollContent: {
    flexDirection: 'row',
    paddingHorizontal: 4,
    gap: 10,
    alignItems: 'center',
    flexGrow: 1,
  },
  filterBtn: {
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: Premium.radius.md,
    backgroundColor: 'rgba(248,241,232,0.08)',
    borderWidth: 1,
    borderColor: Premium.color.line,
    flexShrink: 0,
    flex: 1,
    alignItems: 'center',
  },
  filterActive: {
    backgroundColor: Premium.color.cream,
    borderColor: Premium.color.cream,
  },
  filterText: { fontFamily: Typography.fontFamily,
    color: Premium.color.creamMuted,
    fontSize: 15,
    fontWeight: '600',
  },
  filterTextActive: { fontFamily: Typography.fontFamily,
    color: Premium.color.ink,
    fontWeight: '700',
  },
  scanFridgeCard: {
    marginBottom: 20,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.30)',
    ...Platform.select({
      ios: { shadowColor: '#8F3A1F', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 4 },
    }),
  },
  scanFridgeGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 14,
  },
  scanFridgeEmoji: { fontSize: 32 },
  scanFridgeTextBlock: { flex: 1 },
  scanFridgeTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', color: '#FFFFFF' },
  scanFridgeSub: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.55)', marginTop: 2 },
  scanFridgeArrow: { fontFamily: Typography.fontFamily, fontSize: Typography.pageTitle, fontWeight: '700', color: ORANGE },
  sectionHeader: { fontFamily: Typography.fontFamily,
    fontSize: 11,
    letterSpacing: 2.4,
    color: Premium.color.brass,
    marginBottom: 14,
    textTransform: 'uppercase',
  },
  gridWrap: {
    marginHorizontal: 4,
    marginBottom: 24,
  },
  gridRow: {
    marginBottom: 20,
    justifyContent: 'space-between',
  },
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    backgroundColor: Premium.color.surface,
    borderRadius: Premium.radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 5,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Premium.color.lineStrong,
  },
  cardFullImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  cardGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '58%',
  },
  proteinNameOverlay: { fontFamily: Typography.fontFamily,
    position: 'absolute',
    bottom: 12,
    left: 8,
    right: 8,
    fontSize: Typography.body,
    fontWeight: '700',
    color: Premium.color.cream,
    textAlign: 'center',
    ...Platform.select({
      ios: {
        textShadowColor: 'rgba(0,0,0,0.55)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 3,
      },
    }),
  },
  emojiCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFF3E0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    shadowColor: '#8F3A1F',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  emojiText: {
    fontSize: 30,
  },
  proteinName: { fontFamily: Typography.fontFamily,
    fontSize: 17,
    fontWeight: '700',
    color: '#1A0A00',
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  proteinGrams: { fontFamily: Typography.fontFamily,
    fontSize: Typography.caption,
    color: '#8F3A1F',
    textAlign: 'center',
  },
  categoryBadge: {
    backgroundColor: '#8F3A1F',
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    marginTop: 'auto',
    marginBottom: 10,
  },
  categoryBadgeText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  // Disabled / Coming Soon styles
  cardDisabled: {
    opacity: 0.45,
  },
  emojiCircleDisabled: {
    backgroundColor: '#E0E0E0',
    shadowOpacity: 0,
    elevation: 0,
  },
  proteinNameDisabled: {
    color: '#888',
  },
  comingSoonBadge: {
    marginTop: 4,
  },
  comingSoonText: { fontFamily: Typography.fontFamily,
    fontSize: 11,
    color: '#999',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  fabAI: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    backgroundColor: Premium.color.spice,
    borderRadius: 30,
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: ORANGE,
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  fabAIText: { fontFamily: Typography.fontFamily, fontSize: 28 },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
