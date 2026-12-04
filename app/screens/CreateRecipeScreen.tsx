import { Typography } from '@/src/theme/typography';
import { cardDepth } from '@/src/theme/cardDepth';
import { useAppTheme } from '@/src/theme/AppTheme';
import { BrandCopy } from '@/components/BrandName';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { RecipeCreationHeader, useRecipeCreationTheme } from '@/components/RecipeCreationHeader';
import { getRecipeCreationImage } from '@/src/data/dietaryArtwork';
import { useDietaryArtwork } from '@/hooks/useDietaryArtwork';

export default function CreateRecipeScreen() {
  const router = useRouter();
  const artworkDiet = useDietaryArtwork();
  const color = useRecipeCreationTheme();
  const { theme } = useAppTheme();
  const visuals = [
    { image: require('@/assets/images/recipes/pepper-chicken/final.jpg'), tint: '#582711', glow: '#FFD5A1', gradient: ['rgba(49, 20, 9, 0.95)', 'rgba(83, 35, 12, 0.86)', 'rgba(83, 35, 12, 0.48)'] as const },
    { image: require('@/assets/images/recipes/Healthy Paneer Masala/hero.jpg'), tint: '#233E32', glow: '#C7F1CD', gradient: ['rgba(12, 37, 28, 0.95)', 'rgba(24, 64, 45, 0.86)', 'rgba(24, 64, 45, 0.48)'] as const },
    { image: require('@/assets/images/home-hub/optimized/chicken-meal-prep.jpg'), tint: '#343457', glow: '#DDD5FF', gradient: ['rgba(28, 23, 52, 0.95)', 'rgba(57, 42, 86, 0.86)', 'rgba(57, 42, 86, 0.48)'] as const },
  ];
  const options = [
    { title: 'Add a Recipe', icon: 'create-outline' as const, eyebrow: 'YOUR OWN RECIPE', description: 'Enter your ingredients and cooking steps in the recipe editor.', onPress: () => router.push({ pathname: '/screens/AddRecipeScreen', params: { proteinId: '', proteinName: '', proteinEmoji: '', fromMenu: 'true' } }) },
    { title: 'Spice Builder', icon: 'sparkles-outline' as const, eyebrow: 'CREATE WITH AI', description: 'Choose your protein, cuisine, and goals. Let Spice Builder create your recipe.', onPress: () => router.push('/screens/AIRecipeBuilderScreen') },
    { title: 'Import from Social Media', icon: 'link-outline' as const, eyebrow: 'BRING A RECIPE YOU FOUND', description: 'Paste a Facebook, YouTube, TikTok, Instagram, or recipe website link. Review its SpiceStrong criteria before saving.', onPress: () => router.push('/screens/SocialRecipeImportScreen') },
  ];
  return <SafeAreaView style={[styles.screen, { backgroundColor: color.background }]}>
    <RecipeCreationHeader title="Create a Recipe" />
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.subtitle, { color: color.secondary }]}>Three ways to bring something new to your kitchen.</Text>
      {options.map((option, index) => <Pressable key={option.title} accessibilityRole="button" onPress={option.onPress} style={({ pressed }) => [styles.card, { backgroundColor: visuals[index].tint }, cardDepth(theme), pressed && styles.cardPressed]}>
        <View pointerEvents="none" style={styles.background}>
          <Image source={getRecipeCreationImage(index, visuals[index].image, artworkDiet)} cachePolicy="memory-disk" style={StyleSheet.absoluteFillObject} contentFit="cover" />
          <LinearGradient colors={visuals[index].gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.8 }} style={StyleSheet.absoluteFillObject} />
          <View style={styles.highlight} />
          <View style={styles.bottomEdge} />
        </View>
        <View style={styles.topRow}>
          <View style={styles.icon}>
            <Ionicons name={option.icon} size={26} color={visuals[index].glow} />
          </View>
          <Text style={[styles.cardTitle, { color: '#FFFFFF' }]}>{option.title}</Text>
        </View>
        <Text style={[styles.eyebrow, { color: visuals[index].glow }]}>{option.eyebrow}</Text>
        <BrandCopy style={[styles.description, { color: '#F5F1ED' }]}>{option.description}</BrandCopy>
      </Pressable>)}
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: 20, paddingBottom: 30, gap: 16 },
  subtitle: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 23, marginBottom: 6 },
  card: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 6, padding: 20, shadowColor: '#000000', shadowOffset: { width: 0, height: 7 }, shadowOpacity: 0.28, shadowRadius: 8, elevation: 7 },
  cardPressed: { transform: [{ translateY: 3 }], shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 3, elevation: 2 },
  background: { ...StyleSheet.absoluteFillObject, borderRadius: 6, overflow: 'hidden' },
  highlight: { position: 'absolute', top: 0, left: 12, right: 12, height: 1, backgroundColor: 'rgba(255,255,255,0.4)' },
  bottomEdge: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 5, backgroundColor: 'rgba(0,0,0,0.24)' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  icon: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', backgroundColor: 'rgba(255,255,255,0.12)', width: 48, height: 48, flexShrink: 0, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontFamily: Typography.fontFamily, fontSize: 10, letterSpacing: 1.1, fontWeight: '700', marginBottom: 7 },
  cardTitle: { fontFamily: Typography.fontFamily, flex: 1, fontSize: Typography.cardTitle, lineHeight: 26, fontWeight: '700' },
  description: { fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 22 },
});
