import { Typography } from '@/src/theme/typography';
import { useAppTheme } from '@/src/theme/AppTheme';
import { cardDepth } from '@/src/theme/cardDepth';
/**
 * RecipeCard.tsx — SpiceStrong
 * Split recipe card: 40% photo, 60% per-serving nutrition and actions.
 */

import React from 'react';
import {
  ActivityIndicator,
  type GestureResponderEvent,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

export type RecipeDifficulty = 'Easy' | 'Medium' | 'Hard';

/** Nutrition info to display on the card. */
export interface CardNutrition {
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fiberG: number;
  sugarG: number;
  sodiumMg: number;
}

export interface RecipeCardProps {
  name: string;
  description: string;
  time: string;
  protein: string;
  difficulty: RecipeDifficulty;
  rating: string | undefined;
  communityCount?: number;
  communityLoading?: boolean;
  cookCount?: number;
  emoji: string;
  imageSource?: ImageSourcePropType;
  imageFit?: "cover" | "contain";
  imagePriority?: 'low' | 'normal' | 'high';
  isFavorite: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onMenuPress?: () => void;
  onFavoriteToggle: (e: GestureResponderEvent) => void;
  onRatingPress?: () => void;
  accentColors: readonly [string, string];
  actionRow?: React.ReactNode;
  nutrition?: CardNutrition;
  isBuilding?: boolean;
  onMealPlan?: (e: GestureResponderEvent) => void;
}

export function RecipeCard({
  name,
  time,
  difficulty,
  onLongPress,
  rating,
  communityCount,
  communityLoading,
  cookCount,
  emoji,
  onPress,
  onMenuPress,
  onRatingPress,
  actionRow,
  imageSource,
  imageFit = "cover",
  imagePriority = 'normal',
  isBuilding,
  nutrition,
  onMealPlan,
}: RecipeCardProps) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const cleanName = name.replace(/^High-Protein\s+/i, '');
  const nameParts = cleanName.includes(' (') ? cleanName.split(/ \((.+)\)$/) : [cleanName, ''];
  const recipeTitle = nameParts[0]?.trim() ?? cleanName;

  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#19191D' : '#F8F1E8';
  const secondary = light ? '#626873' : '#D8C8B8';
  const accent = light ? '#1664D9' : '#E8A87C';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={recipeTitle}
      onPress={isBuilding ? undefined : onPress} onLongPress={isBuilding ? undefined : onLongPress} disabled={isBuilding}
      style={({ pressed }) => [{ marginHorizontal: 16, marginVertical: 10, borderRadius: 6, borderWidth: 1,
        borderColor: light ? '#E4E6EB' : '#44352B', backgroundColor: light ? '#FFFFFF' : '#1D1814',
        flexDirection: 'row', minHeight: 170, opacity: pressed ? 0.85 : 1 }, cardDepth(theme, selectedCardStyle), pressed && !isBuilding && {
          transform: [{ translateY: 3 }, { scale: 0.985 }], shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2, elevation: 1,
        }]}>
      <View style={{ width: '40%', alignSelf: 'stretch', borderTopLeftRadius: 5, borderBottomLeftRadius: 5, overflow: 'hidden', backgroundColor: light ? '#EEF1F5' : '#352C25', justifyContent: 'center', alignItems: 'center' }}>
        {imageSource ? <Image source={imageSource} style={StyleSheet.absoluteFill} contentFit={imageFit} cachePolicy="memory-disk" priority={imagePriority} transition={200} /> : <Text style={{ fontFamily: Typography.fontFamily, fontSize: 48 }}>{emoji}</Text>}
        {!isBuilding && <>
          <View style={{ position: 'absolute', bottom: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
            {onMenuPress ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Options for ' + recipeTitle} onPress={e => { e.stopPropagation(); onMenuPress(); }}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: light ? '#EAF2FFF2' : '#F2DFCCF2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="ellipsis-horizontal" size={20} color={light ? '#1658B5' : '#73331D'} /></View>
            </TouchableOpacity> : <View />}
            {onMealPlan && <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Add ' + recipeTitle} onPress={e => { e.stopPropagation(); onMealPlan(e); }}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: light ? '#EAF2FFF2' : '#F2DFCCF2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={21} color={light ? '#1658B5' : '#73331D'} /></View>
            </TouchableOpacity>}
          </View>
        </>}
      </View>
      <View style={{ flex: 1, minWidth: 0, padding: 12, gap: 5 }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 17, lineHeight: 22, fontWeight: '700' }} numberOfLines={3}>{recipeTitle}</Text>
        {isBuilding ? <View style={{ gap: 8 }}><ActivityIndicator color={accent} /><Text style={{ color: secondary }}>Crafting your recipe…</Text></View> : <>
          <Text style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: Typography.caption }} numberOfLines={2}>{[time, difficulty].filter(Boolean).join(' · ')}</Text>
          <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: 21, fontWeight: '700' }}>{nutrition && nutrition.calories > 0 ? <>{Math.round(nutrition.calories)} kcal <Text style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: 10, fontWeight: '500' }}>/ serving</Text></> : 'Nutrition pending'}</Text>
          {nutrition && nutrition.calories > 0 && <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
              {([
                { label: 'P', name: 'Protein', value: nutrition.proteinG, color: light ? '#A93250' : '#FF9AAF', background: light ? '#FCECF0' : '#45232D' },
                { label: 'C', name: 'Carbs', value: nutrition.carbsG, color: light ? '#866014' : '#F1C676', background: light ? '#FBF2DE' : '#3D311C' },
                { label: 'F', name: 'Fat', value: nutrition.fatG, color: light ? '#235CA3' : '#9DC6FF', background: light ? '#EAF2FC' : '#20334B' },
              ]).map(macro => <Text key={macro.label} accessibilityLabel={`${macro.name}: ${Math.round(macro.value)} grams per serving`}
                style={{ fontFamily: Typography.fontFamily, color: macro.color, backgroundColor: macro.background, fontSize: Typography.caption, fontWeight: '700', lineHeight: 18, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' }}>{Math.round(macro.value)}g {macro.label}</Text>)}
            </View>
          </>}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Ratings for ' + recipeTitle} onPress={e => { e.stopPropagation(); onRatingPress?.(); }} style={{ minHeight: 32, justifyContent: 'center' }}>
            <Text style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: Typography.caption }}>⭐ {communityLoading ? '…' : rating || 'New'}{communityCount ? ' (' + communityCount + ')' : ''}{cookCount ? ' · ' + cookCount + ' cooked' : ''}</Text>
          </TouchableOpacity>
          {actionRow}
        </>}
      </View>
    </Pressable>
  );
}

export default RecipeCard;
