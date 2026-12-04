import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { BrandName } from '@/components/BrandName';
import { useThemedStyles, useAppThemeColor } from '@/src/theme/AppTheme';
/**
 * ScanLabelScreen.tsx — SpiceStrong
 * Nutrition label scanner — scan any packaged food to check health quality.
 * - Reads nutrition facts from photo
 * - Health score (0-100) with color badges
 * - Protein density check (6.4g/100cal)
 * - Dietary restriction flags from user profile
 * - % of daily fitness targets
 * - Additive/processing level warnings
 * - AI health summary personalized to fitness goals
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Dimensions,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useAuth } from '@/src/auth/AuthProvider';
import { getDietaryRestrictions } from '../../services/dietaryService';
import { normalizeDietType, type DietType } from '../../src/utils/dietPreference';
import { getSavedMacroTargets } from '../../services/fitnessProfileService';
import { checkLimit, recordUsage, isPremium, type LimitCheck } from '../../services/subscriptionService';
import { trackEvent } from '../../services/analyticsService';
import { logScreenView } from '../../services/firebaseAnalytics';
import PaywallModal from '../../components/PaywallModal';
import { getProductTier, type TierInfo } from '../../src/data/proteinTiers';
import { PremiumScreen } from '../../components/PremiumScreen';
import { HomeButton } from '../../components/HomeButton';
import { ProcessingRing } from '../../components/ProcessingRing';
import { invokeAnthropicMessages } from '../../services/anthropicService';

const ANTHROPIC_MODEL = 'claude-sonnet-4-6';

async function fetchWithRetry(url: string, options: RequestInit, maxRetries = 2): Promise<Response> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, options);
    if (res.ok || res.status < 500 || attempt === maxRetries) return res;
    await new Promise(r => setTimeout(r, 1200 * (attempt + 1)));
  }
  return fetch(url, options);
}

const ORANGE = '#8F3A1F';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';
const GREEN = '#22C55E';
const YELLOW = '#F59E0B';
const RED = '#EF4444';

// Presentation for the veg/vegan diet badge shown on scan results.
const DIET_BADGE: Record<DietType, { emoji: string; label: string; color: string }> = {
  vegan: { emoji: '🌱', label: 'Vegan', color: '#16A34A' },
  vegetarian: { emoji: '🟢', label: 'Vegetarian', color: GREEN },
  'non-vegetarian': { emoji: '🔴', label: 'Non-Vegetarian', color: RED },
  unknown: { emoji: '⚪', label: "Can't confirm — check ingredients", color: '#9CA3AF' },
};

interface LabelData {
  productName: string;
  servingSize: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  saturatedFatG: number;
  transFatG: number;
  fiberG: number;
  sugarG: number;
  addedSugarG: number;
  sodiumMg: number;
  cholesterolMg: number;
  ingredients: string[];
  additives: string[];
  allergens: string[];
  dietType: DietType;
  dietReason: string;
}

interface HealthScore {
  total: number;
  proteinScore: number;
  sugarSodiumScore: number;
  processingScore: number;
  cleanScore: number;
  cleanFlags: string[];
  dietaryScore: number;
  color: string;
  label: string;
  emoji: string;
}

interface DailyTargetPct {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export default function ScanLabelScreen() {
  const themeColor = useAppThemeColor();
  const styles = useThemedStyles(baseStyles, [
    'labelCamWrap', 'labelCamFloatBtn', 'labelCamBadge', 'labelCamBadgeTxt',
    'labelCamFrame', 'labelCorner', 'labelCamTitle', 'labelCamSub',
    'labelCamCaptureWrap', 'labelCamCapBtn', 'labelCamCapInner', 'labelCamGalleryBtn', 'labelCamGalleryText',
  ]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const owner = useAuth().session?.user.id;
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  const mounted = useRef(true);
  const focusedRef = useRef(focused);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [barcodeScanned, setBarcodeScanned] = useState(false);
  const [barcodeReady, setBarcodeReady] = useState(false);
  const [barcodeLookupError, setBarcodeLookupError] = useState<string | null>(null);
  const scanLockRef = useRef(false);
  const barcodeOpenRef = useRef(false);
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [paywallCheck, setPaywallCheck] = useState<LimitCheck | null>(null);
  const [cameraPermission, requestCameraPermission, getCameraPermission] = useCameraPermissions();
  const labelCamRef = useRef<CameraView>(null);
  const cameraStartRetries = useRef(0);
  const [labelCamOpen, setLabelCamOpen] = useState(true);
  const [labelCamReady, setLabelCamReady] = useState(false);
  const [labelCamKey, setLabelCamKey] = useState(0);
  const [nativeCameraMounted, setNativeCameraMounted] = useState(false);
  const [cameraRestart, setCameraRestart] = useState(0);
  const [cameraClosing, setCameraClosing] = useState(false);
  const cameraGeneration = useRef(0);
  const [labelCamCapturing, setLabelCamCapturing] = useState(false);
  const [labelGalleryOpen, setLabelGalleryOpen] = useState(false);
  const [labelCameraError, setLabelCameraError] = useState<string | null>(null);
  const labelPhotoBusy = useRef(false);
  const photoOperation = useRef<{ id: number; kind: 'permission' | 'gallery' | 'capture' } | null>(null);
  const nextPhotoOperation = useRef(0);
  const analysisGeneration = useRef(0);
  const initialCameraRequested = useRef(false);
  const [labelData, setLabelData] = useState<LabelData | null>(null);
  const [healthScore, setHealthScore] = useState<HealthScore | null>(null);
  const [dietaryViolations, setDietaryViolations] = useState<string[]>([]);
  const [dailyPct, setDailyPct] = useState<DailyTargetPct | null>(null);
  const [aiSummary, setAiSummary] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [premium, setPremium] = useState(false);
  useEffect(() => {
    let active = true;
    isPremium().then(value => { if (active) setPremium(value); }).catch(() => { if (active) setPremium(false); });
    return () => { active = false; };
  }, [owner, labelData]);

  const releaseNativeCamera = useCallback(() => {
    cameraGeneration.current += 1;
    setNativeCameraMounted(false);
    setLabelCamReady(false);
    setLabelCamCapturing(false);
    if (photoOperation.current?.kind === 'capture') {
      photoOperation.current = null;
      labelPhotoBusy.current = false;
    }
  }, []);
  const cancelPhotoOperation = useCallback(() => {
    photoOperation.current = null;
    labelPhotoBusy.current = false;
    setLabelGalleryOpen(false);
    releaseNativeCamera();
  }, [releaseNativeCamera]);
  const currentPhotoOperation = (id: number, account: string | undefined) =>
    mounted.current && focusedRef.current && ownerRef.current === account && photoOperation.current?.id === id;

  useFocusEffect(useCallback(() => {
    focusedRef.current = true;
    setCameraClosing(false);
    cameraStartRetries.current = 0;
    setLabelCameraError(null);
    setCameraRestart(value => value + 1);
    return () => {
      focusedRef.current = false;
      barcodeOpenRef.current = false;
      setBarcodeOpen(false);
      cancelPhotoOperation();
    };
  }, [cancelPhotoOperation]));
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      analysisGeneration.current += 1;
      cameraGeneration.current += 1;
      photoOperation.current = null;
      labelPhotoBusy.current = false;
    };
  }, []);

  const previousOwner = useRef(owner);
  useEffect(() => {
    if (previousOwner.current === owner) return;
    previousOwner.current = owner;
    analysisGeneration.current += 1;
    cancelPhotoOperation();
    setImageUri(null); setLabelData(null); setHealthScore(null);
    setDietaryViolations([]); setDailyPct(null); setAiSummary(''); setError(null);
    setScanning(false); setPaywallVisible(false); setLabelCamOpen(true);
    setCameraRestart(value => value + 1);
  }, [owner, cancelPhotoOperation]);

  useEffect(() => { logScreenView('ScanLabelScreen'); }, []);
  useEffect(() => {
    barcodeOpenRef.current = barcodeOpen;
  }, [barcodeOpen]);

  useEffect(() => {
    if (!barcodeOpen) return;
    const timer = setTimeout(() => setBarcodeReady(true), 6000);
    return () => clearTimeout(timer);
  }, [barcodeOpen, barcodeScanned]);

  const pickImage = async (useCamera: boolean) => {
    if (!mounted.current || !focusedRef.current || labelPhotoBusy.current) return;
    const operation = ++nextPhotoOperation.current;
    const account = ownerRef.current;
    photoOperation.current = { id: operation, kind: useCamera ? 'permission' : 'gallery' };
    labelPhotoBusy.current = true;
    try {
      // Freemium limit check
      const limitResult = await checkLimit('scan');
      if (!currentPhotoOperation(operation, account)) return;
      if (!limitResult.allowed) { setPaywallCheck(limitResult); setPaywallVisible(true); return; }

      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
        base64: false,
      };
      if (useCamera) {
        setLabelCameraError(null);
        const perm = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
        if (!currentPhotoOperation(operation, account)) return;
        if (!perm.granted) { Alert.alert('Permission needed', 'Camera access is required.'); return; }
        cameraStartRetries.current = 0;
        releaseNativeCamera();
        setCameraClosing(false);
        setCameraRestart(value => value + 1);
        setLabelCamOpen(true);
        return;
      }
      // Present the system photo picker over this camera screen. Cancelling
      // returns here without mounting a separate upload/intro page.
      releaseNativeCamera();
      setLabelGalleryOpen(true);
      const result = await ImagePicker.launchImageLibraryAsync(opts);
      if (!currentPhotoOperation(operation, account)) return;
      if (!result.canceled && result.assets?.[0]) {
        setLabelCamOpen(false);
        setImageUri(result.assets[0].uri);
        setLabelData(null);
        setHealthScore(null);
        setError(null);
        setAiSummary('');
        void analyzeLabelImage(result.assets[0].uri);
      }
    } catch {
      if (currentPhotoOperation(operation, account)) Alert.alert('Could not open photos', 'Please try again or take a label photo.');
    } finally {
      if (photoOperation.current?.id === operation) {
        photoOperation.current = null;
        labelPhotoBusy.current = false;
        if (mounted.current) setLabelGalleryOpen(false);
      }
    }
  };

  const closeLabelCamera = useCallback(() => {
    cancelPhotoOperation();
    setCameraClosing(true);
    analysisGeneration.current += 1;
    // Keep the scanner frame, but release native camera ownership immediately.
    router.dismissTo('/screens/HomeHubScreen');
  }, [router, cancelPhotoOperation]);

  useFocusEffect(useCallback(() => {
    if (!labelCamOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeLabelCamera();
      return true;
    });
    return () => subscription.remove();
  }, [closeLabelCamera, labelCamOpen]));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setAppActive(state === 'active');
      if (state === 'active') {
        cameraStartRetries.current = 0;
        setCameraRestart(value => value + 1);
        void getCameraPermission().catch(() => {});
      } else {
        // Permission sheets and Photos may interrupt the app: release the native
        // preview while preserving their operation, but abandon an old capture.
        releaseNativeCamera();
      }
    });
    return () => subscription.remove();
  }, [getCameraPermission, releaseNativeCamera]);

  const restartLabelScan = () => {
    analysisGeneration.current += 1;
    cancelPhotoOperation();
    setScanning(false);
    setImageUri(null);
    setLabelData(null);
    setHealthScore(null);
    setError(null);
    setAiSummary('');
    setDietaryViolations([]);
    setDailyPct(null);
    setLabelCameraError(null);
    setCameraClosing(false);
    setLabelCamOpen(true);
    void pickImage(true);
  };

  useEffect(() => {
    if (initialCameraRequested.current) return;
    initialCameraRequested.current = true;
    void pickImage(true).catch(() => Alert.alert('Could not open scanner', 'Try Take Photo or Upload Photo.'));
    // Open once per visit, not after a result or permission-state update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const wantsNativeCamera = focused && appActive && labelCamOpen && !!cameraPermission?.granted
    && !labelGalleryOpen && !labelCameraError && !cameraClosing && !paywallVisible;
  useEffect(() => {
    releaseNativeCamera();
    if (!wantsNativeCamera) return;
    const session = cameraGeneration.current;
    setLabelCamKey(session);
    // Let the previous AVCaptureSession leave the native view hierarchy before
    // creating the next one; a key change alone can overlap native teardown.
    const timer = setTimeout(() => {
      if (mounted.current && focusedRef.current && cameraGeneration.current === session) setNativeCameraMounted(true);
    }, 180);
    return () => { clearTimeout(timer); releaseNativeCamera(); };
  }, [wantsNativeCamera, cameraRestart, releaseNativeCamera]);

  useEffect(() => {
    if (!wantsNativeCamera || !nativeCameraMounted || labelCamReady) return;
    const session = cameraGeneration.current;
    const timer = setTimeout(() => {
      if (cameraGeneration.current !== session || !focusedRef.current) return;
      if (cameraStartRetries.current < 1) {
        cameraStartRetries.current += 1;
        releaseNativeCamera();
        setCameraRestart(value => value + 1);
      } else {
        setLabelCameraError('The camera did not restart. Tap to try again or choose Photos.');
      }
    }, 8000);
    return () => clearTimeout(timer);
  }, [wantsNativeCamera, nativeCameraMounted, labelCamReady, labelCamKey, releaseNativeCamera]);

  const retryLabelCamera = () => {
    cancelPhotoOperation();
    cameraStartRetries.current = 0;
    setLabelCameraError(null);
    setCameraClosing(false);
    setLabelCamOpen(true);
    setCameraRestart(value => value + 1);
  };

  const captureLabel = async () => {
    if (!wantsNativeCamera || !nativeCameraMounted || labelCamKey !== cameraGeneration.current || !labelCamRef.current || !labelCamReady || labelPhotoBusy.current) return;
    const operation = ++nextPhotoOperation.current;
    const account = ownerRef.current;
    const session = cameraGeneration.current;
    photoOperation.current = { id: operation, kind: 'capture' };
    labelPhotoBusy.current = true;
    setLabelCamCapturing(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const photo = await Promise.race([
        labelCamRef.current.takePictureAsync({ quality: 0.75, base64: false, skipProcessing: false }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Camera capture timed out.')), 12000); }),
      ]);
      if (!currentPhotoOperation(operation, account) || cameraGeneration.current !== session) return;
      if (photo?.uri) {
        releaseNativeCamera();
        setLabelCamOpen(false);
        setImageUri(photo.uri);
        setLabelData(null);
        setHealthScore(null);
        setError(null);
        setAiSummary('');
        void analyzeLabelImage(photo.uri);
      } else throw new Error('No photo captured.');
    } catch {
      if (currentPhotoOperation(operation, account) && cameraGeneration.current === session) {
        retryLabelCamera();
        Alert.alert('Capture failed', 'The camera has been reset. Please try again or choose Photos.');
      }
    } finally {
      clearTimeout(timer);
      if (photoOperation.current?.id === operation) {
        photoOperation.current = null;
        labelPhotoBusy.current = false;
        if (mounted.current) setLabelCamCapturing(false);
      }
    }
  };

  const analyzeLabelImage = async (uri: string) => {
    const generation = ++analysisGeneration.current;
    const account = ownerRef.current;
    const current = () => mounted.current && analysisGeneration.current === generation && ownerRef.current === account;
    let extractedLabel = false;
    setLabelData(null);
    setHealthScore(null);
    setDietaryViolations([]);
    setDailyPct(null);
    setAiSummary('');
    setScanning(true);
    setError(null);
    setBarcodeLookupError(null);
    try {
      const access = await checkLimit('scan');
      if (!current()) return;
      if (!access.allowed) {
        releaseNativeCamera(); setCameraRestart(value => value + 1); setLabelCamOpen(true);
        setPaywallCheck(access); setPaywallVisible(true); return;
      }
      // Compress image
      const manipulated = await manipulateAsync(
        uri,
        [{ resize: { width: 1600 } }],
        { compress: 0.85, format: SaveFormat.JPEG, base64: true },
      );
      const b64 = manipulated.base64;
      if (!current()) return;
      if (!b64) throw new Error('IMAGE_PREPARATION_FAILED');

      // Step 1: Extract label data
      const data = await invokeAnthropicMessages({
        model: ANTHROPIC_MODEL,
        max_tokens: 3000,
        system: `You are a nutrition label reader. Extract ALL information from this nutrition facts label photo.

Return ONLY this JSON:
{
  "identified": true,
  "productName": "Product name if visible, or 'Unknown Product'",
  "servingSize": "e.g. 1 cup (240ml)",
  "calories": number,
  "proteinG": number,
  "carbsG": number,
  "fatG": number,
  "saturatedFatG": number,
  "transFatG": number,
  "fiberG": number,
  "sugarG": number,
  "addedSugarG": number,
  "sodiumMg": number,
  "cholesterolMg": number,
  "ingredients": ["ingredient1", "ingredient2"],
  "additives": ["Red 40", "Sodium Benzoate"],
  "allergens": ["milk", "soy", "wheat"],
  "dietType": "vegan" | "vegetarian" | "non-vegetarian" | "unknown",
  "dietReason": "Short reason, e.g. 'Contains gelatin' or 'All plant-based ingredients'"
}

If the image is NOT a nutrition label, return: {"identified": false}

Rules:
- Read EXACT values from the label — do not estimate
- Use per-serving values
- CRITICAL: Read the ENTIRE ingredients list — this is just as important as the nutrition numbers. Look for the fine print text that starts with "Ingredients:" and list EVERY single ingredient.
- Separate out additives from the ingredients: artificial colors (Red 40, Yellow 5, Blue 1), preservatives (sodium benzoate, potassium sorbate, BHA, BHT), artificial sweeteners (sucralose, aspartame, acesulfame potassium), emulsifiers, and chemical-sounding additives go in "additives"
- List allergen warnings in "allergens" (look for "Contains:" or bold allergens in ingredients)
- If ingredients text is visible but hard to read, try your best — partial extraction is better than empty
- DIET CLASSIFICATION (dietType) — be careful and honest:
  - "non-vegetarian": contains any meat, poultry, fish, seafood, or animal-derived ingredient like gelatin, rennet (non-microbial), carmine/cochineal (E120), lard, tallow, isinglass, anchovy, fish sauce, animal fat, L-cysteine from feathers/hair.
  - "vegetarian": no meat/fish, but contains dairy, eggs, honey, or other animal-byproducts that are acceptable to vegetarians (milk, cheese, whey, casein, butter, ghee, egg, honey).
  - "vegan": contains NO animal-derived ingredients at all — fully plant-based.
  - "unknown": ONLY use when an ingredient is genuinely ambiguous and you cannot tell its source (e.g. "natural flavors", "mono- and diglycerides", unspecified "lecithin", "vitamin D3", "enzymes"). When unsure, prefer "unknown" over guessing "vegan". NEVER label something "vegan" unless you are confident.
  - dietReason: one short phrase naming the deciding ingredient(s) or "All plant-based ingredients".`,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
            { type: 'text', text: 'Read this nutrition label. Extract all values, ingredients, additives, and allergens.' },
          ],
        }],
      });
      const text = (Array.isArray(data.content) ? data.content : [])
        .filter((block: any) => block.type === 'text' && typeof block.text === 'string')
        .map((block: any) => block.text).join('\n').trim();
      if (data.stop_reason === 'max_tokens') throw new Error('LABEL_RESPONSE_INCOMPLETE');
      const jsonStart = text.indexOf('{');
      const jsonEnd = text.lastIndexOf('}');
      if (jsonStart < 0 || jsonEnd < jsonStart) throw new Error('LABEL_RESPONSE_INVALID');
      let parsed: any;
      try { parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1)); }
      catch { throw new Error('LABEL_RESPONSE_INVALID'); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('LABEL_RESPONSE_INVALID');
      const stringList = (value: unknown): string[] => Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string')
        : typeof value === 'string' ? value.split(/[,;]/).map(item => item.trim()).filter(Boolean) : [];

      if (!parsed.identified) {
        setError('This doesn\'t look like a nutrition label. Try a clearer photo of the Nutrition Facts panel.');
        setScanning(false);
        return;
      }

      if (['calories', 'proteinG', 'carbsG', 'fatG'].some(key =>
        parsed[key] == null || parsed[key] === '' || !Number.isFinite(Number(parsed[key])) || Number(parsed[key]) < 0
      )) {
        throw new Error('LABEL_RESPONSE_INCOMPLETE');
      }

      if (!current()) return;
      const label: LabelData = {
        productName: parsed.productName || 'Unknown Product',
        servingSize: parsed.servingSize || '',
        calories: Number(parsed.calories) || 0,
        proteinG: Number(parsed.proteinG) || 0,
        carbsG: Number(parsed.carbsG) || 0,
        fatG: Number(parsed.fatG) || 0,
        saturatedFatG: Number(parsed.saturatedFatG) || 0,
        transFatG: Number(parsed.transFatG) || 0,
        fiberG: Number(parsed.fiberG) || 0,
        sugarG: Number(parsed.sugarG) || 0,
        addedSugarG: Number(parsed.addedSugarG) || 0,
        sodiumMg: Number(parsed.sodiumMg) || 0,
        cholesterolMg: Number(parsed.cholesterolMg) || 0,
        ingredients: stringList(parsed.ingredients),
        additives: stringList(parsed.additives),
        allergens: stringList(parsed.allergens),
        dietType: normalizeDietType(parsed.dietType),
        dietReason: typeof parsed.dietReason === 'string' ? parsed.dietReason : '',
      };
      setLabelData(label);
      await recordUsage('scan');
      if (!current()) return;
      trackEvent('scan_label', {
        screen: 'ScanLabelScreen',
        metadata: { method: 'photo', dietType: label.dietType },
      });

      // Step 2: Calculate health score
      const score = calculateHealthScore(label);
      setHealthScore(score);
      extractedLabel = true;

      // Step 3: Check dietary restrictions
      const dietary = await getDietaryRestrictions().catch(() => null);
      if (!current()) return;
      const violations = dietary ? checkDietaryViolations(label, dietary) : [];
      setDietaryViolations(violations);

      // Step 4: Calculate % of daily targets
      const targets = await getSavedMacroTargets().catch(() => null);
      if (!current()) return;
      if (targets) {
        setDailyPct({
          calories: Math.round((label.calories / targets.calories) * 100),
          proteinG: Math.round((label.proteinG / targets.proteinG) * 100),
          carbsG: Math.round((label.carbsG / targets.carbsG) * 100),
          fatG: Math.round((label.fatG / targets.fatG) * 100),
        });
      }

      // Step 5: Generate AI health summary
      if (!await isPremium() || !current()) return;
      const summaryData = await invokeAnthropicMessages({
        model: ANTHROPIC_MODEL,
        max_tokens: 300,
        messages: [{ role: 'user', content: `You are a fitness nutrition expert. Give a 2-3 sentence health assessment of this product for someone focused on high-protein fitness nutrition.

Product: ${label.productName}
Per serving (${label.servingSize}): ${label.calories} cal, ${label.proteinG}g protein, ${label.carbsG}g carbs, ${label.fatG}g fat, ${label.sugarG}g sugar, ${label.sodiumMg}mg sodium
Protein density: ${label.calories > 0 ? ((label.proteinG / label.calories) * 100).toFixed(1) : 0}g per 100 cal (SpiceStrong standard: 6.4)
Additives: ${label.additives.length > 0 ? label.additives.join(', ') : 'None detected'}
${violations.length > 0 ? `Dietary violations: ${violations.join(', ')}` : ''}

Be direct. Start with ✅ if good choice or ⚠️ if concerning. Mention specific numbers.` }],
      });
      if (current()) setAiSummary(summaryData.content?.[0]?.text || '');
    } catch (err: any) {
      if (!current()) return;
      console.error('[SpiceStrong] Label scan failed:', err);
      const msg = err?.message || '';
      if (extractedLabel) {
        setAiSummary('Your label was read successfully. The additional health assessment is temporarily unavailable.');
      } else if (/IMAGE_PREPARATION_FAILED/.test(msg)) {
        setError('Could not prepare this photo. Please take another photo or choose one from your gallery.');
      } else if (/LABEL_RESPONSE_|JSON/i.test(msg)) {
        setError('The scan returned an incomplete result. Try the same photo again, or take a closer photo of the Nutrition Facts panel.');
      } else if (/network|fetch|timeout|connection/i.test(msg)) {
        setError('Could not connect to the scanning service. Check your internet connection and try again.');
      } else {
        setError('The scanning service is temporarily unavailable. Please try again shortly.');
      }
    } finally {
      if (current()) setScanning(false);
    }
  };

  // Map Open Food Facts ingredients-analysis tags → our DietType.
  const dietTypeFromOFFTags = (tags?: string[]): DietType => {
    if (!Array.isArray(tags)) return 'unknown';
    if (tags.includes('en:non-vegetarian')) return 'non-vegetarian';
    if (tags.includes('en:vegan')) return 'vegan';
    if (tags.includes('en:vegetarian')) return 'vegetarian';
    return 'unknown';
  };

  // ── Health Score Calculation ──
  // ── Barcode lookup via Edamam Food Database ──
  const handleBarcodeScan = async (barcode: string) => {
    if (scanLockRef.current) return;
    // Freemium limit check
    const limitResult = await checkLimit('scan');
    if (!limitResult.allowed) { setPaywallCheck(limitResult); setPaywallVisible(true); setBarcodeOpen(false); return; }

    scanLockRef.current = true;
    setBarcodeScanned(true);
    // Keep camera visible during lookup — only close on success
    setScanning(true);
    setError(null);

    try {
      const appId = process.env.EXPO_PUBLIC_EDAMAM_FOOD_APP_ID;
      const appKey = process.env.EXPO_PUBLIC_EDAMAM_FOOD_APP_KEY;
      if (!appId || !appKey) throw new Error('Edamam Food DB keys not configured');

      console.log(`[SpiceStrong] Barcode lookup: ${barcode}`);

      let label: LabelData | null = null;

      // ── Check Supabase cache first (instant, free) ──
      try {
        const { supabase } = require('../../services/supabase');
        const { data: cached } = await supabase.from('barcode_cache').select('*').eq('barcode', barcode).maybeSingle();
        if (cached && cached.product_name) {
          console.log(`[SpiceStrong] Barcode cache HIT: ${cached.product_name}`);
          label = {
            productName: cached.product_name,
            servingSize: cached.serving_size || '1 serving',
            calories: cached.calories || 0,
            proteinG: cached.protein_g || 0,
            carbsG: cached.carbs_g || 0,
            fatG: cached.fat_g || 0,
            saturatedFatG: cached.saturated_fat_g || 0,
            transFatG: cached.trans_fat_g || 0,
            fiberG: cached.fiber_g || 0,
            sugarG: cached.sugar_g || 0,
            addedSugarG: 0,
            sodiumMg: cached.sodium_mg || 0,
            cholesterolMg: cached.cholesterol_mg || 0,
            ingredients: cached.ingredients || [],
            additives: cached.additives || [],
            allergens: cached.allergens || [],
            dietType: normalizeDietType(cached.diet_type),
            dietReason: cached.diet_reason || '',
          };
        }
      } catch (e) {
        console.log('[SpiceStrong] Barcode cache lookup failed (non-blocking):', e);
      }

      // Helper: scale per-100g values to per-serving
      const scale100gToServing = (per100g: number, servingGrams: number) =>
        Math.round((per100g * servingGrams / 100) * 10) / 10;

      // ── Try Edamam Food Database (only if not cached) ──
      if (!label) try {
        const url = `https://api.edamam.com/api/food-database/v2/parser?app_id=${appId}&app_key=${appKey}&upc=${barcode}`;
        const res = await fetch(url);
        console.log(`[SpiceStrong] Edamam status: ${res.status}`);
        if (res.status === 429) console.warn('[SpiceStrong] Edamam RATE LIMIT hit — check your monthly quota at developer.edamam.com');
        if (res.ok) {
          const data = await res.json();
          if (data.hints && data.hints.length > 0) {
            const food = data.hints[0].food;
            const nutrients = food.nutrients || {};
            // Edamam nutrients are per 100g; convert to per-serving
            const servingInfo = food.servingSizes?.[0];
            const servingG = servingInfo?.quantity || 100;
            const servingLabel = servingInfo?.label || '100g';
            label = {
              productName: food.label || food.knownAs || 'Unknown Product',
              servingSize: servingLabel,
              calories: Math.round((nutrients.ENERC_KCAL || 0) * servingG / 100),
              proteinG: scale100gToServing(nutrients.PROCNT || 0, servingG),
              carbsG: scale100gToServing(nutrients.CHOCDF || 0, servingG),
              fatG: scale100gToServing(nutrients.FAT || 0, servingG),
              saturatedFatG: scale100gToServing(nutrients.FASAT || 0, servingG),
              transFatG: scale100gToServing(nutrients.FATRN || 0, servingG),
              fiberG: scale100gToServing(nutrients.FIBTG || 0, servingG),
              sugarG: scale100gToServing(nutrients.SUGAR || 0, servingG),
              addedSugarG: 0,
              sodiumMg: Math.round((nutrients.NA || 0) * servingG / 100),
              cholesterolMg: Math.round((nutrients.CHOLE || 0) * servingG / 100),
              ingredients: [],
              additives: [],
              allergens: food.foodContentsLabel ? food.foodContentsLabel.split(/[,;]/).map((s: string) => s.trim()).filter(Boolean) : [],
              dietType: 'unknown',
              dietReason: '',
            };
            console.log(`[SpiceStrong] Edamam hit: ${label.productName} (serving: ${servingG}g)`);
          }
        }
      } catch (e) {
        console.log('[SpiceStrong] Edamam lookup failed, trying fallback', e);
      }

      // ── Fallback: Open Food Facts (free, huge barcode DB) ──
      if (!label) {
        try {
          const offRes = await fetch(`https://world.openfoodfacts.org/api/v0/product/${barcode}.json`);
          if (offRes.ok) {
            const offData = await offRes.json();
            if (offData.status === 1 && offData.product) {
              const p = offData.product;
              const n = p.nutriments || {};
              // Prefer per-serving fields; fall back to scaling per-100g
              const hasServing = !!(n['energy-kcal_serving'] || n.proteins_serving);
              const servingG = parseFloat(p.serving_quantity) || 100;
              label = {
                productName: p.product_name || p.generic_name || 'Unknown Product',
                servingSize: p.serving_size || p.quantity || '100g',
                calories: Math.round(hasServing
                  ? (n['energy-kcal_serving'] || (n.energy_serving ? n.energy_serving / 4.184 : 0))
                  : ((n['energy-kcal_100g'] || (n.energy_100g ? n.energy_100g / 4.184 : 0)) * servingG / 100)),
                proteinG: hasServing
                  ? Math.round((n.proteins_serving || 0) * 10) / 10
                  : scale100gToServing(n.proteins_100g || 0, servingG),
                carbsG: hasServing
                  ? Math.round((n.carbohydrates_serving || 0) * 10) / 10
                  : scale100gToServing(n.carbohydrates_100g || 0, servingG),
                fatG: hasServing
                  ? Math.round((n.fat_serving || 0) * 10) / 10
                  : scale100gToServing(n.fat_100g || 0, servingG),
                saturatedFatG: hasServing
                  ? Math.round((n['saturated-fat_serving'] || 0) * 10) / 10
                  : scale100gToServing(n['saturated-fat_100g'] || 0, servingG),
                transFatG: hasServing
                  ? Math.round((n['trans-fat_serving'] || 0) * 10) / 10
                  : scale100gToServing(n['trans-fat_100g'] || 0, servingG),
                fiberG: hasServing
                  ? Math.round((n.fiber_serving || 0) * 10) / 10
                  : scale100gToServing(n.fiber_100g || 0, servingG),
                sugarG: hasServing
                  ? Math.round((n.sugars_serving || 0) * 10) / 10
                  : scale100gToServing(n.sugars_100g || 0, servingG),
                addedSugarG: 0,
                sodiumMg: hasServing
                  ? Math.round((n.sodium_serving || 0) * 1000)
                  : Math.round((n.sodium_100g || 0) * 1000 * servingG / 100),
                cholesterolMg: hasServing
                  ? Math.round((n.cholesterol_serving || 0) * 1000)
                  : Math.round((n.cholesterol_100g || 0) * 1000 * servingG / 100),
                ingredients: p.ingredients_text ? p.ingredients_text.split(/[,;]/).map((s: string) => s.trim()).filter(Boolean) : [],
                additives: p.additives_tags ? p.additives_tags.map((t: string) => t.replace('en:', '')) : [],
                allergens: p.allergens_tags ? p.allergens_tags.map((t: string) => t.replace('en:', '')) : [],
                dietType: dietTypeFromOFFTags(p.ingredients_analysis_tags),
                dietReason: '',
              };
              console.log(`[SpiceStrong] Open Food Facts hit: ${label.productName} (serving: ${p.serving_size || 'per 100g'})`);
            }
          }
        } catch (e) {
          console.log('[SpiceStrong] Open Food Facts lookup failed', e);
        }
      }

      if (!label) throw new Error('not_food');

      // Save to Supabase cache (non-blocking, saves cost for future scans)
      try {
        const { supabase } = require('../../services/supabase');
        supabase.from('barcode_cache').upsert({
          barcode,
          product_name: label.productName,
          serving_size: label.servingSize,
          calories: label.calories,
          protein_g: label.proteinG,
          carbs_g: label.carbsG,
          fat_g: label.fatG,
          saturated_fat_g: label.saturatedFatG,
          trans_fat_g: label.transFatG,
          fiber_g: label.fiberG,
          sugar_g: label.sugarG,
          sodium_mg: label.sodiumMg,
          cholesterol_mg: label.cholesterolMg,
          ingredients: label.ingredients,
          additives: label.additives,
          allergens: label.allergens,
          diet_type: label.dietType,
          diet_reason: label.dietReason,
          source: 'api',
        }, { onConflict: 'barcode' }).then(({ error }: any) => {
          if (error) console.warn('[SpiceStrong] Barcode cache save failed:', error.message);
          else console.log(`[SpiceStrong] Barcode cached: ${barcode} → ${label!.productName}`);
        });
      } catch {}

      // Lookup succeeded — close the camera and show results
      scanLockRef.current = true;
      setBarcodeOpen(false);
      setBarcodeLookupError(null);
      setLabelData(label);
      await recordUsage('scan');
      trackEvent('scan_label', { screen: 'ScanLabelScreen', metadata: { method: 'barcode', dietType: label.dietType } });
      const score = calculateHealthScore(label);
      setHealthScore(score);

      // Secondary enrichment — don't let failures here trigger the "not found" alert
      try {
        const dietary = await getDietaryRestrictions();
        setDietaryViolations(checkDietaryViolations(label, dietary));
      } catch (e) { console.log('[SpiceStrong] Dietary check failed', e); }

      try {
        const targets = await getSavedMacroTargets();
        if (targets) {
          setDailyPct({
            calories: Math.round((label.calories / targets.calories) * 100),
            proteinG: Math.round((label.proteinG / targets.proteinG) * 100),
            carbsG: Math.round((label.carbsG / targets.carbsG) * 100),
            fatG: Math.round((label.fatG / targets.fatG) * 100),
          });
        }
      } catch (e) { console.log('[SpiceStrong] Macro targets failed', e); }

      try {
        if (!await isPremium()) return;
        const sd = await invokeAnthropicMessages({
          model: ANTHROPIC_MODEL,
          max_tokens: 300,
          messages: [{ role: 'user', content: `You are a brutally honest fitness nutritionist. Assess this product using the Protein Source Quality framework below.

PROTEIN TIER SYSTEM:
- S-Tier (Supreme): Highest protein, very low fat/calories. Examples: chicken breast, turkey, tuna in water, whey isolate, egg whites.
- A-Tier (Excellent): Very high quality, slightly less lean. Examples: lean ground beef 93/7, shrimp, non-fat Greek yogurt, white fish, cottage cheese, tofu.
- B-Tier (Good): Good protein but more fat or lower density. Examples: whole eggs, salmon, lean pork, lamb, lentils.
- C-Tier (Average): Protein with significant fats/carbs. Examples: protein bars, ground beef 80/20, beans, cheese.
- D-Tier (Low): Perceived as protein but primarily fat. Examples: peanut butter, nuts, sausage, bacon.
- F-Tier (Skip): Low protein, high fat/sugar. Examples: hot dogs, fried chicken, nuggets, processed junk.

PRODUCT: ${label.productName}
Per serving: ${label.calories} cal, ${label.proteinG}g protein, ${label.carbsG}g carbs, ${label.fatG}g fat, ${label.sugarG}g sugar, ${label.sodiumMg}mg sodium
Protein density: ${label.calories > 0 ? ((label.proteinG / label.calories) * 100).toFixed(1) : 0}g per 100 cal
Calories per 25g protein: ${label.proteinG > 0 ? Math.round((25 / label.proteinG) * label.calories) : 'N/A (no protein)'}

Give a 2-3 sentence verdict. Include:
- Which tier this product falls into (S/A/B/C/D)
- Calories needed to get 25g protein from this product
- Whether this helps or hurts fitness goals — be direct, no sugarcoating
Start with ✅ if good (S/A tier) or ⚠️ if concerning (B or below).` }],
        });
        setAiSummary(sd.content?.[0]?.text || '');
      } catch (e) { console.log('[SpiceStrong] AI summary failed', e); }
    } catch (err: any) {
      if (!barcodeOpenRef.current) return;
      setBarcodeScanned(false);
      setBarcodeReady(false);
      scanLockRef.current = false;
      if (err?.message === 'not_food') {
        setBarcodeLookupError('Product not found — try scanning the label photo instead.');
      } else {
        console.error('[SpiceStrong] Barcode lookup error:', err?.message);
        setBarcodeLookupError('Lookup failed — try again or scan the label photo.');
      }
    } finally {
      setScanning(false);
    }
  };

  function calculateHealthScore(label: LabelData): HealthScore {
    // Protein density score (40%)
    const density = label.calories > 0 ? (label.proteinG / label.calories) * 100 : 0;
    const proteinScore = Math.min(100, Math.round((density / 6.4) * 100));

    // Sugar & sodium score (25%)
    // WHO: <25g added sugar/day, <2000mg sodium/day
    const sugarPenalty = Math.min(100, Math.round((label.sugarG / 12) * 100)); // 12g per serving = bad
    const sodiumPenalty = Math.min(100, Math.round((label.sodiumMg / 800) * 100)); // 800mg per serving = bad
    const sugarSodiumScore = Math.max(0, 100 - Math.round((sugarPenalty + sodiumPenalty) / 2));

    // Processing score (15%)
    const additiveCount = label.additives.length;
    const hasIngredients = label.ingredients.length > 0;
    const processingScore = additiveCount === 0
      ? (hasIngredients ? 100 : 70)
      : additiveCount <= 2 ? 70 : additiveCount <= 5 ? 40 : 10;

    // Clean Ingredients score (20%) — Bobby Approved style
    // Scans ingredients + additives for harmful compounds
    const allIngredientText = [...label.ingredients, ...label.additives].join(' ').toLowerCase();
    const cleanFlags: string[] = [];
    let cleanPenalty = 0;

    // Seed oils (refined industrial oils — inflammatory)
    const seedOils = ['canola', 'soybean oil', 'sunflower oil', 'safflower', 'corn oil', 'grapeseed', 'cottonseed', 'vegetable oil', 'rapeseed'];
    seedOils.forEach((oil) => {
      if (allIngredientText.includes(oil)) { cleanFlags.push(`Seed oil (${oil})`); cleanPenalty += 15; }
    });

    // High-fructose corn syrup
    if (/high.fructose|hfcs|corn syrup/i.test(allIngredientText)) { cleanFlags.push('High-fructose corn syrup'); cleanPenalty += 25; }

    // Artificial sweeteners
    const sweeteners = ['sucralose', 'aspartame', 'acesulfame', 'saccharin', 'neotame', 'advantame'];
    sweeteners.forEach((s) => {
      if (allIngredientText.includes(s)) { cleanFlags.push(`Artificial sweetener (${s})`); cleanPenalty += 15; }
    });

    // Artificial colors
    const colors = ['red 40', 'red #40', 'yellow 5', 'yellow #5', 'yellow 6', 'blue 1', 'blue #1', 'fd&c'];
    colors.forEach((c) => {
      if (allIngredientText.includes(c)) { cleanFlags.push(`Artificial color (${c})`); cleanPenalty += 20; }
    });

    // Preservatives
    const preservatives = ['bha', 'bht', 'tbhq', 'sodium benzoate', 'potassium sorbate', 'sodium nitrite', 'sodium nitrate'];
    preservatives.forEach((p) => {
      if (allIngredientText.includes(p)) { cleanFlags.push(`Preservative (${p})`); cleanPenalty += 10; }
    });

    // Natural flavors (vague, often hides chemicals)
    if (/natural flavor|artificial flavor/i.test(allIngredientText)) { cleanFlags.push('"Natural flavors"'); cleanPenalty += 5; }

    // Other flags
    if (allIngredientText.includes('carrageenan')) { cleanFlags.push('Carrageenan'); cleanPenalty += 5; }
    if (allIngredientText.includes('maltodextrin')) { cleanFlags.push('Maltodextrin'); cleanPenalty += 5; }
    if (allIngredientText.includes('monosodium glutamate') || allIngredientText.includes('msg')) { cleanFlags.push('MSG'); cleanPenalty += 5; }

    // If no ingredients were read, give a neutral 70 (can't assess)
    const cleanScore = !hasIngredients
      ? 70
      : Math.max(0, 100 - cleanPenalty);

    // Dietary compliance score (10%)
    const dietaryScore = 100;

    const total = Math.round(
      proteinScore * 0.35 +
      sugarSodiumScore * 0.20 +
      processingScore * 0.15 +
      cleanScore * 0.20 +
      dietaryScore * 0.10
    );

    let color = GREEN, label2 = 'Excellent', emoji = '🟢';
    if (total < 75) { color = YELLOW; label2 = 'Good'; emoji = '🟡'; }
    if (total < 50) { color = ORANGE; label2 = 'Poor'; emoji = '🟠'; }
    if (total < 20) { color = RED; label2 = 'Bad'; emoji = '🔴'; }

    return { total, proteinScore, sugarSodiumScore, processingScore, cleanScore, cleanFlags, dietaryScore, color, label: label2, emoji };
  }

  // ── Dietary Restriction Check ──
  function checkDietaryViolations(label: LabelData, dietary: { dietaryTags: string[]; allergenTags: string[] }): string[] {
    const violations: string[] = [];
    const allText = [...label.ingredients, ...label.allergens].join(' ').toLowerCase();

    for (const tag of dietary.allergenTags) {
      const t = tag.toLowerCase();
      if (t.includes('gluten') && /wheat|barley|rye|gluten/i.test(allText)) violations.push(`Contains gluten (you selected Gluten free)`);
      if (t.includes('dairy') && /milk|cream|cheese|butter|whey|casein|lactose/i.test(allText)) violations.push(`Contains dairy (you selected Dairy free)`);
      if (t.includes('nut') && /almond|cashew|walnut|peanut|pistachio|hazelnut|pecan/i.test(allText)) violations.push(`Contains nuts (you selected Nut free)`);
      if (t.includes('soy') && /soy|soybean|tofu|edamame/i.test(allText)) violations.push(`Contains soy (you selected Soy free)`);
      if (t.includes('egg') && /egg/i.test(allText)) violations.push(`Contains egg (you selected Egg free)`);
      if (t.includes('shellfish') && /shrimp|prawn|crab|lobster/i.test(allText)) violations.push(`Contains shellfish (you selected Shellfish free)`);
      if (t.includes('vegetarian') && /meat|chicken|beef|pork|fish|gelatin/i.test(allText)) violations.push(`Contains animal products (you selected Vegetarian)`);
      if (t.includes('vegan') && /milk|cream|cheese|egg|honey|whey|casein|gelatin/i.test(allText)) violations.push(`Contains animal-derived ingredients (you selected Vegan)`);
    }

    return violations;
  }

  // ── Processing Level Badge ──
  function getProcessingLevel(additives: string[]): { label: string; color: string; emoji: string } {
    if (additives.length === 0) return { label: 'Clean', color: themeColor(GREEN), emoji: '🌿' };
    if (additives.length <= 2) return { label: 'Moderate', color: themeColor(YELLOW), emoji: '⚡' };
    return { label: 'Ultra-Processed', color: themeColor(RED), emoji: '🏭' };
  }

  // The camera is the scanner screen, not a modal over a landing page.
  if (labelCamOpen) return (
    <View style={styles.labelCamWrap}>
      {wantsNativeCamera && nativeCameraMounted && <CameraView key={labelCamKey} ref={labelCamRef} style={styles.labelCamFull} facing="back"
        onCameraReady={() => {
          if (!focusedRef.current || labelCamKey !== cameraGeneration.current) return;
          cameraStartRetries.current = 0; setLabelCamReady(true);
        }}
        onMountError={() => {
          if (!focusedRef.current || labelCamKey !== cameraGeneration.current) return;
          releaseNativeCamera(); setLabelCameraError('The camera could not start. Try again or choose Photos.');
        }} />}
      <View style={styles.labelCamOverlay}>
        <View style={[styles.labelCamTopRow, { paddingTop: insets.top + 6 }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close scanner and go home" disabled={labelGalleryOpen} style={styles.labelCamFloatBtn} onPress={closeLabelCamera} activeOpacity={0.82}>
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.labelCamBadge}>
            <Text style={{ fontFamily: Typography.fontFamily, fontSize: Typography.body }}>🔍</Text>
            <Text style={styles.labelCamBadgeTxt}>Nutrition Label</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Choose an existing label photo" disabled={labelCamCapturing || labelGalleryOpen}
            onPress={() => { void pickImage(false); }} style={styles.labelCamGalleryBtn}>
            <Ionicons name="images-outline" size={21} color="#FFFFFF" />
            <Text style={styles.labelCamGalleryText}>Photos</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.labelCamFrameWrap}>
          <View style={styles.labelCamFrame}>
            <View style={[styles.labelCorner, { top: 16, left: 16, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 6 }]} />
            <View style={[styles.labelCorner, { top: 16, right: 16, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 6 }]} />
            <View style={[styles.labelCorner, { bottom: 16, left: 16, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 6 }]} />
            <View style={[styles.labelCorner, { bottom: 16, right: 16, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 6 }]} />
          </View>
        </View>
        <View style={[styles.labelCamCaptureWrap, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          <Text style={styles.labelCamTitle}>Keep the full label in view</Text>
          <Text style={styles.labelCamSub}>Include Nutrition Facts, Ingredients and “Contains”. Hold steady and avoid glare.</Text>
          {!cameraPermission?.granted && <TouchableOpacity accessibilityRole="button" onPress={() => {
            if (cameraPermission?.canAskAgain === false) void Linking.openSettings().catch(() => Alert.alert('Open Settings', 'Allow camera access for SpiceStrong in your device settings.'));
            else void pickImage(true);
          }}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, padding: 12 }}>{cameraPermission?.canAskAgain === false ? 'Open Settings for camera access' : 'Allow Camera Access'}</Text></TouchableOpacity>}
          {labelCameraError && <TouchableOpacity accessibilityRole="button" onPress={retryLabelCamera}><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, padding: 10 }}>{labelCameraError}</Text></TouchableOpacity>}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Take label photo"
            style={[styles.labelCamCapBtn, (!labelCamReady || labelCamCapturing || labelGalleryOpen) && styles.labelCamCapBtnDisabled]}
            onPress={captureLabel}
            disabled={!labelCamReady || labelCamCapturing || labelGalleryOpen}
            activeOpacity={0.82}
          >
            <View style={styles.labelCamCapInner} />
          </TouchableOpacity>
        </View>
      </View>
      <PaywallModal visible={paywallVisible} onClose={() => setPaywallVisible(false)} limitCheck={paywallCheck} onUpgrade={() => { setPaywallVisible(false); isPremium().then(setPremium).catch(() => setPremium(false)); }} />
    </View>
  );

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <HeaderFrame style={styles.header}>
        <BackButton style={styles.backBtn} onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} />
        <Text style={styles.headerTitle}>Scan Label</Text>
        <HomeButton />
      </HeaderFrame>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>

        {/* Barcode Scanner Modal */}
        <Modal visible={barcodeOpen} animationType="slide" onRequestClose={() => setBarcodeOpen(false)}>
          <View style={styles.barcodeContainer}>
            {barcodeOpen && focused && appActive && <CameraView
              style={styles.barcodeCamera}
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39'] }}
              onBarcodeScanned={(!barcodeReady || barcodeScanned) ? undefined : (result) => {
                if (result.data && result.data.length >= 8) {
                  handleBarcodeScan(result.data);
                }
              }}
            />}
            <View style={styles.barcodeOverlay}>
              <View style={styles.barcodeCrosshair} />
              <Text style={styles.barcodeHint}>
                {barcodeScanned ? 'Looking up product...' : (barcodeReady ? 'Scanning automatically...' : 'Line up the barcode in the frame')}
              </Text>
              {barcodeLookupError && <Text style={styles.barcodeErrorText}>{barcodeLookupError}</Text>}
            </View>
            <TouchableOpacity style={styles.barcodeCloseBtn} onPress={() => setBarcodeOpen(false)}>
              <Text style={styles.barcodeCloseBtnText}>✕ Close</Text>
            </TouchableOpacity>
          </View>
        </Modal>

        {/* Scanning */}
        {scanning && (
          <View style={styles.scanningWrap}>
            <ProcessingRing
              label="Reading nutrition label..."
              sublabel="Analyzing ingredients, additives, and nutrition facts"
              expectedMs={7000}
            />
          </View>
        )}

        {/* Error */}
        {error && (
          <View style={styles.errorWrap}>
            {imageUri && <Image source={{ uri: imageUri }} style={styles.imagePreview} contentFit="contain" />}
            <Text style={styles.errorText}>{error}</Text>
            {imageUri && (
              <TouchableOpacity style={styles.retryBtn} onPress={() => analyzeLabelImage(imageUri)}>
                <Text style={styles.retryBtnText}>Retry This Photo</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.retryBtn} onPress={restartLabelScan}>
              <Text style={styles.retryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Results */}
        {labelData && healthScore && (
          <>
            {/* Image preview */}
            {imageUri && (
              <Image source={{ uri: imageUri }} style={styles.imagePreview} contentFit="cover" />
            )}

            {/* Health Score Card */}
            {premium && <View style={[styles.scoreCard, { borderColor: themeColor(healthScore.color + '50') }]}>
              <View style={styles.scoreHeader}>
                <Text style={styles.scoreEmoji}>{healthScore.emoji}</Text>
                <View>
                  <Text style={[styles.scoreNumber, { color: themeColor(healthScore.color) }]}>{healthScore.total}</Text>
                  <Text style={styles.scoreOutOf}>/100</Text>
                </View>
                <View style={styles.scoreRight}>
                  <Text style={[styles.scoreLabel, { color: themeColor(healthScore.color) }]}>{healthScore.label}</Text>
                  <Text style={styles.productName}>{labelData.productName}</Text>
                </View>
              </View>

              {/* Score breakdown */}
              <View style={styles.scoreBreakdown}>
                {[
                  {
                    label: '💪 Protein Density',
                    value: healthScore.proteinScore,
                    color: themeColor(healthScore.proteinScore >= 64 ? GREEN : healthScore.proteinScore >= 40 ? YELLOW : RED),
                    info: 'Measures grams of protein per 100 calories. Higher = more muscle-building fuel per calorie. SpiceStrong standard is 6.4g per 100 cal. S-Tier proteins like chicken breast score 100%.',
                  },
                  {
                    label: '🍬 Sugar & Sodium',
                    value: healthScore.sugarSodiumScore,
                    color: themeColor(healthScore.sugarSodiumScore >= 60 ? GREEN : healthScore.sugarSodiumScore >= 30 ? YELLOW : RED),
                    info: 'Penalizes excess sugar (>12g/serving) and sodium (>800mg/serving). WHO recommends <25g sugar and <2000mg sodium daily. High scores mean low sugar and sodium — ideal for fitness.',
                  },
                  {
                    label: '🏭 Processing',
                    value: healthScore.processingScore,
                    color: themeColor(healthScore.processingScore >= 70 ? GREEN : healthScore.processingScore >= 40 ? YELLOW : RED),
                    info: 'Rates how many artificial additives are in the product. Fewer additives = higher score. Products with 0 additives and a clean ingredient list score 100%. More than 5 additives drops to 10%.',
                  },
                  {
                    label: '🌿 Clean Ingredients',
                    value: healthScore.cleanScore,
                    color: themeColor(healthScore.cleanScore >= 70 ? GREEN : healthScore.cleanScore >= 40 ? YELLOW : RED),
                    info: 'Scans for harmful ingredients that sabotage fitness goals: seed oils (canola, soybean), artificial sweeteners (sucralose, aspartame), artificial colors (Red 40), preservatives (BHA, BHT), and high-fructose corn syrup. Each harmful ingredient lowers the score.',
                  },
                ].map((row) => (
                  <TouchableOpacity
                    key={row.label}
                    style={styles.scoreRow}
                    onPress={() => Alert.alert(row.label.replace(/^.\s/, ''), row.info)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.scoreRowLabel}>{row.label}</Text>
                    <View style={styles.scoreBarBg}>
                      <View style={[styles.scoreBarFill, { width: `${row.value}%`, backgroundColor: themeColor(row.color) }]} />
                    </View>
                    <Text style={styles.scoreRowVal}>{row.value}%</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {healthScore.cleanFlags.length > 0 && (
                <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: themeColor('rgba(255,255,255,0.08)') }}>
                  <Text style={{ fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '700', color: themeColor('#FF6B6B'), letterSpacing: 0.5, marginBottom: 6 }}>⚠️ RED FLAGS</Text>
                  {healthScore.cleanFlags.slice(0, 5).map((flag, i) => (
                    <Text key={i} style={{ fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: themeColor('rgba(255,255,255,0.70)'), marginTop: 2 }}>• {flag}</Text>
                  ))}
                </View>
              )}
            </View>

            }
            {!premium && <TouchableOpacity style={styles.proteinCard} onPress={() => { setPaywallCheck(null); setPaywallVisible(true); }} accessibilityRole="button">
              <Text style={styles.cardTitle}>🔒 Protein tier ratings & clean ingredient scan</Text>
              <Text style={styles.servingSize}>Upgrade to Pro for unlimited access.</Text>
            </TouchableOpacity>}
            {/* SpiceStrong Protein Check */}
            {(() => {
              const density = labelData.calories > 0 ? (labelData.proteinG / labelData.calories) * 100 : 0;
              const passes = density >= 6.4;
              return (
                <View style={[styles.proteinCard, { borderColor: themeColor(passes ? GREEN + '50' : RED + '50') }]}>
                  <Text style={styles.proteinCardTitle}>{passes ? '✅' : '❌'} <BrandName /> Standard</Text>
                  <Text style={styles.proteinCardValue}>{density.toFixed(1)}g protein per 100 cal</Text>
                  <Text style={styles.proteinCardReq}>{passes ? 'Meets the 6.4g/100cal requirement' : `Below 6.4g/100cal requirement — needs ${((6.4 - density) * labelData.calories / 100).toFixed(0)}g more protein`}</Text>
                </View>
              );
            })()}

            {/* Protein Tier Badge */}
            {premium && (() => {
              const tier = getProductTier(labelData.productName, labelData.proteinG, labelData.calories);
              const calPer25g = labelData.proteinG > 0 ? Math.round((25 / labelData.proteinG) * labelData.calories) : 0;
              return (
                <View style={[styles.proteinCard, { borderColor: themeColor(tier.color + '50') }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                    <View style={{ backgroundColor: themeColor(tier.color + '20'), borderRadius: 6, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1.5, borderColor: themeColor(tier.color + '40') }}>
                      <Text style={{ fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', color: themeColor(tier.color) }}>{tier.tier}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', color: themeColor(tier.color) }}>{tier.emoji} {tier.label} Protein</Text>
                      <Text style={{ fontFamily: Typography.fontFamily, fontSize: 11, color: themeColor('rgba(255,255,255,0.50)'), marginTop: 2 }}>{tier.description}</Text>
                    </View>
                  </View>
                  {labelData.proteinG > 0 && (
                    <Text style={{ fontFamily: Typography.fontFamily, fontSize: 13, color: themeColor('rgba(255,255,255,0.70)'), marginTop: 4 }}>
                      {calPer25g} calories to get 25g protein from this product
                    </Text>
                  )}
                </View>
              );
            })()}

            {/* Nutrition Facts */}
            <View style={styles.nutritionCard}>
              <Text style={styles.cardTitle}>Nutrition Facts</Text>
              <Text style={styles.servingSize}>Serving: {labelData.servingSize}</Text>

              {/* Diet type — shown for all users (e.g. checking if a protein powder is vegan) */}
              {(() => {
                const badge = DIET_BADGE[labelData.dietType];
                return (
                  <View style={[styles.dietBadge, { borderColor: themeColor(badge.color + '40'), backgroundColor: themeColor(badge.color + '14') }]}>
                    <Text style={styles.dietBadgeEmoji}>{badge.emoji}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.dietBadgeLabel, { color: themeColor(badge.color) }]}>{badge.label}</Text>
                      {!!labelData.dietReason && (
                        <Text style={styles.dietBadgeReason}>{labelData.dietReason}</Text>
                      )}
                    </View>
                  </View>
                );
              })()}

              {[
                { label: 'Calories', value: `${labelData.calories}`, unit: 'kcal', pct: dailyPct?.calories },
                { label: 'Protein', value: `${labelData.proteinG}g`, unit: '', pct: dailyPct?.proteinG, highlight: true },
                { label: 'Total Carbs', value: `${labelData.carbsG}g`, unit: '', pct: dailyPct?.carbsG },
                { label: 'Total Fat', value: `${labelData.fatG}g`, unit: '', pct: dailyPct?.fatG },
                { label: 'Saturated Fat', value: `${labelData.saturatedFatG}g`, unit: '', indent: true },
                { label: 'Trans Fat', value: `${labelData.transFatG}g`, unit: '', indent: true },
                { label: 'Fiber', value: `${labelData.fiberG}g`, unit: '' },
                { label: 'Sugar', value: `${labelData.sugarG}g`, unit: '' },
                { label: 'Added Sugar', value: `${labelData.addedSugarG}g`, unit: '', indent: true },
                { label: 'Sodium', value: `${labelData.sodiumMg}mg`, unit: '' },
                { label: 'Cholesterol', value: `${labelData.cholesterolMg}mg`, unit: '' },
              ].map((row, i) => (
                <View key={i} style={[styles.nutritionRow, row.indent && { paddingLeft: 24 }]}>
                  <Text style={[styles.nutritionLabel, row.highlight && { fontFamily: Typography.fontFamily, color: themeColor(ORANGE), fontWeight: '700' }]}>{row.label}</Text>
                  <View style={styles.nutritionRight}>
                    <Text style={[styles.nutritionValue, row.highlight && { color: themeColor(ORANGE) }]}>{row.value}</Text>
                    {row.pct != null && <Text style={styles.nutritionPct}>{row.pct}% daily</Text>}
                  </View>
                </View>
              ))}
            </View>

            {/* Processing Level */}
            {premium && (() => {
              const proc = getProcessingLevel(labelData.additives);
              return (
                <View style={styles.processingCard}>
                  <Text style={styles.cardTitle}>{proc.emoji} Processing Level</Text>
                  <Text style={[styles.processingBadge, { color: themeColor(proc.color) }]}>{proc.label}</Text>
                  {labelData.additives.length > 0 && (
                    <View style={styles.additiveList}>
                      <Text style={styles.additiveTitle}>Additives Found:</Text>
                      {labelData.additives.map((a, i) => (
                        <Text key={i} style={styles.additiveItem}>⚠️ {a}</Text>
                      ))}
                    </View>
                  )}
                  {labelData.additives.length === 0 && (
                    <Text style={styles.cleanText}>🌿 No artificial additives detected</Text>
                  )}
                </View>
              );
            })()}

            {/* Dietary Violations */}
            {dietaryViolations.length > 0 && (
              <View style={styles.violationCard}>
                <Text style={styles.cardTitle}>🚫 Dietary Alerts</Text>
                {dietaryViolations.map((v, i) => (
                  <Text key={i} style={styles.violationItem}>{v}</Text>
                ))}
              </View>
            )}

            {/* AI Health Summary */}
            {premium && aiSummary ? (
              <View style={styles.summaryCard}>
                <Text style={styles.cardTitle}>🤖 AI Health Assessment</Text>
                <Text style={styles.summaryText}>{aiSummary}</Text>
              </View>
            ) : null}

            {/* Scan another */}
            <TouchableOpacity style={styles.scanAnotherBtn} onPress={restartLabelScan} activeOpacity={0.8}>
              <Text style={styles.scanAnotherText}>Scan Another Label</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
      <PaywallModal visible={paywallVisible} onClose={() => setPaywallVisible(false)} limitCheck={paywallCheck} onUpgrade={() => { setPaywallVisible(false); isPremium().then(setPremium).catch(() => setPremium(false)); }} />
    </PremiumScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(248,241,232,0.12)',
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
  headerTitle: { fontSize: Typography.cardTitle, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily },
  scroll: { paddingHorizontal: 20, paddingTop: 20 },

  // Barcode scanner
  barcodeContainer: { flex: 1, backgroundColor: '#000' },
  barcodeCamera: { flex: 1 },
  barcodeOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  barcodeCrosshair: {
    width: 250,
    height: 150,
    borderWidth: 2,
    borderColor: ORANGE,
    borderRadius: 6,
    backgroundColor: 'transparent',
  },
  barcodeHint: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 15, fontWeight: '600', marginTop: 20, textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  barcodeErrorText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 12,
    marginHorizontal: 28,
    textAlign: 'center',
    lineHeight: 18,
    backgroundColor: 'rgba(239,68,68,0.78)',
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  barcodeCloseBtn: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 40,
    right: 20,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  barcodeCloseBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.label, fontWeight: '600' },

  // Scanning
  scanningWrap: { alignItems: 'center', paddingTop: 60, gap: 12 },
  scanningTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: '#FFFFFF' },
  scanningSub: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.50)' },

  // Error
  errorWrap: { alignItems: 'center', paddingTop: 40, gap: 12 },
  errorText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: RED, textAlign: 'center' },
  retryBtn: { backgroundColor: ORANGE, borderRadius: 6, paddingVertical: 12, paddingHorizontal: 24 },
  retryBtnText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.label, fontWeight: '600' },

  // Image preview
  imagePreview: { width: '100%', height: 160, borderRadius: 6, marginBottom: 16 },

  // Health Score Card
  scoreCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1.5, padding: 18, marginBottom: 14 },
  scoreHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  scoreEmoji: { fontSize: 36 },
  scoreNumber: { fontSize: 42, fontWeight: '700', fontFamily: Typography.fontFamily },
  scoreOutOf: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.35)', marginTop: -4 },
  scoreRight: { flex: 1, marginLeft: 4 },
  scoreLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '600' },
  productName: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.50)', marginTop: 2 },
  dietBadge: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, marginTop: 12, marginBottom: 4 },
  dietBadgeEmoji: { fontSize: 20 },
  dietBadgeLabel: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '600' },
  dietBadgeReason: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.55)', marginTop: 1 },
  scoreBreakdown: { gap: 8 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreRowLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600', color: 'rgba(255,255,255,0.55)', width: 120 },
  scoreBarBg: { flex: 1, height: 6, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.08)' },
  scoreBarFill: { height: 6, borderRadius: 6 },
  scoreRowVal: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700', color: 'rgba(255,255,255,0.60)', minWidth: 42, textAlign: 'right' },

  // Protein check
  proteinCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, padding: 16, marginBottom: 14, gap: 4 },
  proteinCardTitle: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  proteinCardValue: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', color: ORANGE },
  proteinCardReq: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.50)' },

  // Nutrition facts
  nutritionCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  cardTitle: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', color: '#FFFFFF', marginBottom: 10 },
  servingSize: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.40)', marginBottom: 10 },
  nutritionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  nutritionLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '600', color: 'rgba(255,255,255,0.70)' },
  nutritionRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nutritionValue: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', color: '#FFFFFF' },
  nutritionPct: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.35)', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },

  // Processing
  processingCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  processingBadge: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', marginBottom: 8 },
  additiveList: { gap: 4 },
  additiveTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '700', color: 'rgba(255,255,255,0.45)', marginBottom: 4 },
  additiveItem: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.65)' },
  cleanText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: GREEN, fontWeight: '600' },

  // Dietary violations
  violationCard: { backgroundColor: 'rgba(239,68,68,0.08)', borderRadius: 6, borderWidth: 1, borderColor: 'rgba(239,68,68,0.20)', padding: 16, marginBottom: 14 },
  violationItem: { fontFamily: Typography.fontFamily, fontSize: 13, color: RED, fontWeight: '600', marginTop: 4 },

  // AI Summary
  summaryCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  summaryText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.75)', lineHeight: 22 },

  // Scan another
  scanAnotherBtn: { backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 6, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', marginTop: 8 },
  scanAnotherText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 15, fontWeight: '700' },

  // Direct label camera screen
  labelCamWrap: { flex: 1, backgroundColor: '#000000' },
  labelCamFull: { flex: 1 },
  labelCamOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', paddingHorizontal: 10 },
  labelCamTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  labelCamFloatBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(13,11,9,0.62)', alignItems: 'center', justifyContent: 'center' },
  labelCamGalleryBtn: { minWidth: 48, minHeight: 48, padding: 5, borderRadius: 6, gap: 2, backgroundColor: 'rgba(13,11,9,0.62)', alignItems: 'center', justifyContent: 'center' },
  labelCamGalleryText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  labelCamBadge: { minHeight: 44, borderRadius: 6, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(13,11,9,0.62)', borderWidth: 1, borderColor: 'rgba(248,241,232,0.14)' },
  labelCamBadgeTxt: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  labelCamFrameWrap: { flex: 1, justifyContent: 'center', paddingVertical: 8 },
  labelCamFrame: {
    width: '100%',
    flex: 1,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.28)',
    backgroundColor: 'rgba(13,11,9,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  labelCorner: { position: 'absolute', width: 52, height: 52, borderColor: '#FFFFFF' },
  labelCamTitle: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: Typography.label,
    lineHeight: 18,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  labelCamSub: { fontFamily: Typography.fontFamily,
    color: 'rgba(248,241,232,0.80)',
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 15,
    marginTop: 4,
    textAlign: 'center',
    maxWidth: 340,
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  },
  labelCamCaptureWrap: { alignItems: 'center', paddingTop: 8, paddingHorizontal: 12, backgroundColor: 'rgba(0,0,0,0.38)', borderRadius: 6 },
  labelCamCapBtn: {
    width: 64,
    height: 64,
    marginTop: 8,
    borderRadius: 32,
    backgroundColor: 'rgba(248,241,232,0.92)',
    borderWidth: 5,
    borderColor: 'rgba(13,11,9,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelCamCapBtnDisabled: { opacity: 0.55 },
  labelCamCapInner: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
