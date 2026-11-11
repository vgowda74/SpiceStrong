import { useAppTheme } from '@/src/theme/AppTheme';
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
  isFavorite,
  onPress,
  onMenuPress,
  onFavoriteToggle,
  onRatingPress,
  actionRow,
  imageSource,
  imagePriority = 'normal',
  isBuilding,
  nutrition,
  onMealPlan,
}: RecipeCardProps) {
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
      style={({ pressed }) => [{ marginHorizontal: 16, marginVertical: 10, borderRadius: 20, borderWidth: 1,
        borderColor: light ? '#E4E6EB' : '#44352B', backgroundColor: light ? '#FFFFFF' : '#1D1814',
        overflow: 'hidden', flexDirection: 'row', minHeight: 200, opacity: pressed ? 0.85 : 1 }]}>
      <View style={{ width: '40%', alignSelf: 'stretch', backgroundColor: light ? '#EEF1F5' : '#352C25', justifyContent: 'center', alignItems: 'center' }}>
        {imageSource ? <Image source={imageSource} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" priority={imagePriority} transition={200} /> : <Text style={{ fontSize: 48 }}>{emoji}</Text>}
      </View>
      <View style={{ flex: 1, minWidth: 0, padding: 12, gap: 8 }}>
        <Text style={{ color: ink, fontSize: 17, lineHeight: 22, fontWeight: '800' }} numberOfLines={3}>{recipeTitle}</Text>
        {isBuilding ? <View style={{ gap: 8 }}><ActivityIndicator color={accent} /><Text style={{ color: secondary }}>Crafting your recipe…</Text></View> : <>
          <Text style={{ color: secondary, fontSize: 12 }} numberOfLines={2}>{[time, difficulty].filter(Boolean).join(' · ')}</Text>
          <Text style={{ color: ink, fontSize: 21, fontWeight: '800' }}>{nutrition && nutrition.calories > 0 ? Math.round(nutrition.calories) + ' kcal' : 'Nutrition pending'}</Text>
          {nutrition && nutrition.calories > 0 && <>
            <Text style={{ color: secondary, fontSize: 11 }}>Per serving</Text>
            <Text style={{ color: secondary, fontSize: 12, lineHeight: 18 }}>{Math.round(nutrition.proteinG)}g P · {Math.round(nutrition.carbsG)}g C · {Math.round(nutrition.fatG)}g F</Text>
          </>}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Ratings for ' + recipeTitle} onPress={e => { e.stopPropagation(); onRatingPress?.(); }} style={{ minHeight: 32, justifyContent: 'center' }}>
            <Text style={{ color: secondary, fontSize: 12 }}>⭐ {communityLoading ? '…' : rating || 'New'}{communityCount ? ' (' + communityCount + ')' : ''}{cookCount ? ' · ' + cookCount + ' cooked' : ''}</Text>
          </TouchableOpacity>
          {actionRow}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={isFavorite ? 'Remove favorite' : 'Save favorite'} onPress={e => { e.stopPropagation(); onFavoriteToggle(e); }} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 22, color: accent }}>{isFavorite ? '♥' : '♡'}</Text></TouchableOpacity>
            {onMenuPress && <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Options for ' + recipeTitle} onPress={e => { e.stopPropagation(); onMenuPress(); }} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: ink, fontSize: 26 }}>…</Text></TouchableOpacity>}
            {onMealPlan && <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Add ' + recipeTitle} onPress={e => { e.stopPropagation(); onMealPlan(e); }} style={{ minWidth: 44, minHeight: 44, borderRadius: 12, backgroundColor: light ? '#1664D9' : '#8F3A1F', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#FFFFFF', fontSize: 26 }}>+</Text></TouchableOpacity>}
          </View>
        </>}
      </View>
    </Pressable>
  );
}

export default RecipeCard;
