import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { addRecentTrackerMeal, getHiddenRecentFoodNames, getRecentTrackerRows, hideRecentFoodName, normalizeRecentFoodName, readTrackerEntry, type MealSlot } from '@/services/mealPlanService';
import { createMealCardLoader, fallbackMealSnapshot, mealCardDetails, type EnrichedEntry } from '@/services/trackerMealCards';
import { LoggedMealCard } from './LoggedMealCard';

export function RecentFoodsModal({ slot, date, onClose, onAdded }: {
  slot: MealSlot; date: string; onClose: () => void; onAdded: () => void;
}) {
  const owner = useAuth().session?.user.id;
  const light = useAppTheme().theme === 'performance';
  const insets = useSafeAreaInsets();
  const ink = light ? '#172334' : '#F8F1E8';
  const secondary = light ? '#46566B' : '#D8C8B8';
  const accent = light ? '#1664D9' : '#E8A87C';
  const [foods, setFoods] = useState<EnrichedEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const addingRef = useRef(false);
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const visibleFoods = normalizedSearch ? foods.filter(entry =>
    `${entry.recipeName} ${entry.proteinName} ${entry.slot}`.toLocaleLowerCase().includes(normalizedSearch)) : foods;

  useEffect(() => {
    let active = true;
    setFoods([]);
    setLoading(true);
    setLoadError('');
    const load = async () => {
      if (!owner) throw new Error('Sign in to see your recent foods.');
      const rows = await getRecentTrackerRows(owner);
      const hiddenNames = await getHiddenRecentFoodNames(owner);
      const seenMeals = new Set<string>();
      const uniqueRows = rows.filter(row => {
        const name = normalizeRecentFoodName(row.value.recipeName);
        if (hiddenNames.has(name)) return false;
        const fallbackId = String(row.value.recipeId ?? row.id ?? '').trim();
        const identity = name || fallbackId;
        if (seenMeals.has(identity)) return false;
        seenMeals.add(identity);
        return true;
      });
      const enrich = createMealCardLoader();
      const seenNutrition = new Set<string>();
      // Show the newest cards first while older photos and recipes resolve.
      for (let i = 0; active && i < uniqueRows.length; i += 8) {
        const batch = await Promise.all(uniqueRows.slice(i, i + 8).map(async row => enrich(await readTrackerEntry(owner, row))));
        const uniqueBatch = batch.filter(entry => {
          const values = [entry.calories, entry.proteinG, entry.carbsG, entry.fatG];
          if (values.some(value => !Number.isFinite(value)) || values.every(value => value === 0)) return true;
          const nutritionKey = `${values.map(value => Number(value).toFixed(2)).join('|')}|${Number(entry.loggedServings ?? 1).toFixed(2)}`;
          if (seenNutrition.has(nutritionKey)) return false;
          seenNutrition.add(nutritionKey);
          return true;
        });
        if (active) setFoods(previous => [...previous, ...uniqueBatch]);
      }
    };
    void load().catch(error => {
      if (active) setLoadError(error instanceof Error ? error.message : 'Could not load your recent foods.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [owner, attempt]);

  const add = async (entry: EnrichedEntry) => {
    if (!owner || addingRef.current) return;
    addingRef.current = true;
    setAdding(entry.id);
    setAddError('');
    try {
      const result = await addRecentTrackerMeal(owner, date, slot, entry, fallbackMealSnapshot(entry));
      if (!result.success) throw new Error(result.error || 'Could not add this food.');
      onAdded();
    } catch (error) {
      setAddError(error instanceof Error ? error.message : 'Could not add this food. Please try again.');
      setAdding(null);
      addingRef.current = false;
    }
  };

  const confirmHide = (entry: EnrichedEntry) => {
    Alert.alert('Remove from Recent Foods?', 'This only hides the food from this picker. Existing calendar and history entries will stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void hide(entry); } },
    ]);
  };

  const hide = async (entry: EnrichedEntry) => {
    if (!owner) return;
    setAddError('');
    try {
      await hideRecentFoodName(owner, entry.recipeName);
      const hiddenName = normalizeRecentFoodName(entry.recipeName);
      setFoods(previous => previous.filter(food => normalizeRecentFoodName(food.recipeName) !== hiddenName));
    } catch (error) {
      setAddError(error instanceof Error ? error.message : 'Could not remove this food from Recent Foods.');
    }
  };

  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => { if (!addingRef.current) onClose(); }}>
    <View style={[styles.screen, { paddingTop: insets.top, backgroundColor: light ? '#FFFFFF' : '#0D0B09' }]}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.title, { color: ink }]}>Recent foods</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close recent foods" onPress={onClose} disabled={!!adding} style={styles.close}>
          <Ionicons name="close" size={24} color={ink} />
        </TouchableOpacity>
      </View>
      <View style={[styles.searchField, { backgroundColor: light ? '#F4F6F9' : '#1D1814', borderColor: light ? '#D9DEE7' : '#44352B' }]}>
        <Ionicons name="search-outline" size={18} color={secondary} />
        <TextInput accessibilityLabel="Search recent foods by name or protein" value={searchQuery} onChangeText={setSearchQuery}
          placeholder="Search recent foods" placeholderTextColor={secondary} returnKeyType="search" style={[styles.searchInput, { color: ink }]} />
        {!!searchQuery && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear recent foods search" onPress={() => setSearchQuery('')} style={styles.searchClear}>
          <Ionicons name="close-circle" size={19} color={secondary} />
        </TouchableOpacity>}
      </View>
      {!!addError && <Text accessibilityRole="alert" style={{ color: light ? '#A51D24' : '#FF9D9D', paddingHorizontal: 16 }}>{addError}</Text>}
      <FlatList data={visibleFoods} keyExtractor={entry => entry.id}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 16 }}
        renderItem={({ item }) => <LoggedMealCard {...mealCardDetails(item)} compactRecent onHide={() => confirmHide(item)}
          onAdd={() => void add(item)} adding={adding === item.id} disabled={!!adding} />}
        ListEmptyComponent={!loading && !loadError ? <Text style={{ color: secondary }}>{normalizedSearch ? `No recent foods match “${searchQuery.trim()}”.` : 'No foods logged in Cal Tracker in the last 30 days.'}</Text> : null}
        ListFooterComponent={loading ? <ActivityIndicator accessibilityLabel="Loading recent foods" color={accent} /> : loadError ? <View>
          <Text accessibilityRole="alert" style={{ color: secondary }}>{loadError}</Text>
          <TouchableOpacity accessibilityRole="button" disabled={!!adding} onPress={() => setAttempt(value => value + 1)} style={styles.retry}>
            <Text style={{ fontFamily: Typography.fontFamily, color: accent, fontWeight: '700' }}>Retry</Text>
          </TouchableOpacity>
        </View> : null} />
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { flex: 1, gap: 4 },
  title: { fontFamily: Typography.fontFamily, fontSize: Typography.pageTitle, fontWeight: '700' },
  searchField: { marginHorizontal: 16, marginBottom: 8, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, minHeight: 42, paddingVertical: 8, fontFamily: Typography.fontFamily, fontSize: Typography.body },
  searchClear: { width: 36, height: 40, justifyContent: 'center', alignItems: 'center' },
  close: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  retry: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 8 },
});
