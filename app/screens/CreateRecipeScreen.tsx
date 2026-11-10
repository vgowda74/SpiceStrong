import { BrandCopy } from '@/components/BrandName';
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { RecipeCreationHeader, useRecipeCreationTheme } from '@/components/RecipeCreationHeader';

export default function CreateRecipeScreen() {
  const router = useRouter();
  const color = useRecipeCreationTheme();
  const options = [
    { title: 'Add a Recipe', icon: 'create-outline' as const, eyebrow: 'YOUR OWN RECIPE', description: 'Enter your ingredients and cooking steps in the recipe editor.', onPress: () => router.push({ pathname: '/screens/AddRecipeScreen', params: { proteinId: '', proteinName: '', proteinEmoji: '', fromMenu: 'true' } }) },
    { title: 'Spice Builder', icon: 'sparkles-outline' as const, eyebrow: 'CREATE WITH AI', description: 'Choose your protein, cuisine, and goals. Let Spice Builder create your recipe.', onPress: () => router.push('/screens/AIRecipeBuilderScreen') },
    { title: 'Import from Social Media', icon: 'link-outline' as const, eyebrow: 'BRING A RECIPE YOU FOUND', description: 'Paste a Facebook, YouTube, TikTok, Instagram, or recipe website link. Review its SpiceStrong criteria before saving.', onPress: () => router.push('/screens/SocialRecipeImportScreen') },
  ];
  return <SafeAreaView style={[styles.screen, { backgroundColor: color.background }]}>
    <RecipeCreationHeader title="Create a Recipe" />
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.subtitle, { color: color.secondary }]}>Three ways to bring something new to your kitchen.</Text>
      {options.map(option => <TouchableOpacity key={option.title} accessibilityRole="button" onPress={option.onPress} activeOpacity={0.8} style={[styles.card, { backgroundColor: color.card, borderColor: color.border }]}>
        <View style={styles.topRow}>
          <View style={[styles.icon, { borderColor: color.border }]}>
            <Ionicons name={option.icon} size={26} color={color.primary} />
          </View>
          <Text style={[styles.cardTitle, { color: color.text }]}>{option.title}</Text>
        </View>
        <Text style={[styles.eyebrow, { color: color.primary }]}>{option.eyebrow}</Text>
        <BrandCopy style={[styles.description, { color: color.secondary }]}>{option.description}</BrandCopy>
      </TouchableOpacity>)}
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: 20, paddingBottom: 30, gap: 16 },
  subtitle: { fontSize: 15, lineHeight: 23, marginBottom: 6 },
  card: { borderWidth: 1, borderRadius: 22, padding: 20 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  icon: { borderWidth: 1, width: 48, height: 48, flexShrink: 0, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, letterSpacing: 1.1, fontWeight: '800', marginBottom: 7 },
  cardTitle: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '700' },
  description: { fontSize: 14, lineHeight: 22 },
});
