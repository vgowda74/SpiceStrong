import { Typography } from '@/src/theme/typography';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
import React from 'react'
import {
  GestureResponderEvent,
  type ImageSourcePropType,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'

export type RecipeDifficulty = 'Easy' | 'Medium' | 'Hard'

type Props = {
  name: string
  description?: string
  time: string
  protein: string
  difficulty: RecipeDifficulty
  rating?: string
  emoji?: string
  imageSource?: ImageSourcePropType
  isFavorite?: boolean
  onPress: () => void
  onFavoriteToggle?: (e: GestureResponderEvent) => void
  accentColors?: readonly [string, string]
  actionRow?: React.ReactNode
}

export default function RecipeCard({
  name,
  description,
  time,
  protein,
  difficulty,
  rating,
  emoji = '🍽️',
  imageSource,
  isFavorite = false,
  onPress,
  onFavoriteToggle,
  accentColors = ['#E87A2E', '#A63E16'],
  actionRow,
}: Props) {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  return (
    <Pressable onPress={onPress} style={styles.wrapper}>
      <View style={styles.card}>

        {/* HERO AREA */}
        <LinearGradient
          colors={themeColor(accentColors as any)}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={styles.hero}
        >
          {/* Favorite */}
          <Pressable
            onPress={onFavoriteToggle}
            style={styles.favorite}
            hitSlop={10}
          >
            <Text style={styles.favoriteText}>
              {isFavorite ? '★' : '☆'}
            </Text>
          </Pressable>

          {/* Difficulty */}
          <View style={styles.difficulty}>
            <Text style={styles.difficultyText}>{difficulty}</Text>
          </View>

          {/* Delete button (custom recipes only) */}
          {actionRow && (
            <View style={styles.heroAction}>
              {actionRow}
            </View>
          )}

          {imageSource ? (
            <Image source={imageSource} style={styles.heroImage} contentFit="cover" transition={200} />
          ) : (
            <Text style={styles.emoji}>{emoji}</Text>
          )}
        </LinearGradient>

        {/* INFO */}
        <View style={styles.info}>
          {rating && (
            <View style={styles.rating}>
              <Text style={styles.ratingText}>★ {rating}</Text>
            </View>
          )}

          <Text style={styles.title} numberOfLines={1}>
            {name}
          </Text>

          <Text style={styles.description} numberOfLines={2}>
            {description || ' '}
          </Text>

          <View style={styles.metaRow}>
            <Text style={styles.meta}>{time}</Text>
            <Text style={styles.meta}>{protein}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({

  wrapper: {
    marginHorizontal: 18,
    marginVertical: 10,
  },

  card: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 5,
    borderRightWidth: 2,
    borderLeftWidth: 0.5,
    borderBottomColor: '#C8C8C8',
    borderRightColor: '#DCDCDC',
    borderLeftColor: '#F0F0F0',

    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOpacity: 0.28,
        shadowRadius: 20,
        shadowOffset: { width: 4, height: 10 },
      },
      android: {
        elevation: 14,
      },
    }),
  },

  hero: {
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
  },

  heroImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },

  emoji: {
    fontSize: 44,
  },

  favorite: {
    position: 'absolute',
    top: 10,
    left: 10,
  },

  favoriteText: { fontFamily: Typography.fontFamily,
    fontSize: Typography.sectionTitle,
    color: '#fff',
  },

  difficulty: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },

  difficultyText: { fontFamily: Typography.fontFamily,
    color: '#fff',
    fontSize: Typography.caption,
    fontWeight: '600',
  },

  heroAction: {
    position: 'absolute',
    top: 38,
    right: 10,
  },

  info: {
    padding: 14,
    backgroundColor: '#FEFEFE',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.8)',
  },

  title: { fontFamily: Typography.fontFamily,
    fontSize: Typography.cardTitle,
    fontWeight: '700',
    color: '#1A1A1A',
  },

  description: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    color: '#777',
    marginTop: 4,
    minHeight: 34,
  },

  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },

  meta: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    color: '#444',
  },

  rating: {
    position: 'absolute',
    right: 14,
    top: 14,
  },

  ratingText: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#E87A2E',
  },
})

// Share the original palette with themed component styles.
const baseStyles = styles;
