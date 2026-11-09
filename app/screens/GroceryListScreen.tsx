import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * GroceryListScreen.tsx — SpiceStrong
 * Premium grocery shopping list.
 * - Items with checkboxes (tap to mark bought)
 * - Grouped by category
 * - Move back to pantry
 * - Share list
 * - Pantry items auto-subtracted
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
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Premium } from '@/src/theme/premium';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  getGroceryList,
  getInventoryCategory,
  setGrocerySelection,
  moveGroceryToPantry,
  updateGroceryItem,
  saveGroceryList,
  addToGroceryList,
  removeFromGroceryList,
  toggleGroceryItem,
  type GroceryItem,
} from '../../services/pantryService';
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
const PLAYFAIR = Platform.select({ ios: 'PlayfairDisplay_700Bold', android: 'serif', default: 'serif' });

export default function GroceryListScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    trackEvent('grocery_opened', { screen: 'GroceryListScreen' });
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

  const [items, setItems] = useState<GroceryItem[]>([]);
  const [addName, setAddName] = useState('');
  const [addQty, setAddQty] = useState('');

  // Smart Summary + ingredient info modals
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [infoVisible, setInfoVisible] = useState(false);
  const [infoText, setInfoText] = useState('');
  const [infoLoading, setInfoLoading] = useState(false);
  const [infoItemName, setInfoItemName] = useState('');
  const [editingItemName, setEditingItemName] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editQty, setEditQty] = useState('');
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [paywallCheck, setPaywallCheck] = useState<LimitCheck | null>(null);

  const handleSmartSummary = async () => {
    if (items.length === 0) return;
    const limitResult = await checkLimit('nutrition_iq');
    if (!limitResult.allowed) { setPaywallCheck(limitResult); setPaywallVisible(true); return; }

    setSummaryVisible(true);
    setSummaryLoading(true);
    setSummaryText('');
    try {
      const toBuy = items.filter((i) => !i.checked).map((i) => `${i.name} (${i.quantity})`).join(', ');
      const done = items.filter((i) => i.checked).map((i) => `${i.name} (${i.quantity})`).join(', ');
      const data = await invokeAnthropicMessages({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 600,
        messages: [{ role: 'user', content: `You are a brutally honest fitness shopping advisor. Analyze this grocery list using the Protein Source Quality framework. Be direct — call out bad choices.

PROTEIN TIER SYSTEM:
- S-Tier (Supreme): chicken breast, turkey, tuna in water, whey isolate, egg whites, tilapia, cod
- A-Tier (Excellent): lean ground beef 93/7, shrimp/prawns, Greek yogurt, white fish, cottage cheese, tofu, tempeh, paneer
- B-Tier (Good): whole eggs, salmon, lean pork, lamb, edamame, lentils
- C-Tier (Average): protein bars, ground beef 80/20, beans, cheese, quinoa
- D-Tier (Low): peanut butter, nuts, sausage, bacon, granola
- F-Tier (Skip): hot dogs, fried chicken, nuggets, processed junk

To buy: ${toBuy || 'nothing'}
Already bought: ${done || 'nothing'}

Give a shopping report card (use emojis):
1. Protein Score — classify each protein item by tier (S/A/B/C/D/F). Are they buying S/A tier sources?
2. Smart Picks — 2-3 best items on their list for fitness goals, with WHY
3. Red Flags — any junk food, processed items, or calorie-inefficient choices? Call them out.
4. Missing — 2-3 specific S/A tier items to add to the list
5. Budget tip — how to get more protein per dollar from their current list

Keep it under 250 words. Be specific to THEIR items.` }],
      });
      setSummaryText(data.content?.[0]?.text || 'Could not generate summary.');
      recordUsage('nutrition_iq');
    } catch (err) {
      console.error('[SpiceStrong] Smart Summary failed:', err);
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
    setItems(await getGroceryList());
  }, []);

  useFocusEffect(useCallback(() => { loadItems(); }, [loadItems]));

  const handleToggle = async (name: string) => {
    await toggleGroceryItem(name);
    loadItems();
  };

  const openEditItem = (item: GroceryItem) => {
    setEditingItemName(item.name);
    setEditName(item.name);
    setEditQty(item.quantity);
  };

  const saveEditItem = async () => {
    const originalName = editingItemName;
    const nextName = editName.trim();
    if (!originalName || !nextName) return;
    if (blockIfNonVeg(nextName)) return;
    await updateGroceryItem(originalName, nextName, editQty.trim() || '1');
    await loadItems();
    setEditingItemName(null);
  };

  const handleAdd = async () => {
    const name = addName.trim();
    if (!name) return;
    if (blockIfNonVeg(name)) return;
    await addToGroceryList({ name, quantity: addQty.trim() || '1' });
    setAddName('');
    setAddQty('');
    loadItems();
  };

  const handleShare = async () => {
    const unchecked = items.filter((i) => !i.checked);
    const checked = items.filter((i) => i.checked);
    let text = '🛒 Grocery List\n\n';
    if (unchecked.length > 0) {
      text += 'To Buy:\n';
      unchecked.forEach((i) => { text += `  ☐ ${i.quantity} ${i.name}\n`; });
    }
    if (checked.length > 0) {
      text += '\nDone:\n';
      checked.forEach((i) => { text += `  ✓ ${i.quantity} ${i.name}\n`; });
    }
    text += '\nPowered by SpiceStrong 💪';
    await Share.share({ message: text });
  };

  const handleClearChecked = () => {
    Alert.alert('Clear Checked Items', 'Remove all checked items from the list?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          const remaining = items.filter((i) => !i.checked);
          await saveGroceryList(remaining);
          setItems(remaining);
        },
      },
    ]);
  };

  const uncheckedItems = items.filter((i) => !i.checked);
  const checkedItems = items.filter((i) => i.checked);
  const shoppingGroups = uncheckedItems.reduce<Record<string, GroceryItem[]>>((groups, item) => {
    const category = getInventoryCategory(item.name);
    (groups[category] ??= []).push(item);
    return groups;
  }, {});

  return (
    <KeyboardAvoidingView style={[styles.container, { paddingTop: insets.top }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={26} color={themeColor(Premium.color.cream)} />
        </TouchableOpacity>
        <View style={styles.tabs} accessibilityRole="tablist">
          <View style={[styles.tab, styles.activeTab]} accessibilityRole="tab" accessibilityState={{ selected: true }}>
            <Text style={[styles.tabText, styles.activeTabText]}>Shopping List</Text>
          </View>
          <TouchableOpacity style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: false }} onPress={() => router.navigate('/screens/MyPantryScreen')}>
            <Text style={styles.tabText}>Pantry</Text>
          </TouchableOpacity>
        </View>
      </View>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: 24 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {/* Quick add — at top */}
      <View style={styles.addTopBar}>
        <Text style={styles.addTitle}>Add your shopping item</Text>
        <View style={styles.addRow}>
          <TextInput
            style={styles.addNameInput}
            value={addName}
            onChangeText={setAddName}
            placeholder="Item name" accessibilityLabel="Shopping item name"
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
          <TouchableOpacity style={[styles.addBtn, !addName.trim() && { opacity: 0.5 }]} disabled={!addName.trim()} accessibilityRole="button" accessibilityLabel="Add shopping item" onPress={handleAdd} activeOpacity={0.8}>
            <Ionicons name="add" size={28} color={themeColor(Premium.color.cream)} />
          </TouchableOpacity>
        </View>
      </View>
      <TouchableOpacity style={styles.shareAction} onPress={handleShare} accessibilityRole="button" accessibilityLabel="Share shopping list">
        <Ionicons name="share-outline" size={20} color={themeColor(ACCENT)} /><Text style={styles.shareBtnText}>Share list</Text>
      </TouchableOpacity>
        {/* Empty state */}
        {items.length === 0 && (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyEmoji}>🛒</Text>
            <Text style={styles.emptyTitle}>Nothing to buy</Text>
            <Text style={styles.emptySub}>Add items above or add ingredients from a recipe.</Text>
          </View>
        )}

        {/* Unchecked items */}
        {Object.entries(shoppingGroups).sort(([a], [b]) => a.localeCompare(b)).map(([category, categoryItems]) => (
          <View key={category} style={styles.section}>
            <TouchableOpacity style={styles.doneHeader} accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel={'Mark all ' + category + ' bought'}
              onPress={async () => { await setGrocerySelection(categoryItems.map(item => item.name), true); await loadItems(); }}>
              <View style={styles.checkbox} />
              <Text style={styles.sectionLabel}>{category}</Text>
            </TouchableOpacity>
            {categoryItems.map((item) => (
              <View
                key={item.name}
                style={styles.itemCard}
              >
                <TouchableOpacity style={styles.itemIcon} onPress={() => handleIngredientInfo(item.name)} activeOpacity={0.7}>
                  {getIngredientImage(item.name) ? <Image source={getIngredientImage(item.name)} style={styles.ingredientImage} resizeMode="contain" /> : <Ionicons name="nutrition-outline" size={28} color={themeColor(ACCENT)} />}
                </TouchableOpacity>
                <TouchableOpacity style={styles.itemContent} onPress={() => openEditItem(item)} activeOpacity={0.7}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  {item.fromRecipe && <Text style={styles.itemRecipe}>{item.fromRecipe}</Text>}
                </TouchableOpacity>
                <TouchableOpacity onPress={() => openEditItem(item)} activeOpacity={0.7}>
                  <Text style={styles.itemQty}>{item.quantity}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel={'Mark ' + item.name + ' bought'} hitSlop={10} style={styles.checkbox} onPress={() => handleToggle(item.name)} activeOpacity={0.7}>
                  <View style={styles.checkboxInner} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ))}

        {/* Checked items */}
        {checkedItems.length > 0 && (
          <View style={styles.section}>
            <View style={styles.doneHeader}>
              <Text style={styles.sectionLabelDone}>Bought · {checkedItems.length}</Text>
              <TouchableOpacity onPress={handleClearChecked} activeOpacity={0.7}>
                <Text style={styles.clearBtn}>Clear all</Text>
              </TouchableOpacity>
            </View>
            {checkedItems.map((item) => (
              <View
                key={item.name}
                style={[styles.itemCard, styles.itemCardDone]}
              >
                <TouchableOpacity style={[styles.itemIcon, { opacity: 0.4 }]} onPress={() => handleIngredientInfo(item.name)} activeOpacity={0.7}>
                  {getIngredientImage(item.name) ? <Image source={getIngredientImage(item.name)} style={styles.ingredientImage} resizeMode="contain" /> : <Ionicons name="nutrition-outline" size={28} color={themeColor(ACCENT)} />}
                </TouchableOpacity>
                <TouchableOpacity style={styles.itemContent} onPress={() => openEditItem(item)} activeOpacity={0.7}>
                  <Text style={[styles.itemName, styles.itemNameDone]}>{item.name}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => openEditItem(item)} activeOpacity={0.7}>
                  <Text style={[styles.itemQty, styles.itemQtyDone]}>{item.quantity}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: true }} accessibilityLabel={'Mark ' + item.name + ' to buy'} hitSlop={10} style={[styles.checkbox, styles.checkboxDone]} onPress={() => handleToggle(item.name)} activeOpacity={0.7}>
                  <Ionicons name="checkmark" size={19} color={themeColor(Premium.color.cream)} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      {/* Smart Summary button */}
      {items.length > 0 && (
        <TouchableOpacity style={styles.smartSummaryBtn} onPress={handleSmartSummary} activeOpacity={0.8}>
          <Text style={styles.smartSummaryEmoji}>🧠</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.smartSummaryTitle}>Nutrition IQ</Text>
            <Text style={styles.smartSummarySub}>Tap for a health check of your shopping list</Text>
          </View>
          <Text style={styles.smartSummaryArrow}>›</Text>
        </TouchableOpacity>
      )}


      </ScrollView>

      {/* Bottom action bar */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 16 }]}>
        <TouchableOpacity
          style={styles.moveToPantryBtn}
          onPress={async () => {
            const checked = items.filter((i) => i.checked);
            if (checked.length === 0) {
              Alert.alert('No items selected', 'Check items you\'ve bought to move them to your pantry.');
              return;
            }
            await moveGroceryToPantry(checked.map(item => item.name));
            loadItems();
            Alert.alert('Moved! 📦', `${checked.length} item${checked.length > 1 ? 's' : ''} moved to your pantry.`);
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.moveToPantryText}>Move bought to Pantry</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.deleteCheckedBtn}
          onPress={() => {
            const checked = items.filter((i) => i.checked);
            if (checked.length === 0) {
              Alert.alert('No items checked', 'Check items to delete them.');
              return;
            }
            Alert.alert('Delete Checked', `Remove ${checked.length} checked item${checked.length > 1 ? 's' : ''}?`, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  const remaining = items.filter((i) => !i.checked);
                  await saveGroceryList(remaining);
                  setItems(remaining);
                },
              },
            ]);
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.deleteCheckedText}>🗑</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.orderBtn}
          onPress={() => router.push('/screens/OrderGroceryScreen')}
          activeOpacity={0.8}
        >
          <Text style={styles.orderBtnText}>🛍 Order</Text>
        </TouchableOpacity>
      </View>

      {/* Smart Summary Modal */}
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
                <ProcessingRing label="Analysing your shopping list…" expectedMs={8000} size={72} />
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
      <Modal visible={!!editingItemName} transparent animationType="slide" onRequestClose={() => setEditingItemName(null)}>
        <View style={[styles.modalOverlay, styles.editModalOverlay]}>
          <View style={[styles.modalCard, styles.editModalCard]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Grocery Item</Text>
              <TouchableOpacity onPress={() => setEditingItemName(null)} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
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
                <TouchableOpacity accessibilityRole="button" style={styles.itemActionBtn} onPress={async () => { const name = editingItemName; if (!name) return; setEditingItemName(null); void handleIngredientInfo(name); }}><Text style={styles.itemActionText}>Learn</Text></TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={styles.itemActionBtn} onPress={async () => { if (!editingItemName) return; await moveGroceryToPantry([editingItemName]); setEditingItemName(null); await loadItems(); }}><Text style={styles.itemActionText}>Pantry</Text></TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={styles.itemActionBtn} onPress={async () => { if (!editingItemName) return; await removeFromGroceryList(editingItemName); setEditingItemName(null); await loadItems(); }}><Text style={styles.itemActionText}>Delete</Text></TouchableOpacity>
              </View>
              <View style={styles.editActions}>
                <TouchableOpacity style={styles.editCancelBtn} onPress={() => setEditingItemName(null)} activeOpacity={0.8}>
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
  itemActionBtn: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: Premium.color.lineStrong, backgroundColor: Premium.color.surface },
  itemActionText: { color: Premium.color.cream, fontSize: 13, fontWeight: '700' },
  shareAction: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 8, padding: 12, marginBottom: 8 },

  ingredientImage: { width: 36, height: 42 },



  addTitle: { color: Premium.color.creamMuted, fontSize: 16, fontWeight: '700', marginBottom: 12 },

  activeTabText: { color: Premium.color.cream, fontWeight: '700' },

  tabText: { color: Premium.color.creamMuted, fontSize: 15, fontWeight: '500' },

  activeTab: { backgroundColor: ORANGE },

  tab: { flex: 1, minHeight: 42, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6, borderRadius: 11 },

  tabs: { flex: 1, flexDirection: 'row', borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 3, backgroundColor: SURFACE },

  container: { flex: 1, backgroundColor: Premium.color.ink },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 22, gap: 12 },
  backBtn: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  back: { fontSize: 28, lineHeight: 30, color: Premium.color.cream, fontWeight: '900' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: Premium.color.cream, fontFamily: PLAYFAIR },
  shareBtn: {
    backgroundColor: ACCENT_BG,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
  },
  shareBtnText: { fontSize: 13, fontWeight: '700', color: ACCENT },

  addTopBar: { padding: 16, borderWidth: 1, borderColor: BORDER, borderRadius: 16, backgroundColor: SURFACE, marginBottom: 18 },
  scroll: { paddingHorizontal: 20, paddingTop: 10 },
  emptyWrap: { alignItems: 'center', paddingTop: 60, gap: 10 },
  emptyEmoji: { fontSize: 64 },
  emptyTitle: { fontSize: 22, fontWeight: '700', color: Premium.color.cream },
  emptySub: { fontSize: 14, color: Premium.color.creamMuted, textAlign: 'center' },
  section: { marginBottom: 18, borderRadius: 24, overflow: 'hidden', backgroundColor: SURFACE },
  sectionLabel: { flex: 1, fontSize: 20, fontWeight: '700', color: Premium.color.cream, textAlign: 'center' },
  doneHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 20, gap: 12, backgroundColor: Premium.color.surface2, borderBottomWidth: 1, borderBottomColor: BORDER },
  sectionLabelDone: { fontSize: 20, fontWeight: '700', color: Premium.color.cream },
  clearBtn: { fontSize: 13, fontWeight: '600', color: ACCENT },
  itemCard: { flexDirection: 'row', alignItems: 'center', minHeight: 70, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: BORDER, backgroundColor: SURFACE },
  itemCardDone: {
    backgroundColor: 'rgba(248,241,232,0.04)',
    borderColor: 'rgba(248,241,232,0.08)',
  },
  checkbox: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: Premium.color.lineStrong, alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
  checkboxInner: {},
  checkboxDone: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  checkboxCheck: { color: Premium.color.cream, fontSize: 14, fontWeight: '800' },
  itemIcon: { width: 38, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  itemIconText: { fontSize: 18 },
  itemContent: { flex: 1 },
  itemName: { fontSize: 16, fontWeight: '500', color: Premium.color.cream, marginBottom: 2, textTransform: 'capitalize' },
  itemNameDone: { color: Premium.color.muted, textDecorationLine: 'line-through' },
  itemRecipe: { fontSize: 11, color: Premium.color.creamMuted, marginTop: 2 },
  itemHint: { fontSize: 10, color: 'rgba(255,255,255,0.26)', marginTop: 2 },
  itemQty: { fontSize: 14, fontWeight: '700', color: ACCENT, marginLeft: 8, maxWidth: 100, textAlign: 'right' },

  // Add footer
  itemQtyDone: { color: Premium.color.muted },
  bottomBar: { backgroundColor: Premium.color.ink, borderTopWidth: 1, borderTopColor: BORDER, paddingHorizontal: 16, paddingTop: 12, flexDirection: 'row', gap: 10 },
  moveToPantryBtn: {
    flex: 2,
    backgroundColor: ACCENT_BG,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ACCENT_BORDER,
  },
  moveToPantryText: { fontSize: 13, fontWeight: '700', color: ACCENT },
  deleteCheckedBtn: {
    width: 46,
    backgroundColor: 'rgba(248,241,232,0.08)',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.14)',
  },
  deleteCheckedText: { fontSize: 18 },
  orderBtn: {
    flex: 1,
    backgroundColor: ORANGE,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  orderBtnText: { fontSize: 14, fontWeight: '800', color: Premium.color.cream },

  addRow: { flexDirection: 'row', gap: 8 },
  addNameInput: { flex: 1, minWidth: 0, backgroundColor: SURFACE, borderRadius: 12, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 10, paddingVertical: 12, color: Premium.color.cream, fontSize: 16 },
  addQtyInput: { width: 70, backgroundColor: SURFACE, borderRadius: 12, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 8, paddingVertical: 12, color: Premium.color.cream, fontSize: 16, textAlign: 'center' },
  addBtn: { width: 48, minHeight: 48, backgroundColor: ORANGE, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  addBtnText: { color: Premium.color.cream, fontSize: 22, fontWeight: '700' },

  // Smart Summary button
  smartSummaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    backgroundColor: ACCENT_BG,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: ACCENT_BORDER,
    gap: 12,
  },
  smartSummaryEmoji: { fontSize: 28 },
  smartSummaryTitle: { fontSize: 15, fontWeight: '800', color: ACCENT },
  smartSummarySub: { fontSize: 11, color: Premium.color.creamMuted, marginTop: 1 },
  smartSummaryArrow: { fontSize: 24, color: 'rgba(232,168,124,0.50)', fontWeight: '300' },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Premium.color.ink,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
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
  modalTitle: { fontSize: 18, fontWeight: '800', color: Premium.color.cream, fontFamily: PLAYFAIR },
  modalClose: { fontSize: 18, color: Premium.color.creamMuted, fontWeight: '600' },
  modalLoading: { alignItems: 'center', paddingVertical: 50, gap: 16 },
  modalLoadingText: { fontSize: 14, color: Premium.color.creamMuted },
  modalScroll: { paddingHorizontal: 20, paddingTop: 16 },
  modalBody: { fontSize: 15, color: Premium.color.cream, lineHeight: 24 },
  editModalBody: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 24, gap: 12 },
  editModalOverlay: {
    justifyContent: 'flex-start',
    paddingTop: 88,
    paddingHorizontal: 16,
  },
  editModalCard: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    paddingBottom: 0,
    maxHeight: undefined,
  },
  editInput: {
    backgroundColor: SURFACE,
    borderRadius: 12,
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
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  editSaveBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: ORANGE,
  },
  editCancelText: { color: Premium.color.creamMuted, fontSize: 14, fontWeight: '700' },
  editSaveText: { color: Premium.color.cream, fontSize: 14, fontWeight: '800' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
