import { Typography } from '@/src/theme/typography';
import { ingredientMicronutrients, ingredientNutritionText, updateIngredientMicronutrients } from '@/src/utils/micronutrients';
import { NutritionInputPager, extraNutritionFrom, readExtraNutrition, type ExtraNutritionFields } from '@/components/NutritionInputPager';
import { sanitizeMicronutrients, type Micronutrients } from '@/src/utils/micronutrients';
import { scheduleNutritionWidgetRefresh } from '@/services/nutritionWidgetService';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Keyboard,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { File, Directory, Paths } from 'expo-file-system';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PremiumScreen } from '../../components/PremiumScreen';
import { HomeButton } from '../../components/HomeButton';
import { ProcessingRing } from '../../components/ProcessingRing';
import { addToMealPlan, getTrackerLoggingPreferences, updateTrackerLoggingPreferences, type MealSlot } from '../../services/mealPlanService';
import { accountId } from '@/services/accountData';
import { trackEvent } from '../../services/analyticsService';
import { requireFeatureAccess, recordUsage } from '@/services/subscriptionService';
import { maybeShowRatingPrompt } from '../../services/appRatingPromptService';
import { logScreenView } from '../../services/firebaseAnalytics';
import { INGREDIENT_EDIT_IN, INGREDIENT_EDIT_OUT } from './EditIngredientScreen';
import { requestFoodPhotoAnalysis } from '../../services/anthropicService';
import { PORTIONS, ScanPortionPicker, type ScanPortion } from '@/components/ScanPortionPicker';
import { scaleIngredientQuantity } from '@/src/utils/recipeServings';


const SLOT_META: Record<Exclude<MealSlot, 'others'>, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  breakfast: { label: 'Breakfast', icon: 'sunny-outline' },
  lunch_dinner: { label: 'Lunch/Dinner', icon: 'restaurant-outline' },
  snack_dessert: { label: 'Snack/Dessert', icon: 'sparkles-outline' },
};

interface FoodPhotoAnalysis {
  basis: 'meal' | 'label';
  portion: ScanPortion;
  micronutrients?: Micronutrients;
  name: string;
  description: string;
  calories: number;
  caloriesMin: number;
  caloriesMax: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: 'high' | 'medium' | 'low';
  components: string[];
  isRestaurantPortion: boolean;
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function detectMediaType(base64: string): string {
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBOR')) return 'image/png';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  if (base64.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
}

function extractFirstJson(text: string): any {
  const start = text.indexOf('{');
  if (start === -1) throw new Error('No JSON in response');
  let depth = 0;
  let end = -1;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) throw new Error('Incomplete JSON');
  return JSON.parse(text.slice(start, end + 1));
}

function parseIngredientComponent(component: string): { name: string; calories: string; quantity: string; proteinG: number; carbsG: number; fatG: number } {
  const normalized = component.replace(/—/g, '|').replace(/ - /g, ' | ');
  const parts = normalized.split('|').map((part) => part.trim()).filter(Boolean);
  const name = parts[0]?.replace(/^[-•\s]+/, '') || component;
  const calories = parts.find((part) => /\bcal\b|kcal/i.test(part))?.replace(/^~\s*/, '') ?? '';
  const quantity = parts.find((part) => !/\bcal\b|kcal/i.test(part) && !/\bprotein\b/i.test(part) && !/\bcarb/i.test(part) && !/\bfat\b/i.test(part) && part !== name) ?? '';
  const proteinPart = parts.find((part) => /\bprotein\b/i.test(part));
  const carbsPart = parts.find((part) => /\bcarb/i.test(part));
  const fatPart = parts.find((part) => /\bfat\b/i.test(part));
  const proteinG = proteinPart ? Math.round(Number(proteinPart.replace(/[^\d.]/g, '')) || 0) : 0;
  const carbsG = carbsPart ? Math.round(Number(carbsPart.replace(/[^\d.]/g, '')) || 0) : 0;
  const fatG = fatPart ? Math.round(Number(fatPart.replace(/[^\d.]/g, '')) || 0) : 0;
  return { name, calories, quantity, proteinG, carbsG, fatG };
}

function getFoodAnalysisErrorMessage(err: any): string {
  const message = String(err?.message || '');
  if (/non-2xx|function|proxy|anthropic/i.test(message)) {
    return 'The food analysis service is temporarily unavailable. Please try again later.';
  }
  return message || 'Try another photo or use gallery.';
}

async function analyzeFoodPhoto(base64: string, portion: ScanPortion, labelPhoto: boolean): Promise<FoodPhotoAnalysis> {
  const text = await requestFoodPhotoAnalysis({
    system: `You are a Cal AI-style nutrition estimator for SpiceStrong.

Return ONLY this JSON:
{
  "basis": "meal" | "label",
  "name": "short appetizing food title",
  "description": "one short useful meal description",
  "calories": 0,
  "caloriesMin": 0,
  "caloriesMax": 0,
  "proteinG": 0,
  "carbsG": 0,
  "fatG": 0,
  "micronutrients": {},
  "confidence": "high" | "medium" | "low",
  "components": [
    "Bell pepper | 25 cal | 1/2 cup",
    "Spinach | 15 cal | 1 cup",
    "Eggs | 140 cal | 2 large"
  ],
  "isRestaurantPortion": true | false
}

Estimate the full meal in this photo. For a photo of a nutrition facts label, use exactly one printed serving for every value and component. Never multiply by servings per container. Read total sugars, not added sugars. When only per-100-g data is shown, convert to the printed serving weight; if no serving weight or calorie value is legible, return {"error":"Retake the label with the serving size and calories visible."}. Give exact label values for both calorie bounds. The app applies the eaten fraction afterward.
Micronutrients: include available fiberG, sugarG, saturatedFatG, cholesterolMg, sodiumMg, ironMg, calciumMg on that same basis. Omit unknown fields.

Ingredient rules:
- Break visible foods into separate simple ingredients whenever possible.
- Prefer names like bell pepper, spinach, mixed vegetables, egg, cheese, rice, sauce.
- Every component must be "Ingredient name | total cal | qty | Xg protein | Xg carbs | Xg fat".
- Include estimated protein, carbs, and fat grams for each ingredient.`,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: detectMediaType(base64), data: base64 } },
        { type: 'text', text: labelPhoto ? 'Read the pictured nutrition facts for one labeled serving.' : 'Read a nutrition label if present, or estimate the full pictured meal.' },
      ],
    }],
  });
  const parsed = extractFirstJson(text);
  if (parsed.error || !['meal', 'label'].includes(parsed.basis) || (labelPhoto && parsed.basis !== 'label') ||
      ['calories', 'proteinG', 'carbsG', 'fatG'].some(key => typeof parsed[key] !== 'number' || !Number.isFinite(parsed[key]) || parsed[key] < 0)) {
    throw new Error(labelPhoto || parsed.basis === 'label' ? 'Retake the label with the serving size and nutrition values visible.' : 'Could not read the nutrition. Try a clearer photo.');
  }
  const scale = (n: number) => Math.round(n * portion * 100) / 100;
  const calories = Math.round(parsed.calories * portion);
  const micronutrients = sanitizeMicronutrients(parsed.micronutrients);
  return {
    basis: parsed.basis, portion,
    name: String(parsed.name || ''),
    description: String(parsed.description || ''),
    calories,
    caloriesMin: Math.round((parsed.caloriesMin ?? parsed.calories) * portion),
    caloriesMax: Math.round((parsed.caloriesMax ?? parsed.calories) * portion),
    proteinG: scale(parsed.proteinG), carbsG: scale(parsed.carbsG), fatG: scale(parsed.fatG),
    micronutrients: Object.fromEntries(Object.entries(micronutrients).map(([key, value]) => [key, scale(value)])),
    confidence: parsed.confidence ?? 'medium',
    components: Array.isArray(parsed.components) ? parsed.components.filter((row: unknown) => typeof row === 'string')
      .map((row: string) => row.split('|').map((part, index) => {
        if (!index) return part.trim();
        const scaled = scaleIngredientQuantity(part.trim(), portion);
        // The ingredient editor stores calories as whole kcal.
        return scaled.replace(/(\d+\.\d+)(?=\s*(?:k?cal)\b)/i, value => String(Math.round(Number(value))));
      }).join(' | ')) : [],
    isRestaurantPortion: !!parsed.isRestaurantPortion,
  };
}

function persistMealPhoto(uri: string, entryId: string): string {
  const sourceUri = uri.split('?')[0];
  if (sourceUri.includes('/meal_photos/')) return sourceUri;
  try {
    const dir = new Directory(Paths.document, 'meal_photos');
    if (!dir.exists) dir.create();
    const dest = new File(dir, `${entryId}.jpg`);
    new File(sourceUri).copy(dest);
    return dest.uri;
  } catch {
    return sourceUri;
  }
}

export default function ScanFoodScreen() {
  const themeColor = useAppThemeColor();
  const { theme } = useAppTheme();
  const scanButtonForeground = theme === 'performance' ? '#FFFFFF' : '#0F0D0B';
  const themedStyles = useThemedStyles(baseStyles, ['doneBtnText']);
  const styles = theme === 'performance' ? {
    ...themedStyles,
    bottomBar: { ...themedStyles.bottomBar, backgroundColor: '#FFFFFF', borderTopColor: '#D7E0EC' },
    secondaryBtn: { ...themedStyles.secondaryBtn, backgroundColor: '#F3F6FA', borderColor: '#CBD5E1' },
    secondaryBtnActive: { ...themedStyles.secondaryBtnActive, backgroundColor: '#EAF2FF', borderColor: '#1664D9' },
    secondaryBtnText: { ...themedStyles.secondaryBtnText, color: '#172334' },
    doneBtn: { ...themedStyles.doneBtn, backgroundColor: '#1664D9' },
    doneBtnText: { ...themedStyles.doneBtnText, color: '#FFFFFF' },
  } : themedStyles;
  const router = useRouter();
  const focused = useIsFocused();
  const screenFocused = useRef(focused);
  const foregroundRef = useRef(AppState.currentState === 'active');
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => { logScreenView('ScanFoodScreen'); }, []);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ date?: string }>();
  const date = typeof params.date === 'string' ? params.date : todayIso();
  const cameraRef = useRef<CameraView>(null);

  const [slot, setSlot] = useState<MealSlot | null>(null);
  const [extras, setExtras] = useState<ExtraNutritionFields>({});
  const [analysis, setAnalysis] = useState<(FoodPhotoAnalysis & { photoUri: string }) | null>(null);
  useEffect(() => setExtras(extraNutritionFrom(analysis?.micronutrients)), [analysis?.micronutrients]);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [labelCameraOpen, setLabelCameraOpen] = useState(false);
  const [nativeCameraSession, setNativeCameraSession] = useState<number | null>(null);
  const [cameraMode, setCameraMode] = useState<'food' | 'label'>('food');
  const cameraSession = useRef(0);
  const pendingCameraOpen = useRef<number | null>(null);
  const cameraRequested = useRef(false);
  const captureLock = useRef(false);
  const cameraReadySession = useRef<number | null>(null);
  const cameraReadyWaiter = useRef<{ session: number; finish: (ready: boolean) => void } | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraViewKey, setCameraViewKey] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<{ uri: string; label: boolean } | null>(null);
  const [portion, setPortion] = useState<ScanPortion | null>(null);
  const [lastPortion, setLastPortion] = useState<ScanPortion>(1);
  const scanLock = useRef(false);
  const saveLock = useRef(false);
  const screenActive = useRef(true);
  useEffect(() => {
    let active = true;
    void accountId().then(getTrackerLoggingPreferences).then(preferences => {
      const saved = preferences.lastScanPortion;
      if (active && [0.25, 0.5, 0.75, 1].includes(saved ?? -1)) setLastPortion(saved as ScanPortion);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    screenActive.current = true;
    return () => { screenActive.current = false; };
  }, []);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const releaseReadiness = () => {
    cameraReadySession.current = null;
    cameraReadyWaiter.current?.finish(false);
  };
  const closeCamera = () => {
    cameraSession.current += 1;
    releaseReadiness();
    pendingCameraOpen.current = null;
    cameraRequested.current = false;
    captureLock.current = false;
    setCapturing(false);
    setCameraReady(false);
    setNativeCameraSession(null);
    setLabelCameraOpen(false);
  };
  useFocusEffect(useCallback(() => {
    screenFocused.current = true;
    return () => { screenFocused.current = false; closeCamera(); };
  }, []));
  useFocusEffect(useCallback(() => {
    if (!labelCameraOpen) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { closeCamera(); return true; });
    return () => listener.remove();
  }, [labelCameraOpen]));
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      const nextForeground = state === 'active';
      if (foregroundRef.current === nextForeground) return;
      foregroundRef.current = nextForeground;
      setForeground(nextForeground);
      releaseReadiness();
      setNativeCameraSession(null);
      setCameraReady(false);
      setCapturing(false);
      captureLock.current = false;
      if (state !== 'active') {
        // A system permission sheet may complete after becoming inactive. Keep
        // that open request, but invalidate interrupted native captures.
        if (pendingCameraOpen.current !== cameraSession.current) cameraSession.current += 1;
      } else if (cameraRequested.current) {
        setCameraViewKey(cameraSession.current);
      }
    });
    return () => { cameraSession.current += 1; listener.remove(); };
  }, []);

  const shouldRunNativeCamera = focused && foreground && labelCameraOpen && !pendingPhoto;
  useEffect(() => {
    releaseReadiness();
    setNativeCameraSession(null);
    setCameraReady(false);
    if (!shouldRunNativeCamera || cameraViewKey !== cameraSession.current) return;
    const session = cameraViewKey;
    // As in Scan Label, each opening starts with the old native view removed.
    // Give its capture session time to release before mounting the next view.
    const timer = setTimeout(() => {
      if (screenActive.current && screenFocused.current && foregroundRef.current
        && cameraRequested.current && cameraSession.current === session) setNativeCameraSession(session);
    }, 180);
    return () => clearTimeout(timer);
  }, [shouldRunNativeCamera, cameraViewKey]);

  useFocusEffect(useCallback(() => {
    AsyncStorage.getItem(INGREDIENT_EDIT_OUT).then((raw) => {
      if (!raw) return;
      AsyncStorage.removeItem(INGREDIENT_EDIT_OUT).catch(() => {});
      const result = JSON.parse(raw);
      setAnalysis((prev) => {
        if (!prev) return prev;
        const components = [...prev.components];
        const previousComponent = components[result.index] ?? "";
        const current = components[result.index] ? parseIngredientComponent(components[result.index]) : null;
        if (result.deleted) {
          components.splice(result.index, 1);
          const currentCalories = current ? Number(current.calories.replace(/[^\d]/g, '')) || 0 : 0;
          return {
            ...prev,
            micronutrients: undefined,
            calories: Math.max(0, prev.calories - currentCalories),
            caloriesMin: Math.max(0, prev.caloriesMin - currentCalories),
            caloriesMax: Math.max(0, prev.caloriesMax - currentCalories),
            proteinG: Math.max(0, prev.proteinG - (current?.proteinG ?? 0)),
            carbsG: Math.max(0, prev.carbsG - (current?.carbsG ?? 0)),
            fatG: Math.max(0, prev.fatG - (current?.fatG ?? 0)),
            components,
          };
        } else {
          const macros = [
              result.proteinG ? `${result.proteinG}g protein` : '',
              result.carbsG ? `${result.carbsG}g carbs` : '',
              result.fatG ? `${result.fatG}g fat` : '',
                ...ingredientNutritionText(result.micronutrients),
            ].filter(Boolean).join(' | ');
            components[result.index] = [result.name, result.calories, result.quantity, macros].filter(Boolean).join(' | ');
        }
        const currentCalories = current ? Number(current.calories.replace(/[^\d]/g, '')) || 0 : 0;
        const nextCalories = Number(String(result.calories ?? '').replace(/[^\d]/g, '')) || 0;
        return {
          ...prev,
          micronutrients: updateIngredientMicronutrients(prev.micronutrients, previousComponent, components[result.index], components.length),
          calories: Math.max(0, prev.calories + nextCalories - currentCalories),
          caloriesMin: Math.max(0, prev.caloriesMin + nextCalories - currentCalories),
          caloriesMax: Math.max(0, prev.caloriesMax + nextCalories - currentCalories),
          proteinG: Math.max(0, prev.proteinG + Math.round(Number(result.proteinG) || 0) - (current?.proteinG ?? 0)),
          carbsG: Math.max(0, prev.carbsG + Math.round(Number(result.carbsG) || 0) - (current?.carbsG ?? 0)),
          fatG: Math.max(0, prev.fatG + Math.round(Number(result.fatG) || 0) - (current?.fatG ?? 0)),
          components,
        };
      });
    }).catch(() => {});
  }, []));

  const choosePortion = (uri: string, label: boolean) => {
    if (!screenActive.current || scanLock.current || saveLock.current) return;
    setAnalysis(null);
    setEditMode(false);
    setPortion(label ? 1 : lastPortion);
    setPendingPhoto({ uri, label });
  };
  const applyPhoto = async () => {
    if (!pendingPhoto || !portion || scanLock.current) return;
    scanLock.current = true;
    setScanning(true);
    try {
      await requireFeatureAccess('scan');
      const { uri, label } = pendingPhoto;
      const compressed = await manipulateAsync(uri, [{ resize: { width: 1024 } }],
        { compress: 0.7, format: SaveFormat.JPEG, base64: true });
      const base64 = compressed.base64?.split(',').pop();
      if (!base64) throw new Error('Could not read that image. Choose another photo.');
      const result = await analyzeFoodPhoto(base64, portion, label);
      await recordUsage('scan');
      if (!screenActive.current) return;
      setPendingPhoto(null);
      setAnalysis({ ...result, photoUri: uri });
      setExtras(extraNutritionFrom(result.micronutrients));
      trackEvent('scan_food', { screen: 'ScanFoodScreen', metadata: { slot: slot ?? 'others', confidence: result.confidence } });
    } catch (err: any) {
      if (screenActive.current) Alert.alert('Analysis failed', getFoodAnalysisErrorMessage(err));
    } finally {
      scanLock.current = false;
      if (screenActive.current) setScanning(false);
    }
  };

  const updateAnalysisNumber = (
    field: 'calories' | 'proteinG' | 'carbsG' | 'fatG',
    value: string,
  ) => {
    const numericValue = Math.max(0, Math.round(Number(value.replace(/[^\d]/g, '')) || 0));
    setAnalysis((prev) => prev ? { ...prev, [field]: numericValue } : prev);
  };

  const addIngredient = () => {
    setAnalysis((prev) => prev ? { ...prev, micronutrients: undefined, components: [...prev.components, 'Ingredient | 0 cal | qty'] } : prev);
  };

  const openIngredientEdit = async (index: number, component: string) => {
    const item = parseIngredientComponent(component);
    let { proteinG, carbsG, fatG } = item;

    // Estimate from meal totals when ingredient has no stored macros
    if (!proteinG && !carbsG && !fatG && analysis) {
      const ingCal = Number(item.calories.replace(/[^\d]/g, '')) || 0;
      const totalIngCal = analysis.components.reduce((sum, c) => {
        return sum + (Number(parseIngredientComponent(c).calories.replace(/[^\d]/g, '')) || 0);
      }, 0);
      if (totalIngCal > 0 && ingCal > 0) {
        const share = ingCal / totalIngCal;
        proteinG = Math.round(analysis.proteinG * share);
        carbsG = Math.round(analysis.carbsG * share);
        fatG = Math.round(analysis.fatG * share);
      }
    }

    await AsyncStorage.setItem(INGREDIENT_EDIT_IN, JSON.stringify({
      index, name: item.name, calories: item.calories, quantity: item.quantity,
      proteinG, carbsG, fatG, micronutrients: ingredientMicronutrients(component),
    }));
    router.push('/screens/EditIngredientScreen');
  };

  const pickPhoto = async () => {
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.6,
      base64: true,
      allowsEditing: false,
    };
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Gallery access is required.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.[0]) return;
    choosePortion(result.assets[0].uri, false);
  };

  const openCamera = async (mode: 'food' | 'label') => {
    if (!screenActive.current || !screenFocused.current || !foregroundRef.current || scanLock.current || saveLock.current) return;
    const session = ++cameraSession.current;
    releaseReadiness();
    pendingCameraOpen.current = session;
    // Each opening owns a fresh native view. A cancelled native capture must
    // never keep a later opening locked or restore its unused photo.
    captureLock.current = false;
    setCapturing(false);
    setCameraReady(false);
    setNativeCameraSession(null);
    setPendingPhoto(null);
    setPortion(null);
    setCameraMode(mode);
    setCameraViewKey(session);
    try {
      const perm = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
      if (!screenActive.current || !screenFocused.current || session !== cameraSession.current) return;
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Camera access is required.');
        return;
      }
      cameraRequested.current = true;
      setLabelCameraOpen(true);
    } catch {
      if (screenActive.current && screenFocused.current && session === cameraSession.current) Alert.alert('Camera unavailable', 'Please try again or choose a meal photo from Gallery.');
    } finally {
      if (pendingCameraOpen.current === session) pendingCameraOpen.current = null;
    }
  };

  const waitForCameraReady = (session: number): Promise<boolean> => {
    if (cameraReadySession.current === session) return Promise.resolve(true);
    return new Promise(resolve => {
      const finish = (ready: boolean) => {
        clearTimeout(timer);
        if (cameraReadyWaiter.current?.finish === finish) cameraReadyWaiter.current = null;
        resolve(ready);
      };
      const timer = setTimeout(() => finish(false), 5000);
      cameraReadyWaiter.current = { session, finish };
    });
  };

  const capturePhoto = async () => {
    if (!screenFocused.current || !foregroundRef.current || !cameraRequested.current
      || captureLock.current) return;
    if (cameraViewKey !== cameraSession.current || nativeCameraSession !== cameraViewKey || !cameraRef.current) {
      Alert.alert('Camera starting', 'The camera is still opening. Please try the capture button again in a moment.');
      return;
    }
    captureLock.current = true;
    const session = cameraSession.current;
    let captureTimer: ReturnType<typeof setTimeout> | undefined;
    setCapturing(true);
    try {
      // A tap while the preview starts must respond, but native capture still
      // waits for this exact camera's ready event, with a bounded recovery.
      const ready = await waitForCameraReady(session);
      if (!screenActive.current || !screenFocused.current || !foregroundRef.current || session !== cameraSession.current) return;
      if (!ready || !cameraRef.current) throw new Error('Camera did not become ready.');
      const photo = await Promise.race([
        cameraRef.current.takePictureAsync({ quality: 0.75, skipProcessing: false }),
        new Promise<never>((_, reject) => {
          captureTimer = setTimeout(() => reject(new Error('Camera capture timed out.')), 12000);
        }),
      ]);
      if (!screenActive.current || !screenFocused.current || !foregroundRef.current || session !== cameraSession.current) return;
      if (!photo?.uri) throw new Error('No photo was captured.');
      closeCamera();
      choosePortion(photo.uri, cameraMode === 'label');
    } catch {
      if (screenActive.current && screenFocused.current && foregroundRef.current && session === cameraSession.current) {
        // Recreate the preview after a native failure instead of leaving a
        // stopped camera behind an apparently usable shutter.
        void openCamera(cameraMode);
        Alert.alert('Photo failed', 'The camera has been reset. Please try again or choose a photo from Gallery.');
      }
    } finally {
      clearTimeout(captureTimer);
      if (screenActive.current && session === cameraSession.current) {
        setCapturing(false);
        captureLock.current = false;
      }
    }
  };

  const saveMeal = async () => {
    if (!analysis || pendingPhoto || scanLock.current || saveLock.current) return;
    let extra;
    try { extra = readExtraNutrition(extras); } catch (error) { Alert.alert("Check nutrition", (error as Error).message); return; }
    Keyboard.dismiss();
    saveLock.current = true;
    setSaving(true);
    try {
      const entryId = `quick_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const photoUri = persistMealPhoto(analysis.photoUri, entryId);
      const nutritionSnapshot = JSON.stringify({
        calories: analysis.calories,
        proteinG: analysis.proteinG,
        carbsG: analysis.carbsG,
        fatG: analysis.fatG,
        micronutrients: { ...analysis.micronutrients, sodiumMg: undefined, fiberG: undefined, sugarG: undefined, ...extra },
        description: analysis.description,
        portion: analysis.portion, portionBasis: analysis.basis,
        components: analysis.components,
        photoUri,
        photoUris: [photoUri],
      });
      const result = await addToMealPlan(date, slot ?? 'others', {
        id: entryId,
        name: analysis.name.trim() || 'Detected Food',
        proteinName: 'Custom',
        proteinEmoji: 'SS',
        consumptionStatus: 'planned', mealType: slot ?? 'others',
      }, { nutritionSnapshot });
      if (!result.success) {
        Alert.alert('Could not add meal', result.error ?? 'Please try again.');
        return;
      }

      scheduleNutritionWidgetRefresh();
      trackEvent('meal_saved', { screen: 'ScanFoodScreen', metadata: { slot: slot ?? 'others' } });
      maybeShowRatingPrompt(router, {
        eventName: 'meal_saved',
        eventOptions: { screen: 'ScanFoodScreen', metadata: { slot: slot ?? 'others' } },
      }).catch(() => {});
      router.back();
    } catch (err: any) {
      Alert.alert('Save failed', err?.message ?? 'Could not save this meal.');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  // Match Scan Label's dedicated camera screen. Do not keep a camera inside
  // the portion Modal: a captured photo must release the native view first.
  if (labelCameraOpen) return (
    <View style={baseStyles.labelCameraWrap}>
      {shouldRunNativeCamera && nativeCameraSession === cameraViewKey && <CameraView key={cameraViewKey} ref={cameraRef} style={baseStyles.labelCamera} facing="back" active={shouldRunNativeCamera}
        onCameraReady={() => {
          if (screenFocused.current && foregroundRef.current && cameraRequested.current && cameraViewKey === cameraSession.current) {
            cameraReadySession.current = cameraViewKey;
            setCameraReady(true);
            if (cameraReadyWaiter.current?.session === cameraViewKey) cameraReadyWaiter.current.finish(true);
          }
        }}
        onMountError={() => {
          if (!screenActive.current || !screenFocused.current || !foregroundRef.current || cameraViewKey !== cameraSession.current) return;
          closeCamera(); Alert.alert('Camera unavailable', 'Please try again or choose a meal photo from Gallery.');
        }} />}
      <View style={baseStyles.labelCameraOverlay} pointerEvents="box-none">
        <View style={[baseStyles.labelTopRow, { paddingTop: insets.top + 12 }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close camera" style={baseStyles.floatingBtn} onPress={closeCamera} activeOpacity={0.82}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={baseStyles.labelBadge}>
            <Ionicons name={cameraMode === 'food' ? 'restaurant-outline' : 'reader-outline'} size={17} color="#FFFFFF" />
            <Text style={baseStyles.labelBadgeText}>{cameraMode === 'food' ? 'Scan Food' : 'Nutrition Label'}</Text>
          </View>
        </View>
        <View style={[baseStyles.labelFrameWrap, { alignItems: 'center' }]} pointerEvents="none">
          <View style={cameraMode === 'food' ? baseStyles.foodFrame : baseStyles.labelFrame}>
            <View style={[baseStyles.corner, baseStyles.cornerTl]} />
            <View style={[baseStyles.corner, baseStyles.cornerTr]} />
            <View style={[baseStyles.corner, baseStyles.cornerBl]} />
            <View style={[baseStyles.corner, baseStyles.cornerBr]} />
            {cameraMode === 'label' && <>
              <Text style={baseStyles.labelFrameTitle}>Cover nutrition details</Text>
              <Text style={baseStyles.labelFrameText}>Fit the full Nutrition Facts panel inside this frame</Text>
            </>}
          </View>
          {cameraMode === 'food' && <View style={baseStyles.foodFrameHint}>
            <Text style={baseStyles.labelFrameTitle}>Frame your meal</Text>
            <Text style={baseStyles.labelFrameText}>Keep the whole plate inside the corners</Text>
          </View>}
        </View>
        <View style={[baseStyles.captureWrap, { paddingBottom: insets.bottom + 20 }]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={cameraMode === 'food' ? 'Take meal photo' : 'Take nutrition label photo'}
            accessibilityState={{ busy: capturing }}
            style={[baseStyles.captureBtn, capturing && baseStyles.captureBtnDisabled]}
            onPress={capturePhoto}
            disabled={capturing}
            activeOpacity={0.82}
          >
            {capturing ? <ActivityIndicator color="#172334" /> : <View style={baseStyles.captureInner} />}
          </TouchableOpacity>
          {!cameraReady && !capturing && <Text style={baseStyles.cameraStartingText}>Preparing camera…</Text>}
        </View>
      </View>
    </View>
  );

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => router.back()} activeOpacity={0.8}>
          <Ionicons name="chevron-back" size={24} color={themeColor("#FFFFFF")} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerEyebrow}>Daily Cal Tracker</Text>
          <Text style={styles.headerTitle}>Scan Food</Text>
        </View>
        <HomeButton />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + (analysis ? 104 : 34) }]} showsVerticalScrollIndicator={false}>
        <View style={styles.scanHero}>
          <Text style={styles.heroTitle}>Capture your meal</Text>
          <Text style={styles.heroText}>Scan food, choose from gallery, or frame a nutrition label.</Text>
          <View style={styles.actionGrid}>
            <TouchableOpacity disabled={saving || scanning} style={[styles.actionCard, styles.actionPrimary]} onPress={() => openCamera('food')} activeOpacity={0.86}>
              <Ionicons name="camera-outline" size={26} color={scanButtonForeground} />
              <Text style={[styles.actionPrimaryText, { color: scanButtonForeground }]}>Scan Food</Text>
            </TouchableOpacity>
            <TouchableOpacity disabled={saving || scanning} style={styles.actionCard} onPress={pickPhoto} activeOpacity={0.82}>
              <Ionicons name="images-outline" size={25} color={themeColor("#F8F1E8")} />
              <Text style={styles.actionText}>Gallery</Text>
            </TouchableOpacity>
            <TouchableOpacity disabled={saving || scanning} style={styles.actionCard} onPress={() => openCamera('label')} activeOpacity={0.82}>
              <Ionicons name="reader-outline" size={25} color={themeColor("#F8F1E8")} />
              <Text style={styles.actionText}>Food Label</Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.slotRow}>
          {(Object.keys(SLOT_META) as (keyof typeof SLOT_META)[]).map((item) => {
            const active = slot === item;
            return (
              <TouchableOpacity key={item} style={[styles.slotPill, active && styles.slotPillActive]} onPress={() => setSlot((prev) => prev === item ? null : item)} activeOpacity={0.82}>
                <Ionicons name={SLOT_META[item].icon} size={16} color={themeColor(active ? '#FFFFFF' : 'rgba(248,241,232,0.62)')} />
                <Text style={[styles.slotText, active && styles.slotTextActive]}>{SLOT_META[item].label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {analysis && (
          <Image source={{ uri: analysis.photoUri }} style={styles.photoThumb} contentFit="cover" />
        )}

        {scanning && (
          <View style={styles.loadingCard}>
            <ProcessingRing label="Reading nutrition..." expectedMs={7000} />
          </View>
        )}

        {analysis && (
          <View style={styles.resultCard}>
            <View style={styles.resultTopRow}>
              <Text style={styles.resultTime}>{analysis.basis === 'label'
                ? `${PORTIONS.find(option => option.value === analysis.portion)?.text ?? `${analysis.portion}×`} labeled serving${analysis.portion === 1 ? '' : 's'}`
                : analysis.portion === 1 ? 'Full pictured meal'
                  : `${PORTIONS.find(option => option.value === analysis.portion)?.text ?? `${analysis.portion}×`} of the pictured meal`}</Text>
            </View>
            <TextInput
              style={styles.resultTitle}
              value={analysis.name || 'Detected Food'}
              onChangeText={(name) => setAnalysis((prev) => prev ? { ...prev, name } : prev)}
              placeholder="Food title"
              placeholderTextColor={themeColor("rgba(248,241,232,0.34)")}
            />
            <TextInput
              style={styles.resultDescription}
              value={analysis.description}
              onChangeText={(description) => setAnalysis((prev) => prev ? { ...prev, description } : prev)}
              placeholder="Short description"
              placeholderTextColor={themeColor("rgba(248,241,232,0.34)")}
              multiline
            />

            <NutritionInputPager value={extras} onChange={setExtras} disabled={!editMode}>
            <View style={styles.calorieCard}>
              <View style={styles.calorieIcon}>
                <Ionicons name="flame" size={25} color={themeColor("#FFFFFF")} />
              </View>
              <View>
                <Text style={styles.metricLabel}>Calories</Text>
                {editMode ? (
                  <TextInput
                    style={styles.calorieInput}
                    value={String(analysis.calories)}
                    onChangeText={(value) => updateAnalysisNumber('calories', value)}
                    keyboardType="number-pad"
                    selectTextOnFocus
                  />
                ) : (
                  <Text style={styles.calorieValue}>{analysis.calories}</Text>
                )}
              </View>
            </View>

            <View style={styles.macroRow}>
              <MacroTile
                icon="barbell-outline"
                label="Protein"
                value={analysis.proteinG}
                color={themeColor("#EF6A6A")}
                editable={editMode}
                onChange={(value) => updateAnalysisNumber('proteinG', value)}
              />
              <MacroTile
                icon="leaf-outline"
                label="Carbs"
                value={analysis.carbsG}
                color={themeColor("#E8A87C")}
                editable={editMode}
                onChange={(value) => updateAnalysisNumber('carbsG', value)}
              />
              <MacroTile
                icon="water-outline"
                label="Fats"
                value={analysis.fatG}
                color={themeColor("#60A5FA")}
                editable={editMode}
                onChange={(value) => updateAnalysisNumber('fatG', value)}
              />
            </View>

            </NutritionInputPager>
            <View style={styles.ingredientsHeader}>
              <Text style={styles.ingredientsTitle}>Ingredients</Text>
              <TouchableOpacity style={styles.addIngredientBtn} onPress={addIngredient} activeOpacity={0.82}>
                <Ionicons name="add" size={16} color={themeColor("#FFFFFF")} />
                <Text style={styles.addIngredientText}>Add</Text>
              </TouchableOpacity>
            </View>
            {(analysis.components.length ? analysis.components : ['Ingredient | 0 cal | qty']).map((component, index) => {
              const item = parseIngredientComponent(component);
              const calNum = item.calories.replace(/[^\d]/g, '');
              return (
                <TouchableOpacity
                  key={`${component}_${index}`}
                  style={styles.ingredientRow}
                  onPress={() => openIngredientEdit(index, component)}
                  activeOpacity={0.76}
                >
                  <View style={styles.ingredientLeft}>
                    <Text style={styles.ingredientName} numberOfLines={1}>{item.name}</Text>
                    {calNum ? <Text style={styles.ingredientDot}>·</Text> : null}
                    {calNum ? <Text style={styles.ingredientCal}>{calNum} cal</Text> : null}
                  </View>
                  <View style={styles.ingredientRight}>
                    <Text style={styles.ingredientQty} numberOfLines={1}>{item.quantity}</Text>
                    <Ionicons name="chevron-forward" size={14} color={themeColor("rgba(248,241,232,0.28)")} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {analysis && (
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
          <TouchableOpacity
            style={[styles.secondaryBtn, editMode && styles.secondaryBtnActive]}
            onPress={() => setEditMode((value) => !value)}
            activeOpacity={0.82}
          >
            <Ionicons name={editMode ? 'checkmark' : 'create-outline'} size={18} color={theme === 'performance' ? '#172334' : '#F8F1E8'} />
            <Text style={styles.secondaryBtnText}>{editMode ? 'Done' : 'Edit Macros'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.doneBtn} onPress={saveMeal} disabled={saving} activeOpacity={0.86}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.doneBtnText}>Save Meal</Text>}
          </TouchableOpacity>
        </View>
      )}

      {pendingPhoto && <Modal visible animationType="fade" transparent
        onRequestClose={() => { if (!scanLock.current) setPendingPhoto(null); }}>
        <ScanPortionPicker uri={pendingPhoto.uri} labelPhoto={pendingPhoto.label}
          portion={portion} onSelect={value => {
            setPortion(value);
            if (!pendingPhoto?.label && value <= 1) {
              setLastPortion(value);
              void accountId().then(owner => updateTrackerLoggingPreferences(owner, { lastScanPortion: value })).catch(() => {});
            }
          }} onApply={applyPhoto} onCancel={() => setPendingPhoto(null)} busy={scanning} />
      </Modal>}
    </PremiumScreen>
  );
}

function MacroTile({
  icon,
  label,
  value,
  color,
  editable = false,
  onChange,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: number;
  color: string;
  editable?: boolean;
  onChange?: (value: string) => void;
}) {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles);
  return (
    <View style={styles.macroTile}>
      <Ionicons name={icon} size={19} color={themeColor(color)} />
      <Text style={styles.macroLabel}>{label}</Text>
      {editable ? (
        <View style={styles.macroEditRow}>
          <TextInput
            style={styles.macroInput}
            value={String(value)}
            onChangeText={onChange}
            keyboardType="number-pad"
            selectTextOnFocus
          />
          <Text style={styles.macroUnit}>g</Text>
        </View>
      ) : (
        <Text style={styles.macroValue}>{value}g</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  headerBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  headerTitleWrap: { alignItems: 'center' },
  headerEyebrow: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.48)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  headerTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.cardTitle, fontWeight: '700', marginTop: 2 },
  scroll: { paddingHorizontal: 18 },
  scanHero: {
    borderRadius: 28,
    backgroundColor: 'rgba(248,241,232,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.14)',
    padding: 16,
  },
  heroTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.pageTitle, lineHeight: 34, fontWeight: '700' },
  heroText: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.58)', fontSize: 13, lineHeight: 19, fontWeight: '700', marginTop: 6 },
  actionGrid: { flexDirection: 'row', gap: 10, marginTop: 16 },
  actionCard: {
    flex: 1,
    minHeight: 104,
    borderRadius: 22,
    backgroundColor: 'rgba(13,11,9,0.36)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingHorizontal: 8,
  },
  actionPrimary: { backgroundColor: '#F8F1E8', borderColor: 'rgba(248,241,232,0.72)' },
  actionText: { fontFamily: Typography.fontFamily, color: '#F8F1E8', fontSize: Typography.caption, fontWeight: '700', textAlign: 'center' },
  actionPrimaryText: { fontFamily: Typography.fontFamily, color: '#0F0D0B', fontSize: Typography.caption, fontWeight: '700', textAlign: 'center' },
  slotRow: { gap: 10, paddingVertical: 16, alignItems: 'center' },
  slotPill: {
    minHeight: 42,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.13)',
    backgroundColor: 'rgba(248,241,232,0.07)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
  },
  slotPillActive: { backgroundColor: 'rgba(143,58,31,0.50)', borderColor: 'rgba(232,168,124,0.55)' },
  slotText: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.62)', fontSize: Typography.caption, fontWeight: '700' },
  slotTextActive: { color: '#FFFFFF' },
  photoThumb: { width: 64, height: 64, borderRadius: 18, marginBottom: 14, backgroundColor: 'rgba(248,241,232,0.08)' },
  loadingCard: {
    minHeight: 150,
    borderRadius: 20,
    backgroundColor: 'rgba(13,11,9,0.32)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  loadingText: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.72)', fontSize: 13, fontWeight: '700' },
  resultCard: {
    borderRadius: 28,
    backgroundColor: 'rgba(248,241,232,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.14)',
    padding: 16,
    marginTop: 2,
  },
  resultTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  resultTime: { fontFamily: Typography.fontFamily,
    alignSelf: 'flex-start',
    borderRadius: 999,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: 'rgba(13,11,9,0.30)',
    color: 'rgba(248,241,232,0.58)',
    fontSize: Typography.caption,
    fontWeight: '700',
  },
  editToggle: {
    minHeight: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(248,241,232,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.12)',
  },
  editToggleActive: {
    backgroundColor: 'rgba(143,58,31,0.48)',
    borderColor: 'rgba(232,168,124,0.50)',
  },
  editToggleText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: Typography.caption,
    fontWeight: '700',
  },
  resultTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.pageTitle, lineHeight: 30, fontWeight: '700', padding: 0, marginBottom: 8 },
  resultDescription: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.66)',
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    padding: 0,
    marginBottom: 14,
    minHeight: 38,
  },
  calorieCard: {
    minHeight: 94,
    borderRadius: 20,
    backgroundColor: 'rgba(13,11,9,0.38)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  calorieIcon: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: '#8F3A1F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricLabel: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.56)', fontSize: 13, fontWeight: '600' },
  calorieValue: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 38, lineHeight: 42, fontWeight: '700' },
  calorieInput: { fontFamily: Typography.fontFamily,
    minWidth: 112,
    color: '#FFFFFF',
    fontSize: 38,
    lineHeight: 42,
    fontWeight: '700',
    padding: 0,
  },
  macroRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  macroTile: {
    flex: 1,
    minHeight: 84,
    borderRadius: 18,
    backgroundColor: 'rgba(13,11,9,0.30)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.11)',
    padding: 10,
    justifyContent: 'center',
  },
  macroLabel: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.58)', fontSize: Typography.caption, fontWeight: '600', marginTop: 6 },
  macroValue: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.sectionTitle, fontWeight: '700', marginTop: 3 },
  macroEditRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: 2,
  },
  macroInput: { fontFamily: Typography.fontFamily,
    flex: 1,
    color: '#FFFFFF',
    fontSize: Typography.sectionTitle,
    fontWeight: '700',
    padding: 0,
    minWidth: 34,
  },
  macroUnit: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.54)',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  ingredientsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  ingredientsTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.cardTitle, fontWeight: '700' },
  confidence: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.46)', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  addIngredientBtn: {
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(143,58,31,0.48)',
    borderWidth: 1,
    borderColor: 'rgba(232,168,124,0.48)',
  },
  addIngredientText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: Typography.caption,
    fontWeight: '700',
  },
  ingredientRow: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: 'rgba(248,241,232,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.10)',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
    gap: 8,
  },
  ingredientLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, overflow: 'hidden' },
  ingredientName: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.label, fontWeight: '700', flexShrink: 1 },
  ingredientDot: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.35)', fontSize: Typography.label, fontWeight: '600', flexShrink: 0 },
  ingredientCal: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.50)', fontSize: 13, fontWeight: '600', flexShrink: 0 },
  ingredientRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  ingredientQty: { fontFamily: Typography.fontFamily, color: 'rgba(248,241,232,0.60)', fontSize: 13, fontWeight: '600', maxWidth: 110 },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 12,
    backgroundColor: 'rgba(15,13,11,0.92)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(248,241,232,0.10)',
  },
  secondaryBtn: {
    flex: 0.9,
    minHeight: 56,
    borderRadius: 22,
    backgroundColor: 'rgba(248,241,232,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.13)',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtnActive: {
    backgroundColor: 'rgba(143,58,31,0.46)',
    borderColor: 'rgba(232,168,124,0.46)',
  },
  secondaryBtnText: { fontFamily: Typography.fontFamily, color: '#F8F1E8', fontSize: 15, fontWeight: '600' },
  doneBtn: {
    flex: 1.1,
    minHeight: 56,
    borderRadius: 22,
    backgroundColor: '#8F3A1F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '600' },
  labelCameraWrap: { flex: 1, backgroundColor: '#000000' },
  labelCamera: { flex: 1 },
  labelCameraOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', paddingHorizontal: 10 },
  labelTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  floatingBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(13,11,9,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelBadge: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(13,11,9,0.62)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.14)',
  },
  labelBadgeText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  labelFrameWrap: { flex: 1, justifyContent: 'center' },
  foodFrame: { width: '94%', maxWidth: 420, aspectRatio: 1.05 },
  foodFrameHint: { marginTop: 12, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center' },
  labelFrame: {
    width: '100%',
    minHeight: '70%',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.36)',
    backgroundColor: 'rgba(13,11,9,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  corner: { position: 'absolute', width: 58, height: 58, borderColor: '#FFFFFF' },
  cornerTl: { top: 18, left: 18, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 18 },
  cornerTr: { top: 18, right: 18, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 18 },
  cornerBl: { bottom: 18, left: 18, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 18 },
  cornerBr: { bottom: 18, right: 18, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 18 },
  labelFrameTitle: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: Typography.body,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  labelFrameText: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.82)',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    marginTop: 8,
    textAlign: 'center',
    maxWidth: 260,
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  },
  captureWrap: { alignItems: 'center' },
  captureBtn: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: 'rgba(248,241,232,0.92)',
    borderWidth: 7,
    borderColor: 'rgba(13,11,9,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureBtnDisabled: { opacity: 0.55 },
  cameraStartingText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 12, marginTop: 8 },
  captureInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFFFFF' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
