import { InventoryHeader } from '@/components/InventoryHeader';
import { Typography } from '@/src/theme/typography';
import { HomeButton } from '@/components/HomeButton';
import { InventoryActionButton } from '@/components/InventoryActionButton';
import { inventoryCategoryAccent } from '@/src/theme/inventory';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * MyPantryScreen.tsx — SpiceStrong
 * Premium pantry inventory management.
 * - Items grouped by category with counts
 * - Editable quantities inline
 * - Swipe/tap: Move to Grocery / Edit / Delete
 * - Quick add with category picker
 * - Scan My Grocery CTA
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ProcessingRing } from '../../components/ProcessingRing';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  getPantryItems,
  movePantryToGrocery,
  updatePantryItem,
  categorizePantryItem,
  togglePantryItem,
  setPantrySelection,
  deletePantryItems,
  addPantryItem,
  removePantryItem,
  type PantryItem,
} from '../../services/pantryService';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Premium } from '@/src/theme/premium';
import { getIngredientImage } from '../../src/data/ingredientImages';
import { checkLimit, recordUsage, type LimitCheck } from '../../services/subscriptionService';
import PaywallModal from '../../components/PaywallModal';
import { getIngredientInfo } from '../../services/ingredientInfoService';
import { trackEvent } from '../../services/analyticsService';
import { getDietPreference, isNonVegIngredientName, type DietPreference } from '../../src/utils/dietPreference';
import { invokeAnthropicMessages } from '../../services/anthropicService';

const ORANGE = Premium.color.spice;
const ACCENT = Premium.color.creamMuted;
const ACCENT_BG = 'rgba(232,168,124,0.12)';
const ACCENT_BORDER = 'rgba(232,168,124,0.28)';
const SURFACE = Premium.color.surface;
const BORDER = Premium.color.line;

type Category = PantryItem['category'];
type DisplayCategory = Category | 'BEVERAGE';
const CATEGORY_ORDER: DisplayCategory[] = ['BEVERAGE', 'DAIRY', 'PROTEIN', 'VEGETABLE', 'FRUIT', 'GRAIN', 'CONDIMENT', 'SPICE', 'PANTRY'];
const CATEGORY_CONFIG: Record<DisplayCategory, { label: string; color: string }> = {
  BEVERAGE: { label: 'Beverages', color: ACCENT },
  PROTEIN: { label: 'Proteins', color: ACCENT },
  VEGETABLE: { label: 'Vegetables', color: ACCENT },
  FRUIT: { label: 'Fruits', color: ACCENT },
  DAIRY: { label: 'Dairy', color: ACCENT },
  GRAIN: { label: 'Grains', color: ACCENT },
  CONDIMENT: { label: 'Condiments', color: ACCENT },
  SPICE: { label: 'Spices', color: ACCENT },
  PANTRY: { label: 'Pantry', color: ACCENT },
};

export default function MyPantryScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    trackEvent('pantry_opened', { screen: 'MyPantryScreen' });
  }, []);

  const [dietPref, setDietPref] = useState<DietPreference | null>(null);
  useEffect(() => { getDietPreference().then(setDietPref); }, []);

  // Hard block: veg users cannot add non-vegetarian items. Returns true if blocked.
  const blockIfNonVeg = (name: string): boolean => {
    if (dietPref === 'veg' && isNonVegIngredientName(name)) {
      Alert.alert(
        '🟢 Vegetarian Mode',
        `"${name}" looks non-vegetarian, so it can't be added while your diet preference is set to Vegetarian.\n\nYou can change this in your profile.`,
        [{ text: 'OK' }],
      );
      return true;
    }
    return false;
  };

  const [items, setItems] = useState<PantryItem[]>([]);
  const [addName, setAddName] = useState('');
  const [addQty, setAddQty] = useState('');
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editQty, setEditQty] = useState('');
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const isSelecting = selectedItems.size > 0;

  // Nutrition IQ summary + ingredient info modals
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [infoVisible, setInfoVisible] = useState(false);
  const [infoText, setInfoText] = useState('');
  const [infoLoading, setInfoLoading] = useState(false);
  const [infoItemName, setInfoItemName] = useState('');
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [paywallCheck, setPaywallCheck] = useState<LimitCheck | null>(null);

  const handleNutritionIQ = async () => {
    if (items.length === 0) return;
    // Freemium limit check
    const limitResult = await checkLimit('nutrition_iq');
    if (!limitResult.allowed) { setPaywallCheck(limitResult); setPaywallVisible(true); return; }

    setSummaryVisible(true);
    setSummaryLoading(true);
    setSummaryText('');
    try {
      const itemList = items.map((i) => `${i.name} (${i.quantity})`).join(', ');
      const data = await invokeAnthropicMessages({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 600,
        messages: [{ role: 'user', content: `You are a brutally honest fitness nutritionist. Analyze this pantry using the Protein Source Quality framework. Be encouraging but direct — don't sugarcoat.

PROTEIN TIER SYSTEM:
- S-Tier (Supreme): chicken breast, turkey, tuna in water, whey isolate, egg whites, tilapia, cod
- A-Tier (Excellent): lean ground beef 93/7, shrimp/prawns, Greek yogurt, white fish, cottage cheese, tofu, tempeh, paneer
- B-Tier (Good): whole eggs, salmon, lean pork, lamb, edamame, lentils
- C-Tier (Average): protein bars, ground beef 80/20, beans, cheese, quinoa
- D-Tier (Low): peanut butter, nuts, sausage, bacon, granola
- F-Tier (Skip): hot dogs, fried chicken, nuggets, processed junk

Pantry items: ${itemList}

Give a report card (use emojis):
1. Protein Shelf Score (S/A/B/C/D) — classify their protein sources by tier. List each protein item with its tier.
2. Wholesome Score (A-F) — ratio of whole foods vs processed. Call out any junk food directly.
3. 75% Rule Check — is 75% of their protein from S/A/B tier sources? (Recommended for muscle synthesis)
4. Missing essentials — 2-3 specific S/A tier items to add
5. Quick win — one high-protein meal they can make RIGHT NOW with what they have

Keep it under 250 words. Be specific to THEIR items.` }],
      });
      setSummaryText(data.content?.[0]?.text || 'Could not generate summary.');
      await recordUsage('nutrition_iq');
    } catch (err) {
      console.error('[SpiceStrong] Nutrition IQ failed:', err);
      setSummaryText('Could not connect. Check your internet and try again.');
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleIngredientInfo = async (name: string) => {
    setInfoItemName(name);
    setInfoVisible(true);
    setInfoLoading(true);
    setInfoText('');
    try {
      const text = await getIngredientInfo(name);
      setInfoText(text);
    } catch {
      setInfoText('Could not load info. Please try again.');
    } finally {
      setInfoLoading(false);
    }
  };

  const loadItems = useCallback(async () => {
    const pantry = await getPantryItems();
    setItems(pantry);
    setSelectedItems(new Set(pantry.filter(item => item.checked).map(item => item.name)));
  }, []);

  useFocusEffect(useCallback(() => { loadItems(); }, [loadItems]));

  const openEditItem = (item: PantryItem) => {
    setEditingItem(item.name);
    setEditName(item.name);
    setEditQty(item.quantity);
  };

  const saveEditItem = async () => {
    const originalName = editingItem;
    const nextName = editName.trim().toLowerCase();
    if (!originalName || !nextName) return;
    if (blockIfNonVeg(nextName)) return;
    try {
      await updatePantryItem(originalName, nextName, editQty.trim() || 'some');
      await loadItems();
    } catch (error) {
      Alert.alert('Could not update item', error instanceof Error ? error.message : 'Please try again.');
      return;
    }
    setEditingItem(null);
  };

  // Auto-detect category from item name
  const detectCategory = categorizePantryItem;

  const handleAdd = async () => {
    const name = addName.trim().toLowerCase();
    if (!name) return;
    if (blockIfNonVeg(name)) return;
    const category = detectCategory(name);
    await addPantryItem({ name, category, quantity: addQty.trim() || 'some' });
    setAddName('');
    setAddQty('');
    loadItems();
  };

  const toggleSelect = async (name: string) => {
    await togglePantryItem(name);
    await loadItems();
  };
  const handleDeleteSelected = () => {
    Alert.alert('Delete selected items?', 'Remove these items from your pantry?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await deletePantryItems([...selectedItems]); await loadItems();
      } },
    ]);
  };
  const handleMoveSelectedToGrocery = async () => {
    await movePantryToGrocery([...selectedItems]);
    await loadItems();
    Alert.alert('Moved', 'Selected items moved to your shopping list.');
  };

  // Display groups do not change the saved inventory category.
  const displayCategory = (item: PantryItem): DisplayCategory => {
    if (/\b(water|tea|coffee|juice)\b/i.test(item.name)) return 'BEVERAGE';
    if (/\b(paneer|yogurt|yoghurt|milk|butter|cream|cheese|curd|ghee)\b/i.test(item.name)) return 'DAIRY';
    return item.category;
  };

  // Group by category
  const grouped = CATEGORY_ORDER.reduce<Record<string, PantryItem[]>>((acc, cat) => {
    const catItems = items.filter((i) => displayCategory(i) === cat);
    if (catItems.length > 0) acc[cat] = catItems;
    return acc;
  }, {});

  return (
    <KeyboardAvoidingView style={[styles.container, { paddingTop: insets.top }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <InventoryHeader>

        <View style={[styles.tabs, { flex: 0 }]} accessibilityRole="tablist">
          <TouchableOpacity style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: false }}
            onPress={() => router.navigate('/screens/GroceryListScreen')}>
            <Text style={styles.tabText}>Shopping List</Text>
          </TouchableOpacity>
          <View style={[styles.tab, styles.activeTab]} accessibilityRole="tab" accessibilityState={{ selected: true }}>
            <Text style={[styles.tabText, styles.activeTabText]}>Pantry</Text>
          </View>
        </View>
      </InventoryHeader>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.scroll, { paddingBottom: isSelecting ? 24 : insets.bottom + 24 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <InventoryActionButton kind="nutrition" disabled={items.length === 0} onPress={handleNutritionIQ} />
      <InventoryActionButton kind="receipt"
        onPress={() => router.push({ pathname: '/screens/ScanFridgeScreen', params: { mode: 'receipt' } })} />
      {/* Quick add — at top */}
      <View style={styles.addTopBar}>
        <Text style={styles.addTitle}>Add your pantry item</Text>
        <View style={styles.addRow}>
          <TextInput
            style={styles.addNameInput}
            value={addName}
            onChangeText={setAddName}
            placeholder="Item name" accessibilityLabel="Pantry item name"
            placeholderTextColor={themeColor(Premium.color.muted)}
            returnKeyType="done"
            onSubmitEditing={handleAdd}
          />
          <TextInput
            style={styles.addQtyInput}
            value={addQty}
            onChangeText={setAddQty}
            placeholder="Qty" accessibilityLabel="Quantity and unit"
            placeholderTextColor={themeColor(Premium.color.muted)}
            returnKeyType="done"
            onSubmitEditing={handleAdd}
          />
          <TouchableOpacity style={[styles.addBtn, !addName.trim() && { opacity: 0.5 }]} disabled={!addName.trim()} accessibilityLabel="Add pantry item" accessibilityRole="button" onPress={handleAdd} activeOpacity={0.8}>
            <Ionicons name="add" size={28} color={themeColor(Premium.color.cream)} />
          </TouchableOpacity>
        </View>

      </View>

        {/* Empty state */}
        {items.length === 0 && (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyEmoji}>🛒</Text>
            <Text style={styles.emptyTitle}>Pantry is empty</Text>
            <Text style={styles.emptySub}>Add your pantry items above to get started.</Text>
          </View>
        )}

        {/* Grouped items */}
        {Object.entries(grouped).map(([cat, catItems]) => {
          const config = CATEGORY_CONFIG[cat as DisplayCategory];
          const allSelected = catItems.every((i) => selectedItems.has(i.name));
          const toggleAll = async () => {
            await setPantrySelection(catItems.map(item => item.name), !allSelected);
            await loadItems();
          };
          return (
            <View key={cat} style={styles.catSection}>
              <TouchableOpacity style={[styles.catHeader, { borderLeftWidth: 4, borderLeftColor: inventoryCategoryAccent(cat) }]} onPress={toggleAll} activeOpacity={0.7}
                accessibilityRole="checkbox" accessibilityLabel={'Select all ' + config.label}
                accessibilityState={{ checked: allSelected ? true : catItems.some(item => selectedItems.has(item.name)) ? 'mixed' : false }}>
                <View style={[styles.selectBox, allSelected && styles.selectBoxOn]}>
                  {allSelected && <Ionicons name="checkmark" size={19} color={themeColor(Premium.color.cream)} />}
                </View>
                <Text style={styles.catLabel}>{config.label}</Text>
              </TouchableOpacity>
              {catItems.map((item) => {
                const isSelected = selectedItems.has(item.name);
                return (
                <View
                  key={item.name}
                  style={[styles.itemCard, isSelected && styles.itemCardSelected]}
                >
                  <TouchableOpacity style={styles.itemIcon} onPress={() => handleIngredientInfo(item.name)} activeOpacity={0.7}>
                    {getIngredientImage(item.name) ? (
                      <Image source={getIngredientImage(item.name)} style={styles.ingredientImage} resizeMode="contain" />
                    ) : <Ionicons name="nutrition-outline" size={28} color={themeColor(ACCENT)} />}
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.itemLeft} onPress={() => openEditItem(item)} activeOpacity={0.7}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    {item.state && item.state !== 'raw' && (
                      <View style={styles.itemStateBadge}>
                        <Text style={styles.itemStateText}>{item.state}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel={'Select ' + item.name} accessibilityState={{ checked: isSelected }} hitSlop={10} style={[styles.selectBox, styles.itemSelectBox, isSelected && styles.selectBoxOn]} onPress={() => toggleSelect(item.name)} activeOpacity={0.7}>
                    {isSelected && <Ionicons name="checkmark" size={19} color={themeColor(Premium.color.cream)} />}
                  </TouchableOpacity>
                </View>
                );
              })}
            </View>
          );
        })}



      </ScrollView>

      {isSelecting && (
        <View style={[styles.selectionBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Text style={styles.selectionCount}>{selectedItems.size} selected</Text>
          <View style={styles.selectionButtons}>
            <TouchableOpacity style={styles.selectionAction} onPress={handleMoveSelectedToGrocery} activeOpacity={0.75}
              accessibilityRole="button" accessibilityLabel="Move selected items to Grocery">
              <Ionicons name="cart-outline" size={22} color={themeColor(Premium.color.cream)} />
              <Text style={styles.selectionActionText}>Move to Grocery</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.selectionAction, styles.selectionActionDanger]} onPress={handleDeleteSelected} activeOpacity={0.75}
              accessibilityRole="button" accessibilityLabel="Delete selected pantry items">
              <Ionicons name="trash-outline" size={22} color={themeColor(Premium.color.creamMuted)} />
              <Text style={[styles.selectionActionText, styles.selectionActionDangerText]}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Nutrition IQ Summary Modal */}
      <Modal visible={summaryVisible} transparent animationType="slide" onRequestClose={() => setSummaryVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>🧠 Nutrition IQ</Text>
              <TouchableOpacity onPress={() => setSummaryVisible(false)} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            {summaryLoading ? (
              <View style={styles.modalLoading}>
                <ProcessingRing label="Analysing your pantry…" expectedMs={8000} size={72} />
              </View>
            ) : (
              <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
                <Text style={styles.modalBody}>{summaryText}</Text>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Ingredient Info Modal */}
      <Modal visible={infoVisible} transparent animationType="slide" onRequestClose={() => setInfoVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>💡 {infoItemName}</Text>
              <TouchableOpacity onPress={() => setInfoVisible(false)} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            {infoLoading ? (
              <View style={styles.modalLoading}>
                <ProcessingRing label={`Looking up ${infoItemName}…`} expectedMs={5000} size={72} />
              </View>
            ) : (
              <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
                <Text style={styles.modalBody}>{infoText}</Text>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Edit Item Modal */}
      <Modal visible={!!editingItem} transparent animationType="slide" onRequestClose={() => setEditingItem(null)}>
        <View style={[styles.modalOverlay, styles.editModalOverlay]}>
          <View style={[styles.modalCard, styles.editModalCard]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Pantry Item</Text>
              <TouchableOpacity onPress={() => setEditingItem(null)} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                <Text style={styles.modalClose}>×</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.editModalBody}>
              <TextInput
                style={styles.editInput}
                value={editName}
                onChangeText={setEditName}
                autoFocus
                placeholder="Item name"
                placeholderTextColor={themeColor(Premium.color.muted)}
              />
              <TextInput
                style={styles.editInput}
                value={editQty}
                onChangeText={setEditQty}
                placeholder="Quantity"
                placeholderTextColor={themeColor(Premium.color.muted)}
              />
              <View style={styles.itemActions}>
                <TouchableOpacity accessibilityRole="button" style={styles.itemActionBtn} onPress={async () => { const name = editingItem; if (!name) return; setEditingItem(null); void handleIngredientInfo(name); }}><Text style={styles.itemActionText}>📚 Learn</Text></TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={styles.itemActionBtn} onPress={async () => { if (!editingItem) return; await movePantryToGrocery([editingItem]); setEditingItem(null); await loadItems(); }}><Text style={styles.itemActionText}>🛒 Shopping</Text></TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={styles.itemActionBtn} onPress={async () => { if (!editingItem) return; await removePantryItem(editingItem); setEditingItem(null); await loadItems(); }}><Text style={styles.itemActionText}>🗑️ Delete</Text></TouchableOpacity>
              </View>
              <View style={styles.editActions}>
                <TouchableOpacity style={styles.editCancelBtn} onPress={() => setEditingItem(null)} activeOpacity={0.8}>
                  <Text style={styles.editCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.editSaveBtn} onPress={saveEditItem} activeOpacity={0.8}>
                  <Text style={styles.editSaveText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <PaywallModal visible={paywallVisible} onClose={() => setPaywallVisible(false)} limitCheck={paywallCheck} onUpgrade={() => { setPaywallVisible(false); /* TODO: IAP */ }} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  itemActions: { flexDirection: 'row', gap: 8 },
  itemActionBtn: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: Premium.color.lineStrong, backgroundColor: Premium.color.surface },
  itemActionText: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontSize: 13, fontWeight: '700' },
  editQtyInput: { fontFamily: Typography.fontFamily,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: Premium.color.cream,
    fontSize: 13,
    fontWeight: '600',
    width: 80,
    textAlign: 'center',
    borderWidth: 1,
    borderColor: ORANGE,
  },

  // Add footer

  editQtyRow: { flexDirection: 'row', alignItems: 'center' },

  itemStateBadge: {
    backgroundColor: 'rgba(143,58,31,0.15)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignSelf: 'flex-start',
    marginTop: 2,
  },

  itemHint: { fontFamily: Typography.fontFamily, fontSize: 10, color: 'rgba(255,255,255,0.28)', marginTop: 2 },

  selectionBar: { flexShrink: 0, paddingHorizontal: 20, paddingTop: 12, gap: 10, backgroundColor: Premium.color.ink, borderTopWidth: 1, borderTopColor: BORDER },
  selectionButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  catHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, gap: 10, backgroundColor: Premium.color.surface2, borderBottomWidth: 1, borderBottomColor: BORDER },
  catSection: { marginBottom: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: SURFACE },

  // Category sections



  emptySub: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: Premium.color.creamMuted, textAlign: 'center' },
  emptyTitle: { fontFamily: Typography.fontFamily, fontSize: 22, fontWeight: '700', color: Premium.color.cream },
  emptyEmoji: { fontSize: 64 },

  emptyWrap: { alignItems: 'center', paddingTop: 60, gap: 10 },

  tabs: { flex: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', borderRadius: 6, borderWidth: 1, borderColor: BORDER, padding: 3, backgroundColor: SURFACE },
  tab: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 7, borderRadius: 6 },
  activeTab: { backgroundColor: ORANGE },
  tabText: { fontFamily: Typography.fontFamily, color: Premium.color.creamMuted, fontSize: 19, lineHeight: 24, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  activeTabText: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontWeight: '700' },
  addTitle: { fontFamily: Typography.fontFamily, color: Premium.color.creamMuted, fontSize: Typography.body, fontWeight: '700', marginBottom: 12 },
  ingredientImage: { width: 36, height: 42 },
  container: { flex: 1, backgroundColor: Premium.color.ink },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 22, gap: 12 },
  backBtn: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  back: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 30, color: Premium.color.cream, fontWeight: '700' },
  headerTitle: { fontSize: Typography.cardTitle, fontWeight: '700', color: Premium.color.cream, fontFamily: Typography.fontFamily },
  scanBtn: {
    backgroundColor: 'rgba(143,58,31,0.15)',
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.35)',
  },
  scanBtnText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600', color: ACCENT },

  addTopBar: { padding: 16, borderWidth: 1, borderColor: BORDER, borderRadius: 6, backgroundColor: SURFACE, marginBottom: 18 },
  scroll: { paddingHorizontal: 20, paddingTop: 10 },
  catLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '600', color: Premium.color.cream, flex: 1, textAlign: 'center', paddingRight: 28 },
  selectionCount: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '700', color: Premium.color.creamMuted },
  selectionAction: {
    flexGrow: 1,
    flexBasis: 180,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    backgroundColor: ORANGE,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: ORANGE,
  },
  selectionActionText: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', color: Premium.color.cream, flexShrink: 1, textAlign: 'center' },
  selectionActionDanger: {
    flexBasis: 110,
    backgroundColor: SURFACE,
    borderColor: ACCENT_BORDER,
  },
  selectionActionDangerText: { color: Premium.color.creamMuted },
  selectionCancel: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600', color: Premium.color.creamMuted },

  // Select checkbox
  selectBox: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: Premium.color.lineStrong, alignItems: 'center', justifyContent: 'center' },
  selectBoxOn: { backgroundColor: ORANGE, borderColor: ORANGE },
  selectCheck: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontSize: 13, fontWeight: '700' },
  itemSelectBox: { marginLeft: 10 },

  // Item cards — ingredient checklist style
  itemCardSelected: {
    borderColor: ORANGE,
    backgroundColor: Premium.color.surface2,
  },
  itemCard: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 6, paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: BORDER, backgroundColor: SURFACE },
  itemIcon: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  itemIconText: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle },
  itemLeft: { flex: 1 },
  itemName: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '500', color: Premium.color.cream, marginBottom: 2, textTransform: 'capitalize' },
  itemStateText: { fontFamily: Typography.fontFamily, fontSize: 10, fontWeight: '700', color: ACCENT, textTransform: 'uppercase' },
  itemQty: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', color: ACCENT, marginLeft: 8, maxWidth: 100, textAlign: 'right' },

  // Add footer
  addFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(13,11,9,0.92)',
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  addNameInput: { fontFamily: Typography.fontFamily, flex: 1, minWidth: 0, backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 10, paddingVertical: 12, color: Premium.color.cream, fontSize: Typography.body },
  addQtyInput: { fontFamily: Typography.fontFamily, width: 70, backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 8, paddingVertical: 12, color: Premium.color.cream, fontSize: Typography.body, textAlign: 'center' },
  addBtn: { width: 48, minHeight: 48, backgroundColor: ORANGE, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  addBtnText: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontSize: 22, fontWeight: '600' },
  addCatScroll: { maxHeight: 34 },
  addCatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginRight: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  addCatEmoji: { fontSize: 12 },
  addCatText: { fontFamily: Typography.fontFamily, fontSize: 10, fontWeight: '700', color: Premium.color.creamMuted },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Premium.color.ink,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    maxHeight: '75%',
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  modalTitle: { fontSize: Typography.cardTitle, fontWeight: '700', color: Premium.color.cream, fontFamily: Typography.fontFamily },
  modalClose: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, color: Premium.color.creamMuted, fontWeight: '600' },
  modalLoading: { alignItems: 'center', paddingVertical: 50, gap: 16 },
  modalLoadingText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: Premium.color.creamMuted },
  modalScroll: { paddingHorizontal: 20, paddingTop: 16 },
  modalBody: { fontFamily: Typography.fontFamily, fontSize: 15, color: Premium.color.cream, lineHeight: 24 },
  editModalBody: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 24, gap: 12 },
  editModalOverlay: {
    justifyContent: 'flex-start',
    paddingTop: 88,
    paddingHorizontal: 16,
  },
  editModalCard: {
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    paddingBottom: 0,
    maxHeight: undefined,
  },
  editInput: { fontFamily: Typography.fontFamily,
    backgroundColor: SURFACE,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: Premium.color.cream,
    fontSize: 15,
  },
  editActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  editCancelBtn: {
    flex: 1,
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  editSaveBtn: {
    flex: 1,
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: ORANGE,
  },
  editCancelText: { fontFamily: Typography.fontFamily, color: Premium.color.creamMuted, fontSize: Typography.label, fontWeight: '700' },
  editSaveText: { fontFamily: Typography.fontFamily, color: Premium.color.cream, fontSize: Typography.label, fontWeight: '700' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
