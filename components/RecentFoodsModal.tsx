import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { addRecentTrackerMeal, getRecentTrackerRows, readTrackerEntry, SLOT_LABELS, type MealSlot } from '@/services/mealPlanService';
import { createMealCardLoader, fallbackMealSnapshot, mealCardDetails, type EnrichedEntry } from '@/services/trackerMealCards';
import { LoggedMealCard } from './LoggedMealCard';

export function RecentFoodsModal({ slot, date, dateLabel, onClose, onAdded }: {
  slot: MealSlot; date: string; dateLabel: string; onClose: () => void; onAdded: () => void;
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
  const [searchVisible, setSearchVisible] = useState(false);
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
      const enrich = createMealCardLoader();
      // Show the newest cards first while older photos and recipes resolve.
      for (let i = 0; active && i < rows.length; i += 8) {
        const batch = await Promise.all(rows.slice(i, i + 8).map(async row => enrich(await readTrackerEntry(owner, row))));
        if (active) setFoods(previous => [...previous, ...batch]);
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

  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => { if (!addingRef.current) onClose(); }}>
    <View style={[styles.screen, { paddingTop: insets.top, backgroundColor: light ? '#FFFFFF' : '#0D0B09' }]}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.title, { color: ink }]}>Recent foods</Text>
          <Text style={{ color: secondary }}>{SLOT_LABELS[slot]} · {dateLabel}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={searchVisible ? 'Close recent foods search' : 'Search recent foods'}
          accessibilityState={{ expanded: searchVisible }} onPress={() => {
            setSearchVisible(value => !value);
            setSearchQuery('');
          }} disabled={!!adding} style={styles.searchButton}>
          <Ionicons name={searchVisible ? 'close' : 'search-outline'} size={21} color={ink} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close recent foods" onPress={onClose} disabled={!!adding} style={styles.close}>
          <Ionicons name="close" size={24} color={ink} />
        </TouchableOpacity>
      </View>
      {searchVisible && <View style={[styles.searchField, { backgroundColor: light ? '#F4F6F9' : '#1D1814', borderColor: light ? '#D9DEE7' : '#44352B' }]}>
        <Ionicons name="search-outline" size={18} color={secondary} />
        <TextInput autoFocus accessibilityLabel="Search recent foods by name or protein" value={searchQuery} onChangeText={setSearchQuery}
          placeholder="Search recent foods" placeholderTextColor={secondary} returnKeyType="search" style={[styles.searchInput, { color: ink }]} />
        {!!searchQuery && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear recent foods search" onPress={() => setSearchQuery('')} style={styles.searchClear}>
          <Ionicons name="close-circle" size={19} color={secondary} />
        </TouchableOpacity>}
      </View>}
      {!!addError && <Text accessibilityRole="alert" style={{ color: light ? '#A51D24' : '#FF9D9D', paddingHorizontal: 16 }}>{addError}</Text>}
      <FlatList data={visibleFoods} keyExtractor={entry => entry.id}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 16 }}
        renderItem={({ item }) => <LoggedMealCard {...mealCardDetails(item)}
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
  searchButton: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  searchField: { marginHorizontal: 16, marginBottom: 8, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, minHeight: 42, paddingVertical: 8, fontFamily: Typography.fontFamily, fontSize: Typography.body },
  searchClear: { width: 36, height: 40, justifyContent: 'center', alignItems: 'center' },
  close: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  retry: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 8 },
});
