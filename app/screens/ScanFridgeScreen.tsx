import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * ScanFridgeScreen.tsx — SpiceStrong
 * Multi-step "Scan My Grocery" flow:
 *   Step 1: Photo capture (up to 4 photos)
 *   Step 2: AI identification (loading)
 *   Step 3: Ingredient review + edit
 *   Step 4: Navigate to FridgeRecipeResultsScreen
 */

import React, { useEffect, useRef, useState } from 'react';
import { CameraView, useCameraPermissions } from 'expo-camera';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Dimensions,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { accountPreferences } from '@/services/accountData';
import {
  identifyIngredients,
  scanReceiptOrList,
  DEFAULT_PANTRY_STAPLES,
  type ScannedIngredient,
  type IngredientCategory,
} from '../../services/fridgeScanService';
import { addScannedPantryItems, addPantryItemsBatch, addToGroceryList } from '../../services/pantryService';
import { trackEvent } from '../../services/analyticsService';
import { logScreenView } from '../../services/firebaseAnalytics';
import { getDietPreference, isNonVegIngredientName, type DietPreference } from '../../src/utils/dietPreference';
import { PremiumScreen } from '../../components/PremiumScreen';
import { HomeButton } from '../../components/HomeButton';
import { ProcessingRing } from '../../components/ProcessingRing';

const ORANGE = '#8F3A1F';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';
const MAX_PHOTOS = 4;

const CATEGORY_ORDER: IngredientCategory[] = ['PROTEIN', 'VEGETABLE', 'FRUIT', 'DAIRY', 'GRAIN', 'CONDIMENT', 'SPICE', 'PANTRY'];
const CATEGORY_LABELS: Record<IngredientCategory, string> = {
  PROTEIN: '💪 Proteins',
  VEGETABLE: '🥬 Vegetables',
  FRUIT: '🍎 Fruits',
  DAIRY: '🥛 Dairy',
  GRAIN: '🌾 Grains',
  CONDIMENT: '🫙 Condiments',
  SPICE: '🧂 Spices',
  PANTRY: '🥫 Pantry',
};

type Step = 'capture' | 'scanning' | 'review';

export default function ScanFridgeScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string }>();

  // mode: 'receipt' = scan grocery receipt → add to pantry
  //        'list' = scan shopping list image → add to grocery list
  //        default = original fridge scan flow
  const scanMode = (params.mode === 'receipt' || params.mode === 'list') ? params.mode : 'fridge';

  const modeConfig = {
    fridge: { title: 'Scan My Grocery', stepTitle: 'Scan your groceries or pantry', stepHint: 'Up to 4 photos — grocery bags, fridge, pantry shelves', scanningText: 'Scanning your ingredients...', doneBtn: 'Find Recipes' },
    receipt: { title: 'Scan Receipt', stepTitle: 'Photograph your grocery receipt', stepHint: 'Take a clear photo of the receipt — we\'ll extract food items', scanningText: 'Reading your receipt...', doneBtn: 'Add to Pantry' },
    list: { title: 'Scan Shopping List', stepTitle: 'Photograph your shopping list', stepHint: 'Handwritten note, printed list, SMS screenshot, or any list image', scanningText: 'Reading your list...', doneBtn: 'Add to Shopping List' },
  }[scanMode];

  const [step, setStep] = useState<Step>('capture');
  const [receiptCameraOpen, setReceiptCameraOpen] = useState(scanMode === 'receipt');
  const [receiptCameraReady, setReceiptCameraReady] = useState(false);
  const [receiptCameraKey, setReceiptCameraKey] = useState(0);
  const [capturingReceipt, setCapturingReceipt] = useState(false);
  const [receiptGalleryOpen, setReceiptGalleryOpen] = useState(false);
  const [receiptCameraError, setReceiptCameraError] = useState<string | null>(null);
  const photoOperationRef = useRef(false);
  const receiptCamera = useRef<CameraView>(null);
  const [receiptPermission, requestReceiptPermission, getReceiptPermission] = useCameraPermissions();
  const askedReceiptPermission = useRef(false);
  useEffect(() => {
    if (scanMode !== 'receipt' || askedReceiptPermission.current) return;
    askedReceiptPermission.current = true;
    void requestReceiptPermission().catch(() => setReceiptCameraError('Could not request camera access. You can still upload a receipt photo.'));
  }, [scanMode, requestReceiptPermission]);
  useEffect(() => {
    if (scanMode !== 'receipt') return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void getReceiptPermission().catch(() => {});
    });
    return () => subscription.remove();
  }, [scanMode, getReceiptPermission]);
  const [photos, setPhotos] = useState<{ uri: string; base64: string }[]>([]);
  const [ingredients, setIngredients] = useState<ScannedIngredient[]>([]);
  const [pantryChecked, setPantryChecked] = useState<Set<string>>(
    new Set(DEFAULT_PANTRY_STAPLES.map((s) => s.name))
  );
  const [addingName, setAddingName] = useState('');
  const [addingCategory, setAddingCategory] = useState<IngredientCategory>('VEGETABLE');

  const [dietPref, setDietPref] = useState<DietPreference | null>(null);
  useEffect(() => { logScreenView('ScanFridgeScreen'); }, []);
  useEffect(() => { getDietPreference().then(setDietPref); }, []);

  // ── Photo capture ──
  const takePhoto = async (useCamera: boolean) => {
    if (photoOperationRef.current) return;
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('Max Photos', `You can take up to ${MAX_PHOTOS} photos.`);
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: scanMode === 'receipt' ? 0.8 : 0.5,
      base64: true,
      allowsEditing: false,
    };
    photoOperationRef.current = true;
    try {
      let result: ImagePicker.ImagePickerResult;
      if (useCamera) {
        if (scanMode === 'receipt') {
          setReceiptCameraReady(false);
          setReceiptCameraError(null);
          setReceiptCameraKey(key => key + 1);
          setReceiptCameraOpen(true);
          if (!receiptPermission?.granted && receiptPermission?.canAskAgain !== false) await requestReceiptPermission();
          return;
        }
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { Alert.alert('Permission needed', 'Camera access required.'); return; }
        result = await ImagePicker.launchCameraAsync(opts);
      } else {
        if (scanMode === 'receipt') { setReceiptGalleryOpen(true); setReceiptCameraReady(false); setReceiptCameraKey(key => key + 1); }
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { Alert.alert('Permission needed', 'Gallery access required.'); return; }
        result = await ImagePicker.launchImageLibraryAsync(opts);
      }
      if (!result.canceled && result.assets?.[0]?.uri) {
        const asset = result.assets[0];
        setPhotos((prev) => [...prev, { uri: asset.uri, base64: asset.base64 ?? '' }]);
        setReceiptCameraOpen(false);
      }
    } catch {
      Alert.alert('Could not open photos', 'Please try again or use another capture option.');
    } finally {
      photoOperationRef.current = false;
      setReceiptGalleryOpen(false);
    }
  };

  const captureReceipt = async () => {
    if (photoOperationRef.current || !receiptCameraReady || !receiptCamera.current) return;
    photoOperationRef.current = true;
    setCapturingReceipt(true);
    try {
      const photo = await receiptCamera.current.takePictureAsync({ quality: 0.8, base64: true });
      if (photo?.uri) {
        setPhotos(previous => [...previous, { uri: photo.uri, base64: photo.base64 ?? '' }]);
        setReceiptCameraOpen(false);
      }
    } catch { Alert.alert('Could not capture receipt', 'Please try again.'); }
    finally { photoOperationRef.current = false; setCapturingReceipt(false); }
  };

  const removePhoto = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  // ── AI scan ──
  const startScan = async () => {
    setStep('scanning');
    trackEvent('scan_fridge', { screen: 'ScanFridgeScreen', metadata: { scanMode } });
    try {
      const photoData = photos.map((p) => ({ base64: p.base64, uri: p.uri }));
      const results = scanMode === 'fridge'
        ? await identifyIngredients(photoData)
        : await scanReceiptOrList(photoData, scanMode);

      // Receipt/list mode: skip review, go straight to confirmation
      if (scanMode === 'receipt' || scanMode === 'list') {
        // Vegetarian mode: drop any non-veg items before adding to pantry/list
        let filtered = results;
        let removedNonVeg = 0;
        if (dietPref === 'veg') {
          filtered = results.filter((i) => !isNonVegIngredientName(i.name));
          removedNonVeg = results.length - filtered.length;
        }
        if (filtered.length === 0) {
          const reason = removedNonVeg > 0
            ? `All ${removedNonVeg} detected item${removedNonVeg !== 1 ? 's' : ''} looked non-vegetarian and were skipped (Vegetarian mode is on).`
            : 'Could not identify any items from the image. Try a clearer photo.';
          Alert.alert('No Items Added', reason);
          setStep('capture');
          return;
        }
        const itemList = filtered.slice(0, 8).map((i) => `• ${i.name} (${i.quantity})`).join('\n');
        const moreText = filtered.length > 8 ? `\n...and ${filtered.length - 8} more` : '';
        const skippedNote = removedNonVeg > 0
          ? `\n\n🟢 ${removedNonVeg} non-vegetarian item${removedNonVeg !== 1 ? 's' : ''} skipped (Vegetarian mode).`
          : '';
        const target = scanMode === 'receipt' ? 'pantry' : 'shopping list';
        Alert.alert(
          `Found ${filtered.length} Item${filtered.length !== 1 ? 's' : ''}`,
          `These items will be added to your ${target}:\n\n${itemList}${moreText}${skippedNote}`,
          [
            { text: 'Cancel', style: 'cancel', onPress: () => setStep('capture') },
            {
              text: `Add ${filtered.length} Item${filtered.length !== 1 ? 's' : ''}`,
              onPress: async () => {
                if (scanMode === 'receipt') {
                  await addPantryItemsBatch(filtered.map((i) => ({
                    name: i.name,
                    category: i.category,
                    quantity: i.quantity,
                    state: i.state,
                  })));
                } else {
                  for (const ing of filtered) {
                    await addToGroceryList({ name: ing.name, quantity: ing.quantity });
                  }
                }
                Alert.alert('Done!', `${filtered.length} item${filtered.length !== 1 ? 's' : ''} added to your ${target}.`, [
                  { text: 'OK', onPress: () => router.back() },
                ]);
              },
            },
          ],
        );
        return;
      }

      // Fridge mode: show review screen as before
      setIngredients(results);
      setStep('review');
    } catch (err: any) {
      console.error(`[SpiceStrong] ${scanMode} scan error:`, err);
      const friendly = scanMode === 'receipt'
        ? 'We had trouble reading that receipt. Try taking a clearer photo with good lighting and make sure the text is visible.'
        : scanMode === 'list'
        ? 'We had trouble reading that list. Try holding the camera steady, make sure the writing is visible, and use good lighting.'
        : 'We had trouble identifying the items. Try a clearer photo with good lighting.';
      Alert.alert('Let\'s Try Again', friendly, [
        { text: 'OK', onPress: () => setStep('capture') },
      ]);
    }
  };

  // ── Ingredient editing ──
  const removeIngredient = (name: string) => {
    setIngredients((prev) => prev.filter((i) => i.name !== name));
  };

  const addIngredient = () => {
    const name = addingName.trim().toLowerCase();
    if (!name) return;
    if (ingredients.some((i) => i.name === name)) {
      Alert.alert('Already added', `"${name}" is already in the list.`);
      return;
    }
    setIngredients((prev) => [...prev, {
      name,
      category: addingCategory,
      state: 'raw',
      quantity: 'some',
      confidence: 'high',
    }]);
    setAddingName('');
  };

  const togglePantry = (name: string) => {
    setPantryChecked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // ── Save items ──
  const handleDone = async () => {
    if (scanMode === 'list') {
      // Confirm before adding to shopping list
      Alert.alert(
        'Add to Shopping List',
        `${ingredients.length} item${ingredients.length !== 1 ? 's' : ''} will be added to your shopping list.\n\n${ingredients.slice(0, 5).map((i) => `• ${i.name} (${i.quantity})`).join('\n')}${ingredients.length > 5 ? `\n...and ${ingredients.length - 5} more` : ''}`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: `Add ${ingredients.length} Items`,
            onPress: async () => {
              for (const ing of ingredients) {
                await addToGroceryList({ name: ing.name, quantity: ing.quantity });
              }
              Alert.alert('Added!', `${ingredients.length} item${ingredients.length !== 1 ? 's' : ''} added to your shopping list.`, [
                { text: 'OK', onPress: () => router.back() },
              ]);
            },
          },
        ],
      );
      return;
    } else if (scanMode === 'receipt') {
      // Confirm before adding to pantry
      Alert.alert(
        'Add to Pantry',
        `${ingredients.length} item${ingredients.length !== 1 ? 's' : ''} will be added to your pantry.\n\n${ingredients.slice(0, 5).map((i) => `• ${i.name} (${i.quantity})`).join('\n')}${ingredients.length > 5 ? `\n...and ${ingredients.length - 5} more` : ''}`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: `Add ${ingredients.length} Items`,
            onPress: async () => {
              const receiptResult = await addScannedPantryItems(ingredients.map((i) => ({
                name: i.name,
                category: i.category,
                quantity: i.quantity,
                state: i.state,
              })));
              Alert.alert('Pantry updated', `${receiptResult.added} added, ${receiptResult.skipped} already in pantry, ${receiptResult.removed} removed from shopping list.`, [
                { text: 'OK', onPress: () => router.back() },
              ]);
            },
          },
        ],
      );
      return;
    } else {
      // Original fridge flow — find recipes
      const pantryItems = DEFAULT_PANTRY_STAPLES.filter((s) => pantryChecked.has(s.name));
      const allIngredients = [...ingredients, ...pantryItems.filter((p) => !ingredients.some((i) => i.name === p.name))];
      await addPantryItemsBatch(allIngredients.map((i) => ({
        name: i.name,
        category: i.category,
        quantity: i.quantity,
        state: i.state,
      })));
      await accountPreferences.setItem('spicestrong_fridge_scan', JSON.stringify(allIngredients));
      router.push('/screens/FridgeRecipeResultsScreen');
    }
  };

  // ── Group ingredients by category ──
  const grouped = CATEGORY_ORDER.reduce<Record<string, ScannedIngredient[]>>((acc, cat) => {
    const items = ingredients.filter((i) => i.category === cat);
    if (items.length > 0) acc[cat] = items;
    return acc;
  }, {});

  if (scanMode === 'receipt' && receiptCameraOpen) return <View style={{ flex: 1, backgroundColor: '#071521' }}>
    {receiptPermission?.granted && !receiptGalleryOpen && !receiptCameraError && <CameraView key={receiptCameraKey} ref={receiptCamera} facing="back" style={StyleSheet.absoluteFillObject} onCameraReady={() => setReceiptCameraReady(true)}
      onMountError={() => { setReceiptCameraReady(false); setReceiptCameraError('The camera could not start. Try again or upload a receipt photo.'); }} />}
    <View style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16, paddingHorizontal: 16 }}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close receipt scanner" disabled={capturingReceipt || receiptGalleryOpen} onPress={() => { if (photos.length) setReceiptCameraOpen(false); else router.back(); }} style={{ alignSelf: 'flex-start', padding: 12, backgroundColor: '#071521BB', borderRadius: 6 }}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 22 }}>✕</Text></TouchableOpacity>
      <View pointerEvents="none" style={{ flex: 1, marginVertical: 16, borderWidth: 2, borderColor: '#55E2C0', borderRadius: 6 }} />
      <View style={{ backgroundColor: '#071521E8', padding: 16, borderRadius: 6, alignItems: 'center', gap: 12 }}>
        <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 19, fontWeight: '700' }}>Cover the entire receipt</Text>
        <Text style={{ color: '#D3E8EC', textAlign: 'center' }}>Keep all edges and item names visible. Hold steady in good light without glare.</Text>
        {receiptCameraError && <Text accessibilityLiveRegion="polite" style={{ color: '#FFD6C5', textAlign: 'center' }}>{receiptCameraError}</Text>}
        {!receiptPermission?.granted && <TouchableOpacity accessibilityRole="button" onPress={() => {
          if (receiptPermission?.canAskAgain === false) void Linking.openSettings().catch(() => Alert.alert('Open Settings', 'Allow camera access for SpiceStrong in your device settings.'));
          else void requestReceiptPermission().catch(() => setReceiptCameraError('Could not request camera access. You can still upload a receipt photo.'));
        }}><Text style={{ color: '#55E2C0', padding: 10 }}>{receiptPermission?.canAskAgain === false ? 'Open Settings for camera access' : 'Allow camera access'}</Text></TouchableOpacity>}
        {receiptCameraError && receiptPermission?.granted && <TouchableOpacity accessibilityRole="button" onPress={() => { setReceiptCameraReady(false); setReceiptCameraKey(key => key + 1); setReceiptCameraError(null); }}><Text style={{ color: '#55E2C0', padding: 10 }}>Try Camera Again</Text></TouchableOpacity>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 26 }}>
          <TouchableOpacity accessibilityRole="button" disabled={capturingReceipt || receiptGalleryOpen} onPress={() => { void takePhoto(false); }} style={{ padding: 12 }}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontWeight: '700' }}>🖼 Upload Photo</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Take receipt photo" accessibilityState={{ disabled: !receiptCameraReady || capturingReceipt || receiptGalleryOpen, busy: capturingReceipt }} disabled={!receiptCameraReady || capturingReceipt || receiptGalleryOpen} onPress={() => { void captureReceipt(); }}
            style={{ width: 70, height: 70, borderRadius: 35, borderWidth: 5, borderColor: '#FFFFFF', backgroundColor: '#14B89A', opacity: receiptCameraReady ? 1 : 0.4 }} />
        </View>
      </View>
    </View>
  </View>;

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <HeaderFrame style={styles.header}>
        <BackButton style={styles.backBtn} onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} />
        <Text style={styles.headerTitle}>{modeConfig.title}</Text>
        <HomeButton />
      </HeaderFrame>

      {/* Step 1: Photo Capture */}
      {step === 'capture' && (
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 100 }]} showsVerticalScrollIndicator={false}>
          <Text style={styles.stepTitle}>{modeConfig.stepTitle}</Text>
          <Text style={styles.stepHint}>{modeConfig.stepHint}</Text>

          {/* Photo grid */}
          <View style={styles.photoGrid}>
            {photos.map((photo, i) => (
              <View key={i} style={styles.photoThumb}>
                <Image source={{ uri: photo.uri }} style={styles.photoThumbImg} contentFit="cover" />
                <TouchableOpacity style={styles.photoRemove} onPress={() => removePhoto(i)}>
                  <Text style={styles.photoRemoveText}>✕</Text>
                </TouchableOpacity>
              </View>
            ))}
            {photos.length < MAX_PHOTOS && (
              <View style={styles.photoActions}>
                <TouchableOpacity style={styles.photoAddBtn} onPress={() => takePhoto(true)} activeOpacity={0.75}>
                  <Text style={styles.photoAddIcon}>📷</Text>
                  <Text style={styles.photoAddLabel}>Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.photoAddBtn} onPress={() => takePhoto(false)} activeOpacity={0.75}>
                  <Text style={styles.photoAddIcon}>🖼</Text>
                  <Text style={styles.photoAddLabel}>Gallery</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {photos.length > 0 && (
            <TouchableOpacity style={styles.scanBtn} onPress={startScan} activeOpacity={0.8}>
              <Text style={styles.scanBtnText}>{scanMode === 'receipt' ? 'Read Receipt' : scanMode === 'list' ? 'Read Shopping List' : 'Identify Ingredients'} ({photos.length} photo{photos.length > 1 ? 's' : ''})</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      {/* Step 2: Scanning */}
      {step === 'scanning' && (
        <View style={styles.scanningWrap}>
          <ProcessingRing
            label={modeConfig.scanningText}
            sublabel="AI is reading and categorizing your items"
            expectedMs={12000}
          />
        </View>
      )}

      {/* Step 3: Review */}
      {step === 'review' && (
        <>
          <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 100 }]} showsVerticalScrollIndicator={false}>
            <Text style={styles.stepTitle}>Found {ingredients.length} ingredients</Text>
            <Text style={styles.stepHint}>Tap to remove incorrect items, add anything missed</Text>

            {/* Grouped ingredient chips */}
            {Object.entries(grouped).map(([cat, items]) => (
              <View key={cat} style={styles.catSection}>
                <Text style={styles.catLabel}>{CATEGORY_LABELS[cat as IngredientCategory]}</Text>
                <View style={styles.chipWrap}>
                  {items.map((ing) => (
                    <TouchableOpacity
                      key={ing.name}
                      style={[styles.chip, ing.confidence === 'low' && styles.chipLow]}
                      onPress={() => removeIngredient(ing.name)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.chipText}>{ing.name}</Text>
                      {ing.quantity !== 'some' && <Text style={styles.chipQty}>{ing.quantity}</Text>}
                      {ing.state !== 'raw' && <Text style={styles.chipState}>{ing.state}</Text>}
                      <Text style={styles.chipX}>✕</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}

            {/* Add ingredient */}
            <View style={styles.addSection}>
              <Text style={styles.catLabel}>+ Add Ingredient</Text>
              <View style={styles.addRow}>
                <TextInput
                  style={styles.addInput}
                  placeholder="e.g. avocado"
                  placeholderTextColor={themeColor("rgba(255,255,255,0.30)")}
                  value={addingName}
                  onChangeText={setAddingName}
                  onSubmitEditing={addIngredient}
                  returnKeyType="done"
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.addCatScroll}>
                  {CATEGORY_ORDER.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      style={[styles.addCatPill, addingCategory === cat && styles.addCatPillActive]}
                      onPress={() => setAddingCategory(cat)}
                    >
                      <Text style={[styles.addCatPillText, addingCategory === cat && styles.addCatPillTextActive]}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <TouchableOpacity style={styles.addBtn} onPress={addIngredient} activeOpacity={0.75}>
                  <Text style={styles.addBtnText}>Add</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Pantry staples — only for fridge scan mode */}
            {scanMode === 'fridge' && (
            <View style={styles.pantrySection}>
              <Text style={styles.catLabel}>🏠 Also have at home?</Text>
              <Text style={styles.pantryHint}>Common items not usually in fridge photos</Text>
              <View style={styles.chipWrap}>
                {DEFAULT_PANTRY_STAPLES.map((item) => {
                  const checked = pantryChecked.has(item.name);
                  return (
                    <TouchableOpacity
                      key={item.name}
                      style={[styles.pantryChip, checked && styles.pantryChipChecked]}
                      onPress={() => togglePantry(item.name)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.pantryChipText, checked && styles.pantryChipTextChecked]}>
                        {checked ? '✓ ' : ''}{item.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            )}
          </ScrollView>

          {/* Action footer */}
          <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
            <TouchableOpacity style={styles.findBtn} onPress={handleDone} activeOpacity={0.8}>
              <LinearGradient colors={themeColor(['#A94724', '#742B17'])} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.findBtnGradient}>
                <Text style={styles.findBtnText}>{modeConfig.doneBtn}</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </>
      )}
    </PremiumScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(248,241,232,0.12)',
  },
  backBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13,11,9,0.54)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  back: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 30, color: '#FFFFFF', fontWeight: '700' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily },

  scroll: { paddingHorizontal: 20, paddingTop: 20 },

  stepTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', color: '#FFFFFF', marginBottom: 6 },
  stepHint: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.50)', marginBottom: 20 },

  // Photo capture
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 24 },
  photoThumb: {
    width: (Dimensions.get('window').width - 64) / 2,
    height: 120,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: SURFACE,
  },
  photoThumbImg: { width: '100%', height: '100%' },
  photoRemove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRemoveText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  photoActions: { flexDirection: 'row', gap: 12 },
  photoAddBtn: {
    width: (Dimensions.get('window').width - 64) / 2,
    height: 120,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(143,58,31,0.30)',
    borderStyle: 'dashed',
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoAddIcon: { fontFamily: Typography.fontFamily, fontSize: 28 },
  photoAddLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600', color: ORANGE },

  scanBtn: {
    backgroundColor: ORANGE,
    borderRadius: 6,
    paddingVertical: 16,
    alignItems: 'center',
    ...Platform.select({
      ios: { shadowColor: ORANGE, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  scanBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },

  // Scanning
  scanningWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  scanningTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: '#FFFFFF' },
  scanningHint: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.50)' },

  // Review
  catSection: { marginBottom: 20 },
  catLabel: { fontFamily: Typography.fontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.55)',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  chipLow: { borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.20)' },
  chipText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600', color: '#FFFFFF' },
  chipQty: { fontFamily: Typography.fontFamily, fontSize: 11, color: 'rgba(255,255,255,0.40)' },
  chipState: { fontFamily: Typography.fontFamily, fontSize: 10, fontWeight: '700', color: ORANGE, textTransform: 'uppercase' },
  chipX: { fontFamily: Typography.fontFamily, fontSize: 11, color: 'rgba(255,255,255,0.30)', marginLeft: 2 },

  // Add ingredient
  addSection: { marginBottom: 20 },
  addRow: { gap: 8 },
  addInput: { fontFamily: Typography.fontFamily,
    backgroundColor: SURFACE,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: Typography.label,
  },
  addCatScroll: { maxHeight: 36, marginVertical: 4 },
  addCatPill: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 6,
  },
  addCatPillActive: { backgroundColor: 'rgba(143,58,31,0.20)', borderWidth: 1, borderColor: ORANGE },
  addCatPillText: { fontFamily: Typography.fontFamily, fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.40)', textTransform: 'uppercase' },
  addCatPillTextActive: { color: ORANGE },
  addBtn: {
    backgroundColor: 'rgba(143,58,31,0.20)',
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.40)',
  },
  addBtnText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '600', color: ORANGE },

  // Pantry staples
  pantrySection: { marginBottom: 20 },
  pantryHint: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.35)', marginBottom: 10, marginTop: -6 },
  pantryChip: {
    borderRadius: 6,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  pantryChipChecked: {
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderColor: 'rgba(34,197,94,0.40)',
  },
  pantryChipText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.50)' },
  pantryChipTextChecked: { color: '#22C55E' },

  // Footer
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: 'rgba(13,11,9,0.92)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(248,241,232,0.10)',
  },
  findBtn: {
    borderRadius: 6,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: ORANGE, shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  findBtnGradient: {
    paddingVertical: 16,
    alignItems: 'center',
    borderRadius: 6,
  },
  findBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
