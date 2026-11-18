import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeButton } from '@/components/HomeButton';
import { accountPreferences } from '@/services/accountData';
import { getGroceryList, type GroceryItem } from '@/services/pantryService';
import { findNearbyGroceryStores, type NearbyGroceryStore } from '@/services/nearbyGroceryStoresService';
import { searchGroceryPrices, type GroceryPriceSearchResult } from '@/services/groceryPriceSearchService';
import { Premium } from '@/src/theme/premium';
import { useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';

const SAVED_STORES_KEY = 'spicestrong_smart_shopping_stores_v1';
type Store = NearbyGroceryStore & { selected: boolean };
type TripItem = GroceryPriceSearchResult & { name: string; quantity: string };
type SavedStoreChoice = { id: string; name: string; source: 'manual' | 'nearby'; selected: boolean };

function canonicalProductName(name: string): string {
  return name.replace(/\bgreat\s+valley\b/gi, 'Great Value');
}

function formatQuantity(item: TripItem): string {
  const quantity = item.quantity.trim();
  const packageSize = item.packageSize.trim();
  const hasUnit = (value: string) => /\b(lb|lbs|pound|pounds|oz|ounce|ounces|g|kg|ml|l|fl oz|ct|count|pack|package|bag|bottle|jar|can|carton|dozen|doz|loaf|box|bunch|piece|each)\b/i.test(value);
  if (hasUnit(quantity)) return quantity;
  if (hasUnit(packageSize)) return packageSize;

  const count = quantity || '1';
  const name = item.name.toLocaleLowerCase();
  if (/\b(egg|eggs)\b/.test(name)) return `${count} dozen`;
  if (/\b(tortilla|tortillas|wrap|wraps|bread|coffee|powder)\b/.test(name)) return `${count} pack`;
  if (/\b(chicken|beef|pork|salmon|fish|prawn|shrimp|tomato|tomatoes|onion|onions|potato|potatoes|produce)\b/.test(name)) return `${count} lb`;
  if (/\b(milk|juice|drink)\b/.test(name)) return `${count} bottle`;
  return `${count} package`;
}

function parseSavedStores(raw: string | null): SavedStoreChoice[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const entries = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { stores?: unknown }).stores)
        ? (parsed as { stores: unknown[] }).stores
        : [];
    return entries.flatMap((entry: any): SavedStoreChoice[] => {
      if (typeof entry === 'string' && entry.trim()) {
        return [{ id: entry, name: entry, source: entry.startsWith('custom:') ? 'manual' : 'nearby', selected: true }];
      }
      if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string') return [];
      const source = entry.source === 'manual' || entry.id.startsWith('custom:') ? 'manual' : 'nearby';
      return [{ id: entry.id, name: entry.name, source, selected: typeof entry.selected === 'boolean' ? entry.selected : true }];
    });
  } catch {
    return [];
  }
}

function restoreSavedStore(store: SavedStoreChoice): Store {
  return {
    ...store,
    address: store.source === 'manual' ? 'Added by you' : 'Saved store · refresh location for nearby branch',
    latitude: 0,
    longitude: 0,
    distanceMiles: 0,
  };
}

function recommendStore(itemName: string, quantity: string, stores: Store[]): TripItem {
  const name = canonicalProductName(itemName).toLowerCase();
  const match = (pattern: RegExp) => stores.find(store => pattern.test(store.name));
  const warehouse = match(/\b(costco|sam'?s club|bj'?s wholesale|warehouse)\b/i);
  const walmart = match(/\bwalmart\b/i);
  const indianMarket = match(/\b(indian|india|patel|apna|desi|south asian|bazaar)\b/i);
  const supermarket = stores.find(store => store.id !== indianMarket?.id && /\b(qfc|fred meyer|kroger|safeway|albertsons|whole foods|trader joe|grocery|market)\b/i.test(store.name));
  let store: Store | undefined;
  let reason: string;

  if (/\bgreat\s+value\b/.test(name)) {
    store = walmart;
    reason = walmart
      ? 'Great Value is Walmart’s store brand; compare the selected Walmart listing.'
      : 'Great Value is Walmart’s store brand. Add Walmart to check this item.';
  } else if (/\bfairlife\b/.test(name)) {
    store = walmart ?? supermarket ?? stores[0];
    reason = 'Branded dairy is a better fit for a large retailer; local stock can vary.';
  } else if (/\b(coriander|garam masala|turmeric|fenugreek|hing|asafoetida|amchur|urad|toor dal|chana dal|paneer|atta|basmati|curry leaves|karela|bitter gourd|bhindi|okra|drumstick|idli|dosa|sambar|poha|methi|mustard seed|jaggery|tamarind|rava|semolina)\b/.test(name)) {
    store = indianMarket ?? supermarket ?? stores[0];
    reason = 'Specialty ingredients are often easier to find at an Indian grocery.';
  } else if (/\b(tomato|tomatoes|onion|onions|chicken|egg|eggs|beef|pork|fish|salmon|shrimp|potato|potatoes)\b/.test(name)) {
    store = warehouse ?? supermarket ?? walmart ?? stores[0];
    reason = warehouse ? 'A warehouse store can be a good bulk-value fit; package size varies.' : 'Compare fresh-food value at the selected store; pack sizes and prices vary.';
  } else if (/\b(rice|flour|oats|oil|beans|lentils|sugar|coffee|nuts|frozen)\b/.test(name)) {
    store = warehouse ?? indianMarket ?? walmart ?? supermarket ?? stores[0];
    reason = warehouse ? 'Pantry staples can be a good bulk-value fit; choose the package size you need.' : 'Compare pantry-item value at this selected store.';
  } else {
    store = supermarket ?? walmart ?? stores[0];
    reason = 'General grocery item; check local availability and package size.';
  }

  // Every item gets a practical suggestion, while the note makes clear this
  // is a store-type fit rather than a live inventory or price comparison.
  if (/\bgreat\s+value\b/.test(name) && !walmart) {
    return { itemName, name: canonicalProductName(itemName), quantity, storeId: 'walmart-required', storeName: 'Walmart needed', productName: canonicalProductName(itemName), packageSize: '', price: null, currency: 'USD', priceStatus: 'unavailable', reason, sourceTitle: null, sourceUrl: null };
  }
  const chosen = store ?? stores[0];
  if (!chosen) return { itemName, name: itemName, quantity, storeId: 'unassigned', storeName: 'Choose a store', productName: itemName, packageSize: '', price: null, currency: 'USD', priceStatus: 'unavailable', reason: 'Select at least one store to get a suggestion.', sourceTitle: null, sourceUrl: null };
  return { itemName, name: itemName, quantity, storeId: chosen.id, storeName: chosen.name, productName: itemName, packageSize: '', price: null, currency: 'USD', priceStatus: 'unavailable', reason, sourceTitle: null, sourceUrl: null };
}

function formatPrice(item: TripItem): string {
  if (item.price === null) return 'Unavailable';
  const amount = item.currency.toUpperCase() === 'USD' ? `$${item.price.toFixed(2)}` : `${item.currency.toUpperCase()} ${item.price.toFixed(2)}`;
  return amount;
}

export default function OrderGroceryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(baseStyles);
  const themeColor = useAppThemeColor();
  const [items, setItems] = useState<GroceryItem[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [customStore, setCustomStore] = useState('');
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [loadingStores, setLoadingStores] = useState(false);
  const [loadingSavedStores, setLoadingSavedStores] = useState(true);
  const [locationReady, setLocationReady] = useState(false);
  const [locationMessage, setLocationMessage] = useState('Share your location to find nearby grocery stores. Your coordinates are used for this search only.');
  const [trip, setTrip] = useState<TripItem[] | null>(null);
  const [tripSearchMessage, setTripSearchMessage] = useState('');
  const [searchingPrices, setSearchingPrices] = useState(false);
  const [saving, setSaving] = useState(false);
  const scrollRef = React.useRef<ScrollView>(null);
  const searchPulse = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (!searchingPrices) {
      searchPulse.setValue(0.94);
      return;
    }
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(searchPulse, { toValue: 1.04, duration: 700, useNativeDriver: true }),
      Animated.timing(searchPulse, { toValue: 0.94, duration: 700, useNativeDriver: true }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [searchingPrices, searchPulse]);

  const refreshItems = useCallback(async () => setItems(await getGroceryList()), []);
  useFocusEffect(useCallback(() => { void refreshItems(); }, [refreshItems]));

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoadingSavedStores(true);
    accountPreferences.getItem(SAVED_STORES_KEY).then(raw => {
      if (active) setStores(parseSavedStores(raw).map(restoreSavedStore));
    }).catch(() => {
      // The user can still refresh nearby stores or add stores manually.
    }).finally(() => {
      if (active) setLoadingSavedStores(false);
    });
    return () => { active = false; };
  }, []));

  const selectedStores = useMemo(() => stores.filter(store => store.selected), [stores]);
  const pendingItems = useMemo(() => items.filter(item => !item.checked), [items]);
  const tripGroups = useMemo(() => {
    const groups = new Map<string, { storeId: string; storeName: string; items: TripItem[] }>();
    trip?.forEach(item => {
      const group = groups.get(item.storeId) ?? { storeId: item.storeId, storeName: item.storeName, items: [] };
      group.items.push(item);
      groups.set(item.storeId, group);
    });
    return [...groups.values()];
  }, [trip]);

  const saveSelectedStores = async (next: Store[]) => {
    setStores(next);
    setSaving(true);
    try {
      // Keep the full list so unchecking a store changes only its selection,
      // not whether its name is remembered for the next visit.
      const savedStores = next.map(({ id, name, source, selected }) => ({ id, name, source, selected }));
      await accountPreferences.setItem(SAVED_STORES_KEY, JSON.stringify(savedStores));
    }
    catch { Alert.alert('Could not save stores', 'Please try again.'); }
    finally { setSaving(false); }
  };

  const requestLocation = async () => {
    setLoadingLocation(true);
    setLocationMessage('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setLocationReady(false);
        setLocationMessage('Location access is off. Enable it in Settings to search nearby stores.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocationReady(true);
      setLoadingStores(true);
      const found = await findNearbyGroceryStores(position.coords.latitude, position.coords.longitude, 25);
      const savedRaw = await accountPreferences.getItem(SAVED_STORES_KEY);
      const savedStores = parseSavedStores(savedRaw);
      const nearbyIds = new Set(found.map(store => store.id));
      const nearby = found.map(store => ({ ...store, selected: savedStores.find(saved => saved.id === store.id)?.selected ?? false }));
      const savedManual = savedStores.filter(saved => !nearbyIds.has(saved.id))
        .map(saved => ({ id: saved.id, name: saved.name, address: 'Added by you', latitude: 0, longitude: 0, distanceMiles: 0, source: 'manual' as const, selected: saved.selected }));
      setStores([...nearby, ...savedManual]);
      setLocationMessage(found.length ? `${found.length} nearby stores within 25 miles.` : 'No nearby stores were found. You can add a store by name.');
    } catch (error) {
      setLocationReady(true);
      setLocationMessage(error instanceof Error ? error.message : 'Nearby store search is unavailable right now. Add a store by name instead.');
    } finally {
      setLoadingLocation(false);
      setLoadingStores(false);
    }
  };

  const toggleStore = (id: string) => {
    void saveSelectedStores(stores.map(store => store.id === id ? { ...store, selected: !store.selected } : store));
  };

  const removeStore = (id: string) => {
    void saveSelectedStores(stores.filter(store => store.id !== id));
  };

  const addStore = () => {
    const name = customStore.trim();
    if (!name) return;
    const id = `custom:${name.toLocaleLowerCase()}`;
    if (stores.some(store => store.id === id)) {
      void saveSelectedStores(stores.map(store => store.id === id ? { ...store, selected: true } : store));
      setCustomStore('');
      return;
    }
    const store: Store = { id, name, address: 'Added by you', latitude: 0, longitude: 0, distanceMiles: 0, selected: true, source: 'manual' };
    void saveSelectedStores([...stores, store]);
    setCustomStore('');
  };

  const planTrip = async () => {
    if (!locationReady || selectedStores.length === 0 || pendingItems.length === 0) return;
    setSearchingPrices(true);
    setTrip(null);
    setTripSearchMessage('Searching selected stores for online prices…');
    try {
      const searched = await searchGroceryPrices({
        items: pendingItems.map(({ name, quantity }) => ({ name: canonicalProductName(name), quantity })),
        stores: selectedStores.map(({ id, name, address }) => ({ id, name, address })),
      });
      const byItem = new Map(searched.map(result => [result.itemName.toLocaleLowerCase(), result]));
      const recommendations = pendingItems.map(({ name: originalName, quantity }) => {
        const name = canonicalProductName(originalName);
        const result = byItem.get(name.toLocaleLowerCase());
        if (!result || result.priceStatus === 'unavailable') return recommendStore(name, quantity, selectedStores);
        return { ...result, name, quantity };
      });
      setTrip(recommendations);
      setTripSearchMessage('All prices are estimates based on available retailer listings and may vary by branch or date.');
    } catch (error) {
      setTrip(pendingItems.map(({ name, quantity }) => recommendStore(name, quantity, selectedStores)));
      const detail = error instanceof Error ? error.message : 'Unknown search error';
      setTripSearchMessage(`Price research failed: ${detail} Store suggestions are shown without researched prices.`);
    } finally {
      setSearchingPrices(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
      <View style={{ paddingTop: insets.top, flex: 1 }}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={24} color={themeColor(Premium.color.cream)} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Smart Shopping</Text>
        <HomeButton />
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.savingsCard}>
          <View style={styles.savingsIcon}><Ionicons name="pricetag-outline" size={22} color={themeColor(Premium.color.spice)} /></View>
          <View style={styles.flex}>
            <Text style={styles.savingsTitle}>Smart store suggestions</Text>
            <Text style={styles.bodyText}>Search selected stores for online prices, then suggest where each item may fit best. Prices and stock can vary by branch.</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>1. Find stores near you</Text>
        <TouchableOpacity accessibilityRole="button" onPress={requestLocation} disabled={loadingLocation || loadingSavedStores} style={styles.locationButton}>
          {loadingLocation || loadingSavedStores ? <ActivityIndicator color={themeColor(Premium.color.cream)} /> : <Ionicons name="location-outline" size={20} color={themeColor(Premium.color.cream)} />}
          <Text style={styles.locationButtonText}>{loadingSavedStores ? 'Loading saved stores…' : locationReady ? 'Refresh nearby stores' : 'Use my current location'}</Text>
        </TouchableOpacity>
        {!!locationMessage && <Text style={styles.helperText}>{locationMessage}</Text>}

        {(locationReady || stores.length > 0) && <>
          <Text style={styles.sectionTitle}>2. Choose stores you shop at</Text>
          <Text style={styles.bodyText}>{locationReady
            ? 'Select one or more nearby stores. Your choices will be saved for next time.'
            : 'Your saved stores are restored. Refresh your location to confirm nearby branches and enable trip planning.'}</Text>
          {loadingStores && <View style={styles.loadingRow}><ActivityIndicator color={themeColor(Premium.color.spice)} /><Text style={styles.helperText}>Searching nearby…</Text></View>}
          {stores.map(store => <View key={store.id} style={styles.storeRow}>
            <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: store.selected }} onPress={() => toggleStore(store.id)} style={styles.storeRowMain}>
              <Ionicons name={store.selected ? 'checkbox' : 'square-outline'} size={23} color={themeColor(store.selected ? Premium.color.spice : Premium.color.muted)} />
              <View style={styles.flex}>
                <Text style={styles.storeName}>{store.name}</Text>
                <Text style={styles.helperText}>{store.address}{store.source === 'manual' ? '' : ` · ${store.distanceMiles.toFixed(1)} mi`}</Text>
              </View>
            </TouchableOpacity>
            {store.source === 'manual' && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${store.name}`} hitSlop={8} onPress={() => removeStore(store.id)} style={styles.deleteStoreButton}>
              <Ionicons name="trash-outline" size={17} color={themeColor(Premium.color.muted)} />
            </TouchableOpacity>}
          </View>)}
          <View style={styles.addStoreRow}>
          <TextInput value={customStore} onChangeText={setCustomStore} placeholder="Add another store" placeholderTextColor={themeColor(Premium.color.muted)} style={styles.storeInput} returnKeyType="done" onSubmitEditing={addStore} onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250)} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add store" disabled={!customStore.trim()} onPress={addStore} style={[styles.addButton, !customStore.trim() && styles.disabled]}><Ionicons name="add" size={22} color={themeColor(Premium.color.cream)} /></TouchableOpacity>
          </View>
        </>}

        {trip && <View style={styles.tripCard}>
          <Text style={styles.estimatedPricesTitle}>Estimated prices</Text>
          <Text style={styles.priceNotice}>{tripSearchMessage} Online prices can differ by branch.</Text>
          <View style={styles.tableHeaderRow}>
            <Text style={styles.tableHeaderItem}>Item</Text>
            <Text style={styles.tableHeaderQuantity}>Quantity</Text>
            <Text style={styles.tableHeaderPrice}>Price</Text>
          </View>
          {tripGroups.map((group, groupIndex) => <View key={group.storeId} style={styles.tripGroup}>
            <View style={[styles.storeHeader, { backgroundColor: themeColor(STORE_HEADER_COLORS[groupIndex % STORE_HEADER_COLORS.length]) }]}>
              <Text style={styles.storeHeaderText}>{group.storeName}</Text>
            </View>
            {group.items.map((item, index) => <View key={`${item.name}-${index}`} style={styles.tripItem}>
              <Text style={styles.tripItemName} numberOfLines={2}>{item.name}</Text>
              <Text style={styles.tripQuantity} numberOfLines={2}>{formatQuantity(item)}</Text>
              <Text style={styles.priceText}>{formatPrice(item)}</Text>
            </View>)}
          </View>)}
        </View>}

        <TouchableOpacity accessibilityRole="button" disabled={!locationReady || selectedStores.length === 0 || pendingItems.length === 0 || saving || searchingPrices} onPress={() => { void planTrip(); }} style={[styles.planButton, (!locationReady || selectedStores.length === 0 || pendingItems.length === 0 || saving || searchingPrices) && styles.disabled]}>
          {searchingPrices ? <ActivityIndicator color={themeColor(Premium.color.cream)} /> : <Text style={styles.planButtonText}>{trip ? 'Refresh trip preview' : 'Plan My Shopping Trip'}</Text>}
        </TouchableOpacity>
        {!locationReady && <Text style={styles.helperText}>Share your location to enable trip planning.</Text>}
        {locationReady && selectedStores.length === 0 && <Text style={styles.helperText}>Choose at least one store to enable trip planning.</Text>}
        {locationReady && selectedStores.length > 0 && pendingItems.length === 0 && <Text style={styles.helperText}>Add unchecked items to your grocery list to plan a trip.</Text>}
        <Text style={styles.disclaimer}>Prices are research-based estimates from online listings. Actual prices and availability can vary by store and date.</Text>
      </ScrollView>
      <Modal visible={searchingPrices} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
        <View style={styles.searchOverlay}>
          <View style={styles.searchModal}>
            <Animated.View style={[styles.searchIcon, { transform: [{ scale: searchPulse }] }]}>
              <Ionicons name="search" size={27} color={themeColor(Premium.color.cream)} />
            </Animated.View>
            <Text style={styles.searchTitle}>Researching grocery prices</Text>
            <Text style={styles.searchDescription}>SpiceStrong is searching your selected stores, matching items to package sizes, and comparing available prices.</Text>
            <View style={styles.searchProgressRow}><ActivityIndicator color={themeColor(Premium.color.spice)} /><Text style={styles.searchProgressText}>This may take a little while.</Text></View>
          </View>
        </View>
      </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Premium.color.ink },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, color: Premium.color.cream, fontSize: 20, fontWeight: '700' },
  content: { padding: 18, gap: 12 },
  savingsCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: Premium.color.surface, borderRadius: 18, borderWidth: 1, borderColor: Premium.color.line, padding: 16, marginBottom: 10 },
  savingsIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Premium.color.spice + '22' },
  flex: { flex: 1 },
  savingsTitle: { color: Premium.color.cream, fontSize: 17, fontWeight: '700', marginBottom: 4 },
  bodyText: { color: Premium.color.muted, fontSize: 14, lineHeight: 20 },
  sectionTitle: { color: Premium.color.cream, fontSize: 17, fontWeight: '700', marginTop: 8 },
  locationButton: { minHeight: 50, borderRadius: 14, backgroundColor: Premium.color.spice, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  locationButtonText: { color: Premium.color.cream, fontSize: 15, fontWeight: '700' },
  helperText: { color: Premium.color.muted, fontSize: 13, lineHeight: 18 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  storeRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 12, paddingRight: 8, paddingVertical: 8, borderRadius: 13, backgroundColor: Premium.color.surface, borderWidth: 1, borderColor: Premium.color.line },
  storeRowMain: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  deleteStoreButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17 },
  storeName: { color: Premium.color.cream, fontSize: 15, fontWeight: '600' },
  addStoreRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  storeInput: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: Premium.color.line, color: Premium.color.cream, paddingHorizontal: 14, backgroundColor: Premium.color.surface, fontSize: 14 },
  addButton: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Premium.color.spice },
  disabled: { opacity: 0.45 },
  planButton: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: Premium.color.spice, marginTop: 6 },
  planButtonText: { color: Premium.color.cream, fontSize: 16, fontWeight: '700' },
  disclaimer: { color: Premium.color.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  tripCard: { marginTop: 12, padding: 14, gap: 10, borderRadius: 16, backgroundColor: Premium.color.surface, borderWidth: 1, borderColor: Premium.color.line },
  estimatedPricesTitle: { color: Premium.color.cream, fontSize: 22, fontWeight: '800', marginBottom: 2 },
  priceNotice: { color: Premium.color.cream, fontSize: 13, lineHeight: 18, padding: 11, backgroundColor: Premium.color.ink, borderRadius: 10 },
  tripGroup: { gap: 8, paddingTop: 8 },
  storeHeader: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  storeHeaderText: { color: Premium.color.cream, fontSize: 15, fontWeight: '700' },
  tableHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2, paddingTop: 5, paddingBottom: 2 },
  tableHeaderItem: { flex: 1.2, color: Premium.color.muted, fontSize: 12, fontWeight: '700' },
  tableHeaderQuantity: { flex: 1, color: Premium.color.muted, fontSize: 12, fontWeight: '700' },
  tableHeaderPrice: { width: 72, color: Premium.color.muted, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  tripItem: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Premium.color.line, paddingTop: 8 },
  tripItemName: { flex: 1.2, color: Premium.color.cream, fontSize: 13, fontWeight: '600' },
  tripQuantity: { flex: 1, color: Premium.color.muted, fontSize: 12 },
  priceText: { width: 72, color: Premium.color.brass, fontSize: 13, fontWeight: '700', textAlign: 'right' },
  searchOverlay: { flex: 1, backgroundColor: 'rgba(8, 7, 6, 0.76)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  searchModal: { width: '100%', maxWidth: 380, borderRadius: 24, borderWidth: 1, borderColor: Premium.color.line, backgroundColor: Premium.color.surface, alignItems: 'center', padding: 24, gap: 12 },
  searchIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: Premium.color.spice, justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
  searchTitle: { color: Premium.color.cream, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  searchDescription: { color: Premium.color.muted, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  searchProgressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  searchProgressText: { color: Premium.color.brass, fontSize: 13, fontWeight: '600' },
});

const STORE_HEADER_COLORS = [Premium.color.spice, Premium.color.herb, Premium.color.brass, '#526D8A'];
