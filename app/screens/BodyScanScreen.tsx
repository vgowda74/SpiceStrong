import { Typography } from '@/src/theme/typography';
import { accountId, latestRecord, saveRecords } from '@/services/accountData';
import { keepBodyPhoto, removeTemporaryPhoto } from '@/services/bodyPhotoFiles';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, AppState, Easing, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Speech from 'expo-speech';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getFitnessProfile, saveFitnessProfile, type FitnessProfile } from '../../services/fitnessProfileService';
import { trackEvent } from '../../services/analyticsService';
import { logScreenView } from '../../services/firebaseAnalytics';
import { PremiumScreen } from '../../components/PremiumScreen';
import BodyOutline from '../../components/BodyOutline';
import { HomeButton } from '../../components/HomeButton';
import { BodyScanSamplesModal } from '../../components/BodyScanSamplesModal';
import { invokeAnthropicMessages } from '../../services/anthropicService';
import { checkLimit, recordUsage, type LimitCheck } from '@/services/subscriptionService';
import PaywallModal from '@/components/PaywallModal';
import { BodyScanConsent } from '@/components/BodyScanConsent';

const ORANGE = '#E85D26';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';
type Screen = 'start' | 'clothingGuide' | 'camera' | 'photo' | 'review';
type Pose = 'front' | 'side';
interface ScanResult { bodyFat: number; bodyFatLow: number; bodyFatHigh: number; bodyType: string; muscleMass: string; confidence: string; assessment: string; nutritionFocus: string }

function BodyScanProcessingVisual({ gender }: { gender: 'male' | 'female' | 'other' }) {
  const sweepProgress = useRef(new Animated.Value(0)).current;
  const orbitProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const sweep = Animated.loop(Animated.sequence([
      Animated.timing(sweepProgress, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      Animated.timing(sweepProgress, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]));
    const orbit = Animated.loop(Animated.timing(orbitProgress, { toValue: 1, duration: 5200, easing: Easing.linear, useNativeDriver: true }));
    sweep.start();
    orbit.start();
    return () => { sweep.stop(); orbit.stop(); };
  }, [orbitProgress, sweepProgress]);

  const sweepY = sweepProgress.interpolate({ inputRange: [0, 1], outputRange: [-126, 126] });
  const orbitRotation = orbitProgress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View style={styles.scanVisualCard} accessibilityLiveRegion="polite">
      <Text style={styles.scanVisualEyebrow}>BODY SCAN IN PROGRESS</Text>
      <View style={styles.scanVisualStage}>
        <Animated.View style={[styles.scanOrbit, { transform: [{ rotate: orbitRotation }] }]}>
          <View style={styles.scanOrbitDot} />
        </Animated.View>
        <View style={styles.scanFigure}>
          <BodyOutline pose="front" gender={gender} color="#83E8FF" opacity={0.95} height={250} />
          <Animated.View pointerEvents="none" style={[styles.scanSweep, { transform: [{ translateY: sweepY }] }]} />
        </View>
      </View>
      <Text style={styles.scanVisualTitle}>Reviewing your scan</Text>
      <Text style={styles.scanVisualCaption}>Preparing your body composition estimate from the images you captured.</Text>
    </View>
  );
}

export default function BodyScanScreen() {
  const themeColor = useAppThemeColor();
  const [paywallCheck, setPaywallCheck] = useState<LimitCheck | null>(null);
  const [hasPhotoConsent, setHasPhotoConsent] = useState(false);
  const photoConsent = useRef(false);
  const { theme } = useAppTheme();
  const guideColor = theme === 'performance' ? '#174A91' : '#8F3028';
  const styles = useThemedStyles(baseStyles, [
    'liveCamera', 'liveOverlay', 'liveIconButton', 'liveTitle', 'liveFrame',
    'countdownBubble', 'countdownNumber', 'liveInstructions', 'liveInstructionText',
    'liveHint', 'livePrimaryText', 'liveSecondary', 'liveSecondaryText',
    'analyseBtnText', 'tryAgainText', 'doneBtnText',
  ]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [cameraMounted, setCameraMounted] = useState(false);
  const [cameraSession, setCameraSession] = useState(0);
  const cameraSessionRef = useRef(0);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [cameraStalled, setCameraStalled] = useState(false);
  const [frameHeight, setFrameHeight] = useState(0);
  const operationRef = useRef(0);
  const busyRef = useRef(false);
  const [screen, setScreen] = useState<Screen>('start');
  const [guideFinished, setGuideFinished] = useState(false);
  const guideCameraStarted = useRef(false);
  const [samplesVisible, setSamplesVisible] = useState(false);
  const [profile, setProfile] = useState<FitnessProfile | null>(null);
  const [pose, setPose] = useState<Pose>('front');
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [uploadingPose, setUploadingPose] = useState<Pose | null>(null);
  const [counting, setCounting] = useState(false);
  const [timer, setTimer] = useState(12);
  const [sound, setSound] = useState(true);
  const [pendingPhoto, setPendingPhoto] = useState<{ uri: string; b64: string; pose: Pose } | null>(null);
  const [frontUri, setFrontUri] = useState<string | null>(null);
  const [frontB64, setFrontB64] = useState('');
  const [sideUri, setSideUri] = useState<string | null>(null);
  const [sideB64, setSideB64] = useState('');
  const [scanning, setScanning] = useState(false);
  const [previousResult, setPreviousResult] = useState<ScanResult | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [imageUnusable, setImageUnusable] = useState(false);
  const [unusableReason, setUnusableReason] = useState('');
  const scanFiles = useRef(new Set<string>());
  const clearScanFiles = () => { for (const uri of scanFiles.current) removeTemporaryPhoto(uri); scanFiles.current.clear(); };
  const captureLatest = useRef<() => void>(() => {});

  const stopCapture = useCallback(() => {
    operationRef.current += 1;
    busyRef.current = false;
    setCounting(false);
    setCapturing(false);
    setUploadingPose(null);
    setScanning(false);
    Speech.stop();
  }, []);
  useFocusEffect(useCallback(() => () => {
    stopCapture();
    clearScanFiles();
    photoConsent.current = false; setHasPhotoConsent(false);
    setPendingPhoto(null); setFrontUri(null); setSideUri(null); setFrontB64(''); setSideB64('');
    setScanResult(null); setScreen('start'); setSamplesVisible(false);
  }, [stopCapture]));
  useEffect(() => {
    let mounted = true;
    logScreenView('BodyScanScreen');
    accountId().then(owner => latestRecord<ScanResult>(owner, 'body_scan_result')).then(value => { if (mounted) setPreviousResult(value); }).catch(() => {});
    getFitnessProfile().then(value => { if (mounted) setProfile(value); }).catch(() => {});
    const listener = AppState.addEventListener('change', state => {
      setAppActive(state === 'active');
      if (state !== 'active') { setCounting(false); Speech.stop(); }
      if (state === 'background') stopCapture();
    });
    return () => { mounted = false; listener.remove(); };
  }, [stopCapture]);

  // Release the native session before reusing the same lens for another pose.
  // Tokens prevent a callback from a retiring camera enabling the next one.
  useEffect(() => {
    const session = ++cameraSessionRef.current;
    setCameraMounted(false); setCameraReady(false); setCameraStalled(false);
    setCounting(false); setTimer(12);
    if (screen !== 'camera' || !isFocused || !appActive || samplesVisible) return;
    const restart = setTimeout(() => {
      setCameraSession(session); setCameraMounted(true);
    }, 250);
    return () => { clearTimeout(restart); cameraSessionRef.current += 1; };
  }, [screen, facing, pose, isFocused, appActive, samplesVisible, cameraAttempt]);

  useEffect(() => {
    if (!cameraMounted || cameraReady) return;
    const timeout = setTimeout(() => setCameraStalled(true), 8000);
    return () => clearTimeout(timeout);
  }, [cameraMounted, cameraReady, cameraSession]);

  const compressForApi = async (uri: string) => {
    const photo = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1000 } }],
      { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    removeTemporaryPhoto(photo.uri);
    if (!photo.base64) throw new Error('Could not prepare the photo.');
    return photo.base64;
  };
  const resetScan = useCallback(() => {
    stopCapture();
    clearScanFiles();
    setFrontUri(null); setFrontB64(''); setSideUri(null); setSideB64('');
    setPendingPhoto(null); setPose('front');
    setScanResult(null); setImageUnusable(false); setUnusableReason('');
  }, [stopCapture]);
  const retake = (nextPose: Pose) => {
    stopCapture(); setPose(nextPose); setPendingPhoto(null);
    setScanResult(null); setImageUnusable(false); setUnusableReason('');
    setScreen('start');
  };
  const startCamera = async (nextPose: Pose) => {
    if (!photoConsent.current) return;
    const operation = ++operationRef.current;
    try {
      const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
      if (operation !== operationRef.current) return;
      if (!permission.granted) {
        Alert.alert('Camera access needed', 'Allow camera access in Settings, or choose a photo from your library.', [
          { text: 'Not now', style: 'cancel' }, { text: 'Open Settings', onPress: () => { void Linking.openSettings(); } },
        ]);
        return;
      }
      busyRef.current = false; setCapturing(false);
      setPose(nextPose); setCameraReady(false); setCounting(false); setTimer(12);
      setCameraAttempt(value => value + 1); setScreen('camera');
    } catch { Alert.alert('Camera unavailable', 'Please try again or choose a photo.'); }
  };
  const beginCapture = () => {
    if (pose === 'front' && !frontUri && !sideUri) {
      guideCameraStarted.current = false;
      setGuideFinished(false);
      setScreen('clothingGuide');
      return;
    }
    void startCamera(pose);
  };
  const finishClothingGuide = () => {
    if (guideCameraStarted.current) return;
    guideCameraStarted.current = true;
    setGuideFinished(true);
    void startCamera('front');
  };
  const capturePhoto = async () => {
    if (!photoConsent.current || !cameraRef.current || !cameraReady || busyRef.current) return;
    busyRef.current = true; setCapturing(true); setCounting(false); Speech.stop();
    const operation = ++operationRef.current;
    const capturedPose = pose;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85, skipProcessing: false });
      if (!photo?.uri) throw new Error('No photo captured.');
      if (operation !== operationRef.current) { removeTemporaryPhoto(photo.uri); return; }
      const uri = keepBodyPhoto(photo.uri);
      scanFiles.current.add(uri);
      const b64 = await compressForApi(uri);
      if (operation !== operationRef.current) return;
      setPendingPhoto({ uri, b64, pose: capturedPose }); setScreen('photo');
    } catch {
      if (operation === operationRef.current) Alert.alert('Could not take photo', 'Your other photo is safe. Please try this view again.');
    } finally { if (operation === operationRef.current) { busyRef.current = false; setCapturing(false); } }
  };
  captureLatest.current = () => { void capturePhoto(); };
  useEffect(() => {
    if (screen !== 'camera' || !cameraReady || !counting) return;
    let remaining = 12;
    if (sound) Speech.speak(pose === 'front' ? 'Face the camera. Keep your full body in the frame.' : 'Turn to the side. Keep your full body in the frame.', { rate: 0.92 });
    const interval = setInterval(() => {
      remaining -= 1; setTimer(remaining);
      if (sound && remaining > 0 && remaining <= 3) Speech.speak(String(remaining));
      if (remaining <= 0) { clearInterval(interval); captureLatest.current(); }
    }, 1000);
    return () => { clearInterval(interval); Speech.stop(); };
  }, [screen, cameraReady, counting, pose, sound]);

  const pickFromGallery = async (nextPose: Pose) => {
    if (!photoConsent.current || busyRef.current) return;
    busyRef.current = true; setUploadingPose(nextPose);
    const operation = ++operationRef.current;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
      if (result.canceled || !result.assets?.[0]) return;
      if (operation !== operationRef.current) { removeTemporaryPhoto(result.assets[0].uri); return; }
      const uri = keepBodyPhoto(result.assets[0].uri);
      scanFiles.current.add(uri);
      const b64 = await compressForApi(uri);
      if (operation !== operationRef.current) return;
      setPose(nextPose); setPendingPhoto({ uri, b64, pose: nextPose }); setScreen('photo');
    } catch { if (operation === operationRef.current) Alert.alert('Could not use photo', 'Please choose another photo or use the camera.'); }
    finally { if (operation === operationRef.current) { busyRef.current = false; setUploadingPose(null); } }
  };
  const usePhoto = () => {
    if (!pendingPhoto) return;
    const photo = pendingPhoto;
    if (photo.pose === 'front') { setFrontUri(photo.uri); setFrontB64(photo.b64); }
    else { setSideUri(photo.uri); setSideB64(photo.b64); }
    setPendingPhoto(null);
    if ((photo.pose === 'front' && sideUri) || (photo.pose === 'side' && frontUri)) setScreen('review');
    else { setPose(photo.pose === 'front' ? 'side' : 'front'); setScreen('start'); }
  };

  const progress = () => <View style={styles.progressRow}>
    {(['front', 'side'] as Pose[]).map((value, index) => <View key={value} style={[styles.progressStep, pose === value && styles.progressSelected]}>
      <Text style={styles.progressText}>{(value === 'front' ? frontUri : sideUri) ? '✓' : index + 1} · {value === 'front' ? 'Front' : 'Side'}</Text>
    </View>)}
  </View>;
  const renderStart = () => <ScrollView contentContainerStyle={[styles.guideScroll, { paddingBottom: insets.bottom + 24 }]}>
    {progress()}
    {previousResult && <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction}
      onPress={() => Alert.alert('Last saved body scan', [
        'Estimated body fat ' + previousResult.bodyFatLow + '–' + previousResult.bodyFatHigh + '%',
        previousResult.bodyType, previousResult.muscleMass, previousResult.assessment, previousResult.nutritionFocus,
      ].filter(Boolean).join('\n\n'))}><Text style={styles.secondaryActionText}>View last saved result</Text></TouchableOpacity>}
    <Text style={styles.reviewTitle}>{pose === 'front' ? 'First, face the camera' : 'Next, turn to the side'}</Text>
    <Text style={styles.reviewSub}>{pose === 'front' ? 'Two photos. One simple step at a time.' : 'Turn 90° so either side of your body faces the camera.'}</Text>
    <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => setSamplesVisible(true)}><Text style={styles.secondaryActionText}>🖼️ Sample Pics</Text></TouchableOpacity>
    <View style={styles.poseIllustration}><BodyOutline pose={pose} gender={profile?.gender ?? 'other'} color={themeColor(ORANGE)} height={190} /></View>
    <View style={styles.guideCard}>
      <Text style={styles.guideLine}>📱 Prop your phone upright at waist height, or ask someone to help.</Text>
      <Text style={styles.guideLine}>☀️ Use a well-lit space and keep your head and feet visible.</Text>
      <Text style={styles.guideLine}>{pose === 'front' ? '🧍 Stand naturally with your arms slightly away from your body.' : '↪️ Look straight ahead, relax your shoulders, and keep your arms at your sides.'}</Text>
      <Text style={styles.guideLine}>👕 Wear fitted clothing that you feel comfortable in.</Text>
    </View>
    <TouchableOpacity accessibilityRole="button" disabled={!!uploadingPose} style={styles.analyseBtn} onPress={beginCapture}>
      <Text style={styles.analyseBtnText}>Take {pose === 'front' ? 'Front' : 'Side'} Photo</Text>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" disabled={!!uploadingPose} style={styles.secondaryAction} onPress={() => { void pickFromGallery(pose); }}>
      {uploadingPose ? <ActivityIndicator color={themeColor(ORANGE)} /> : <Text style={styles.secondaryActionText}>Choose a Photo Instead</Text>}
    </TouchableOpacity>
    {frontUri && sideUri && <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => setScreen('review')}><Text style={styles.secondaryActionText}>Back to Both Photos</Text></TouchableOpacity>}
    <Text style={styles.privacyNote}>Photos are sent to our AI service only when you tap Analyze. Photo-based estimates are for trend tracking, not medical measurements.</Text>
  </ScrollView>;

  const renderClothingGuide = () => (
    <View style={[styles.clothingGuideScreen, { paddingBottom: insets.bottom + 20 }]}>
      <Text style={styles.clothingGuideTitle}>Before your scan</Text>
      <Text style={styles.clothingGuideCaption}>Watch this short clothing and setup guide. Your front camera will open when it finishes.</Text>
      <Video
        source={require('../../assets/videos/body-scan-clothing-guide.mp4')}
        style={styles.clothingGuideVideo}
        resizeMode={ResizeMode.CONTAIN}
        shouldPlay
        isLooping={false}
        useNativeControls
        onPlaybackStatusUpdate={status => {
          if (status.isLoaded && status.didJustFinish) finishClothingGuide();
        }}
        onError={() => setGuideFinished(true)}
      />
      {guideFinished && screen === 'clothingGuide' && (
        <TouchableOpacity accessibilityRole="button" style={styles.analyseBtn} onPress={() => { void startCamera('front'); }}>
          <Text style={styles.analyseBtnText}>Continue to scan</Text>
        </TouchableOpacity>
      )}
      <Text style={styles.privacyNote}>Wear fitted clothing that you feel comfortable in. The scan is an estimate for trend tracking.</Text>
    </View>
  );

  const renderCamera = () => <View style={styles.liveCamera}>
    {cameraMounted && <CameraView key={`${cameraSession}-${facing}-${pose}`} ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} mute
      onCameraReady={() => { if (cameraSession === cameraSessionRef.current) { setCameraReady(true); setCameraStalled(false); } }}
      onMountError={() => { if (cameraSession !== cameraSessionRef.current) return; stopCapture(); setScreen('start'); Alert.alert('Camera unavailable', 'Please try again or choose a photo.'); }} />}
    <View style={[styles.liveOverlay, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.liveTopRow}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close camera" onPress={() => { stopCapture(); setScreen('start'); }} style={styles.liveIconButton}><Ionicons name="close" color="#FFFFFF" size={24} /></TouchableOpacity>
        <Text style={styles.liveTitle}>{pose === 'front' ? '1 of 2 · Front view' : '2 of 2 · Side view'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={sound ? 'Mute countdown' : 'Enable spoken countdown'} disabled={counting} onPress={() => setSound(value => !value)} style={styles.liveIconButton}><Ionicons name={sound ? 'volume-high-outline' : 'volume-mute-outline'} color="#FFFFFF" size={22} /></TouchableOpacity>
      </View>
      <View style={[styles.liveFrame, { borderColor: guideColor }]} onLayout={event => setFrameHeight(event.nativeEvent.layout.height)}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <BodyOutline pose={pose} gender={profile?.gender ?? 'other'} color={guideColor} opacity={0.9} sideWidthScale={1.25} height={Math.max(160, (frameHeight || height - insets.top - insets.bottom - 100) - 24)} />
        </View>
        {counting && <View style={styles.countdownBubble}><Text accessibilityLiveRegion="polite" style={styles.countdownNumber}>{timer}</Text></View>}
        {capturing && <ActivityIndicator size="large" color="#FFFFFF" style={StyleSheet.absoluteFill} />}
      <View style={{ flex: 1 }} pointerEvents="none" />
      <View style={styles.liveInstructions}>
        <Text style={styles.liveInstructionText}>{pose === 'front' ? 'Face the camera · Head and feet inside the frame' : 'Turn 90° · Show your full side profile'}</Text>
        <Text style={styles.liveHint}>{counting ? 'Hold your pose. The photo will be taken automatically.' : 'Get comfortable first. The timer starts only when you tap.'}</Text>
      </View>
      {cameraStalled && <TouchableOpacity accessibilityRole="button" onPress={() => setCameraAttempt(value => value + 1)} style={[styles.liveSecondary, { flex: 0, marginBottom: 8 }]}>
        <Text style={styles.liveSecondaryText}>Camera not ready · Tap to restart</Text>
      </TouchableOpacity>}
      <TouchableOpacity accessibilityRole="button" disabled={!cameraReady || capturing} style={[styles.livePrimary, (!cameraReady || capturing) && { opacity: 0.55 }]}
        onPress={() => { if (counting) { setCounting(false); Speech.stop(); } else { setTimer(12); setCounting(true); } }}>
        <Text style={styles.livePrimaryText}>{capturing ? 'Taking photo…' : !cameraReady ? 'Starting camera…' : counting ? 'Cancel Timer' : 'Start 12-Second Timer'}</Text>
      </TouchableOpacity>
      <View style={styles.liveBottomRow}>
        <TouchableOpacity accessibilityRole="button" disabled={counting || capturing} onPress={() => setSamplesVisible(true)} style={styles.liveSecondary}><Text style={styles.liveSecondaryText}>Sample Pics</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={!cameraReady || counting || capturing} onPress={() => { void capturePhoto(); }} style={styles.liveSecondary}><Text style={styles.liveSecondaryText}>Take Photo Now</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={counting || capturing} onPress={() => { setCameraReady(false); setFacing(value => value === 'front' ? 'back' : 'front'); }} style={styles.liveSecondary}><Text style={styles.liveSecondaryText}>Flip Camera</Text></TouchableOpacity>
      </View>
      </View>
    </View>
  </View>;

  const renderPhoto = () => <ScrollView contentContainerStyle={[styles.guideScroll, { paddingBottom: insets.bottom + 24 }]}>
    {progress()}
    <Text style={styles.reviewTitle}>Check your {pose} photo</Text>
    <Text style={styles.reviewSub}>Can you see your full body clearly, from head to feet?</Text>
    {pendingPhoto && <Image cachePolicy="none" source={{ uri: pendingPhoto.uri }} contentFit="contain" style={[styles.posePreview, { height: Math.min(400, height * 0.43) }]} />}
    <Text style={styles.guideLine}>{pose === 'front' ? 'Face forward with your body centered.' : 'Make sure your body is turned fully sideways.'} Check for blur and shadows.</Text>
    <TouchableOpacity accessibilityRole="button" style={styles.analyseBtn} onPress={usePhoto}><Text style={styles.analyseBtnText}>{pose === 'front' && !sideUri ? 'Use Photo · Next: Side View' : 'Use This Photo'}</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => { setPendingPhoto(null); setScreen('start'); }}><Text style={styles.secondaryActionText}>Retake or Choose Another</Text></TouchableOpacity>
  </ScrollView>;

  // ── Run AI analysis ──
  const runAnalysis = async () => {
    if (!photoConsent.current || !frontB64 || !sideB64 || busyRef.current) return;
    busyRef.current = true;
    const operation = ++operationRef.current;
    setImageUnusable(false);
    setScanResult(null);
    setScanning(true);
    try {
      const owner = await accountId();
      const access = await checkLimit('body_scan');
      if (!access.allowed) { setPaywallCheck(access); return; }
      const gender = profile?.gender ?? 'not provided';
      const age = profile?.age ?? 'not provided';
      const weightKg = profile?.weightKg ?? 'not provided';
      const heightCm = profile?.heightCm ?? 'not provided';

      const content: any[] = [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: frontB64 } },
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: sideB64 } },
        {
          type: 'text',
          text: `Analyze body composition from these front and side photos. Person: ${gender}, age ${age}, ${weightKg}kg, ${heightCm}cm.

First, are the photos usable? Not usable if: full body not visible, too dark/blurry, baggy clothing hiding body shape, or clearly not a body scan.

Return ONLY this JSON:
{
  "imageUsable": true or false,
  "unusableReason": "short reason if not usable, else empty string",
  "bodyFatPercent": number,
  "bodyFatLow": number,
  "bodyFatHigh": number,
  "bodyType": "ectomorph" | "mesomorph" | "endomorph" | "ecto-mesomorph" | "endo-mesomorph",
  "muscleMass": "low" | "moderate" | "high",
  "confidence": "low" | "medium" | "high",
  "assessment": "one sentence body composition summary",
  "nutritionFocus": "one short nutrition recommendation"
}`,
        },
      ];

      if (!photoConsent.current || operation !== operationRef.current) return;
      const data = await invokeAnthropicMessages({ model: 'claude-sonnet-4-6', max_tokens: 320, messages: [{ role: 'user', content }] });
      if (operation !== operationRef.current) return;
      const text = data.content?.[0]?.text || '';
      const s = text.indexOf('{'); let depth = 0, e = -1;
      for (let i = s; i < text.length; i++) {
        if (text[i] === '{') depth++;
        if (text[i] === '}') { depth--; if (depth === 0) { e = i + 1; break; } }
      }
      if (e === -1) throw new Error('Could not parse result');
      const parsed = JSON.parse(text.slice(s, e));

      if (parsed.imageUsable === false) {
        setImageUnusable(true);
        setUnusableReason(parsed.unusableReason || '');
        trackEvent('body_scan_image_unusable', { screen: 'BodyScanScreen', metadata: { reason: parsed.unusableReason } });
        return;
      }

      if (parsed.imageUsable !== true || !Number.isFinite(Number(parsed.bodyFatPercent)) || Number(parsed.bodyFatPercent) <= 0 || Number(parsed.bodyFatPercent) >= 100) {
        throw new Error('The analysis did not return a usable estimate. Please try again or retake a photo.');
      }

      const bf = Math.round(Number(parsed.bodyFatPercent) || 0);
      const low = Math.round(Number(parsed.bodyFatLow) || Math.max(1, bf - 3));
      const high = Math.round(Number(parsed.bodyFatHigh) || bf + 3);

      const result: ScanResult = {
        bodyFat: bf,
        bodyFatLow: low,
        bodyFatHigh: Math.max(high, low),
        bodyType: parsed.bodyType || 'mesomorph',
        muscleMass: parsed.muscleMass || 'moderate',
        confidence: parsed.confidence || 'low',
        assessment: parsed.assessment || 'Use this as a trend marker.',
        nutritionFocus: parsed.nutritionFocus || 'Keep protein consistent.',
      };
      if (operation !== operationRef.current) return;
      await recordUsage('body_scan');
      if (operation !== operationRef.current) return;
      await saveRecords(owner, [{ kind: 'body_scan_result', id: String(Date.now()), value: result }]);
      if (operation !== operationRef.current) return;
      setPreviousResult(result);
      setScanResult(result);

      // Persist body fat into the fitness profile
      if (profile) {
        const updated: FitnessProfile = { ...profile, bodyFatPercent: bf, updatedAt: Date.now() };
        await saveFitnessProfile(updated);
      }

      trackEvent('body_scan_completed', { screen: 'BodyScanScreen', metadata: { confidence: result.confidence, gender } });
    } catch (err: any) {
      console.error('[BodyScan] Analysis failed:', err);
      if (operation === operationRef.current) Alert.alert('Analysis unavailable', err?.message || 'Could not analyze the photos. Please try again.');
    } finally {
      if (operation === operationRef.current) { busyRef.current = false; setScanning(false); }
    }
  };

  // ── Render: Review screen ──
  const renderReview = () => (
    <ScrollView
      contentContainerStyle={[styles.reviewScroll, { paddingBottom: insets.bottom + 24 }]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.reviewTitle}>Review Your Photos</Text>
      <Text style={styles.reviewSub}>Make sure your full body is visible in both shots</Text>
      <TouchableOpacity accessibilityRole="button" disabled={scanning} style={[styles.secondaryAction, { marginBottom: 16 }]} onPress={() => setSamplesVisible(true)}><Text style={styles.secondaryActionText}>🖼️ Sample Pics</Text></TouchableOpacity>

      {/* Captured photos stay visible for review; scan feedback takes focus during analysis. */}
      {!scanning && <View style={styles.photoRow}>
        <View style={styles.photoCard}>
          <Text style={styles.photoLabel}>1 · Front view</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => retake('front')} style={styles.retakeButton}><Text style={styles.retakeButtonText}>Retake front</Text></TouchableOpacity>
          {frontUri
            ? <Image cachePolicy="none" source={{ uri: frontUri }} style={styles.photo} contentFit="contain" />
            : <View style={[styles.photo, styles.photoEmpty]}><Text style={{ fontFamily: Typography.fontFamily, color: themeColor('#555'), fontSize: Typography.caption }}>No photo</Text></View>}
        </View>
        <View style={styles.photoCard}>
          <Text style={styles.photoLabel}>2 · Side view</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => retake('side')} style={styles.retakeButton}><Text style={styles.retakeButtonText}>Retake side</Text></TouchableOpacity>
          {sideUri
            ? <Image cachePolicy="none" source={{ uri: sideUri }} style={styles.photo} contentFit="contain" />
            : <View style={[styles.photo, styles.photoEmpty]}><Text style={{ fontFamily: Typography.fontFamily, color: themeColor('#555'), fontSize: Typography.caption }}>No photo</Text></View>}
        </View>
      </View>}

      {/* Post-analysis: AI flagged as unusable */}
      {imageUnusable && !scanning && (
        <View style={styles.badBox}>
          <Text style={styles.badIcon}>📸</Text>
          <Text style={styles.badTitle}>Images Not Clear Enough</Text>
          <Text style={styles.badMsg}>
            {unusableReason || 'Your photos couldn\'t be used for an accurate analysis.'}
            {'\n\nTips: good lighting · plain background · full body head-to-toe · form-fitting clothes.'}
          </Text>
          <TouchableOpacity
            style={styles.tryAgainBtn}
            activeOpacity={0.85}
            onPress={() => { resetScan(); setScreen('start'); }}
          >
            <Text style={styles.tryAgainText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {!scanResult && <Text style={styles.privacyNote}>When you tap Analyze, both photos are sent to our AI service to produce an estimate. This is not a medical measurement.</Text>}
      {/* Analyse button */}
      {!imageUnusable && !scanning && !scanResult && (
        <TouchableOpacity style={styles.analyseBtn} onPress={runAnalysis} activeOpacity={0.85}>
          <Text style={styles.analyseBtnText}>Analyze Both Photos</Text>
        </TouchableOpacity>
      )}

      {/* Scanning spinner */}
      {scanning && (
        <BodyScanProcessingVisual gender={profile?.gender ?? 'other'} />
      )}

      {/* Results */}
      {scanResult && !scanning && (
        <>
          <View style={styles.resultCard}>
            <Text style={styles.resultTitle}>Body Scan Estimate</Text>
            <View style={styles.resultRow}>
              <View style={styles.resultItem}>
                <Text style={styles.resultValue}>{scanResult.bodyFatLow}–{scanResult.bodyFatHigh}%</Text>
                <Text style={styles.resultLabel}>Body Fat Range</Text>
              </View>
              <View style={styles.resultDivider} />
              <View style={styles.resultItem}>
                <Text style={styles.resultValue}>{scanResult.bodyType}</Text>
                <Text style={styles.resultLabel}>Body Type</Text>
              </View>
              <View style={styles.resultDivider} />
              <View style={styles.resultItem}>
                <Text style={styles.resultValue}>{scanResult.muscleMass}</Text>
                <Text style={styles.resultLabel}>Muscle</Text>
              </View>
            </View>
            <View style={styles.insightBox}>
              <Text style={styles.insightConfidence}>Confidence: {scanResult.confidence}</Text>
              <Text style={styles.insightText}>{scanResult.assessment}</Text>
              <Text style={styles.insightText}>{scanResult.nutritionFocus}</Text>
            </View>
            <Text style={styles.disclaimer}>
              For trend tracking only — not a medical diagnosis. Use DEXA for clinical-grade precision.
            </Text>
          </View>

          <TouchableOpacity style={styles.doneBtn} onPress={() => router.back()} activeOpacity={0.85}>
            <Text style={styles.doneBtnText}>Done</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={{ marginTop: 12, alignSelf: 'center' }}
            activeOpacity={0.7}
            onPress={() => { resetScan(); setScreen('start'); }}
          >
            <Text style={styles.rescanLink}>Scan Again</Text>
          </TouchableOpacity>
        </>
      )}

      {/* Retake link (before analysis) */}
      {!scanning && !scanResult && !imageUnusable && (
        <TouchableOpacity
          style={{ marginTop: 16, alignSelf: 'center' }}
          activeOpacity={0.7}
          onPress={() => { resetScan(); setScreen('start'); }}
        >
          <Text style={styles.retakeLink}>Start Over with Both Photos</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );


  if (!hasPhotoConsent) return <BodyScanConsent onAccept={() => { photoConsent.current = true; setHasPhotoConsent(true); }} onDecline={() => { if (router.canGoBack()) router.back(); else router.replace('/screens/HomeHubScreen'); }} />;

  return <PremiumScreen>
    <PaywallModal visible={paywallCheck !== null} limitCheck={paywallCheck} onClose={() => setPaywallCheck(null)} onUpgrade={() => setPaywallCheck(null)} />
    <BodyScanSamplesModal visible={samplesVisible} initialPose={pose} onClose={() => setSamplesVisible(false)} />
    {screen !== 'camera' && <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={() => {
        if (screen === 'photo') { stopCapture(); setPendingPhoto(null); setScreen('start'); }
        else if (screen === 'clothingGuide') { guideCameraStarted.current = true; stopCapture(); setScreen('start'); }
        else if (screen === 'review' && !scanning) { setPose('front'); setScreen('start'); }
        else { stopCapture(); router.back(); }
      }}><Text style={styles.back}>←</Text></TouchableOpacity>
      <Text style={styles.headerTitle}>AI Body Scan</Text><HomeButton />
    </View>}
    {screen === 'start' && renderStart()}
    {screen === 'clothingGuide' && renderClothingGuide()}
    {screen === 'camera' && renderCamera()}
    {screen === 'photo' && renderPhoto()}
    {screen === 'review' && renderReview()}
  </PremiumScreen>;
}
const styles = StyleSheet.create({
  guideScroll: { paddingHorizontal: 20, paddingTop: 8, gap: 16 },
  clothingGuideScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 14 },
  clothingGuideTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.pageTitle, fontWeight: '800', textAlign: 'center' },
  clothingGuideCaption: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.72)', fontSize: Typography.label, lineHeight: 20, textAlign: 'center', marginBottom: 4 },
  clothingGuideVideo: { width: '100%', aspectRatio: 9 / 16, maxHeight: 520, borderRadius: 18, backgroundColor: '#000000', overflow: 'hidden' },
  progressRow: { flexDirection: 'row', gap: 10, marginBottom: 4 },
  progressStep: { flex: 1, padding: 12, borderRadius: 14, backgroundColor: SURFACE, borderWidth: 1, borderColor: BORDER, alignItems: 'center' },
  progressSelected: { borderColor: ORANGE, backgroundColor: 'rgba(143,58,31,0.15)' },
  progressText: { fontFamily: Typography.fontFamily, color: '#F8F1E8', fontSize: Typography.label, fontWeight: '700' },
  poseIllustration: { alignItems: 'center', padding: 16, borderRadius: 20, backgroundColor: SURFACE },
  guideCard: { padding: 16, gap: 12, backgroundColor: SURFACE, borderRadius: 16, borderWidth: 1, borderColor: BORDER },
  guideLine: { fontFamily: Typography.fontFamily, color: '#F8F1E8', fontSize: Typography.label, lineHeight: 21 },
  privacyNote: { fontFamily: Typography.fontFamily, color: '#D8C8B8', fontSize: Typography.caption, lineHeight: 18, textAlign: 'center', marginBottom: 12 },
  secondaryAction: { minHeight: 48, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: BORDER, alignItems: 'center' },
  secondaryActionText: { fontFamily: Typography.fontFamily, color: '#F8F1E8', fontSize: 15, fontWeight: '700' },
  retakeButton: { paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: BORDER },
  retakeButtonText: { fontFamily: Typography.fontFamily, color: ORANGE, fontSize: 13, fontWeight: '600' },
  posePreview: { width: '100%', borderRadius: 20, backgroundColor: SURFACE },
  liveCamera: { flex: 1, backgroundColor: '#000000' },
  liveOverlay: { flex: 1, paddingHorizontal: 16, backgroundColor: 'rgba(0,0,0,0.18)' },
  liveTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  liveIconButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  liveTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.65)', padding: 10, borderRadius: 12, flexShrink: 1 },
  liveFrame: { flex: 1, marginTop: 12, padding: 10, borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 20, overflow: 'hidden' },
  countdownBubble: { position: 'absolute', top: '28%', alignSelf: 'center', width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.8)' },
  countdownNumber: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 48, fontWeight: '700' },
  liveInstructions: { backgroundColor: 'rgba(0,0,0,0.75)', padding: 12, borderRadius: 14, marginBottom: 12, gap: 4 },
  liveInstructionText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.label, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  liveHint: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, lineHeight: 18, textAlign: 'center' },
  livePrimary: { padding: 16, minHeight: 52, backgroundColor: ORANGE, borderRadius: 16, alignItems: 'center' },
  livePrimaryText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.body, fontWeight: '700' },
  liveBottomRow: { flexDirection: 'row', gap: 12, marginTop: 10 },
  liveSecondary: { flex: 1, padding: 12, minHeight: 44, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 12, alignItems: 'center' },
  liveSecondaryText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  // ── Header ──
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 12,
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

  // ── Start ──
  startScroll: { paddingHorizontal: 24, paddingBottom: 48, alignItems: 'center' },
  startTitle: {
    fontSize: Typography.pageTitle, fontWeight: '700', color: '#FFFFFF', textAlign: 'center',
    fontFamily: Typography.fontFamily, marginBottom: 10,
  },
  startSub: { fontFamily: Typography.fontFamily,
    fontSize: 15, color: 'rgba(255,255,255,0.55)', textAlign: 'center',
    lineHeight: 22, marginBottom: 28,
  },
  startIllustration: { marginBottom: 28 },
  startStepList: { width: '100%', gap: 16, marginBottom: 24 },
  startStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  startStepNum: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  startStepNumTxt: { fontFamily: Typography.fontFamily, color: '#FFF', fontWeight: '700', fontSize: 15 },
  startStepTitle: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', color: '#FFFFFF', marginBottom: 2 },
  startStepDesc: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.50)', lineHeight: 18 },
  startPrivacyRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 32 },
  startPrivacyCheck: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: '#34C759', fontWeight: '700' },
  startPrivacyText: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.55)' },
  startBtn: {
    width: '100%', backgroundColor: ORANGE, borderRadius: 18,
    paddingVertical: 18, alignItems: 'center',
    shadowColor: ORANGE, shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45, shadowRadius: 16, elevation: 8,
  },
  startBtnText: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '600', color: '#FFFFFF', letterSpacing: 0.3 },

  // ── Camera ──
  cameraWrap: { flex: 1, backgroundColor: '#000' },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center' },
  exitBtn: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 56 : 36, right: 20,
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center', justifyContent: 'center', zIndex: 20,
  },
  exitIcon: { fontFamily: Typography.fontFamily, color: '#FFF', fontSize: Typography.body, fontWeight: '700' },
  camHdr: {
    alignItems: 'center',
    paddingTop: Platform.OS === 'ios' ? 56 : 36,
    paddingHorizontal: 16, paddingBottom: 8,
  },
  camHdrTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.pageTitle, fontWeight: '700', color: '#FFF', marginBottom: 4 },
  camHdrSub: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.62)', textAlign: 'center', lineHeight: 19, marginBottom: 6 },
  camPrivacyRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  camPrivacyCheck: { fontFamily: Typography.fontFamily, fontSize: 13, color: '#34C759', fontWeight: '700' },
  camPrivacyText: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.60)' },

  tipOutlineRow: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  tipCol: {
    width: 78, alignItems: 'center',
    justifyContent: 'space-around', alignSelf: 'stretch', paddingVertical: 16,
  },
  tipItem: { alignItems: 'center', gap: 5 },
  tipCircle: {
    width: 50, height: 50, borderRadius: 25,
    borderWidth: 1.5, borderColor: 'rgba(232,93,38,0.55)',
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center', justifyContent: 'center',
  },
  tipIcon: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle },
  tipLabel: { fontFamily: Typography.fontFamily, fontSize: 10, color: 'rgba(255,255,255,0.72)', textAlign: 'center', lineHeight: 14 },

  outlineCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  corner: { position: 'absolute', width: 22, height: 22, borderColor: ORANGE },
  bodyFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(232,93,38,0.35)',
    borderRadius: 14,
    position: 'relative',
  },
  bodyCorner: { position: 'absolute', width: 38, height: 38, borderColor: ORANGE },
  timerBadge: {
    position: 'absolute', bottom: 16,
    width: 56, height: 56, borderRadius: 28,
    borderWidth: 3, borderColor: ORANGE,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center', justifyContent: 'center',
  },
  timerNum: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', color: ORANGE, lineHeight: 22 },
  timerSec: { fontFamily: Typography.fontFamily, fontSize: 9, color: 'rgba(255,255,255,0.6)', fontWeight: '600' },
  capturedBadge: { alignItems: 'center', gap: 8 },
  capturedIcon: { fontFamily: Typography.fontFamily, fontSize: 52, color: '#34C759' },
  capturedText: { fontFamily: Typography.fontFamily, fontSize: Typography.sectionTitle, fontWeight: '700', color: '#34C759', textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  capturedSub: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.65)' },
  spinnerWrap: { alignItems: 'center', gap: 10 },
  spinnerText: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', color: '#FFF' },
  retakeHint: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: '#FFD60A', textAlign: 'center', paddingHorizontal: 24 },

  bottomBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 36,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24, paddingTop: 12,
  },
  galleryBtn: { alignItems: 'center', gap: 5, width: 64 },
  galleryCircle: {
    width: 52, height: 52, borderRadius: 26,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center', justifyContent: 'center',
  },
  galleryIcon: { fontFamily: Typography.fontFamily, fontSize: 22 },
  galleryLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.68)', fontWeight: '500' },
  captureBtn: {
    width: 80, height: 80, borderRadius: 40,
    borderWidth: 3, borderColor: '#FFF',
    alignItems: 'center', justifyContent: 'center',
  },
  captureBtnInner: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFF' },

  // ── Review ──
  reviewScroll: { paddingHorizontal: 20, paddingTop: 8, alignItems: 'center' },
  reviewTitle: { fontSize: Typography.pageTitle, fontWeight: '700', color: '#FFF', textAlign: 'center', marginBottom: 6, fontFamily: Typography.fontFamily },
  reviewSub: { fontFamily: Typography.fontFamily, fontSize: Typography.label, color: 'rgba(255,255,255,0.50)', textAlign: 'center', lineHeight: 20, marginBottom: 20 },
  photoRow: { flexDirection: 'row', gap: 14, marginBottom: 20, width: '100%' },
  photoCard: { flex: 1, alignItems: 'center', gap: 8 },
  photoLabel: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, fontWeight: '600', color: 'rgba(255,255,255,0.70)', textTransform: 'uppercase', letterSpacing: 1 },
  photo: { width: '100%', height: 220, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.06)' },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },

  warnBox: {
    width: '100%', backgroundColor: 'rgba(255,214,10,0.08)',
    borderWidth: 1, borderColor: 'rgba(255,214,10,0.35)',
    borderRadius: 16, padding: 16, marginBottom: 16, alignItems: 'center', gap: 6,
  },
  warnIcon: { fontFamily: Typography.fontFamily, fontSize: 28 },
  warnTitle: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', color: '#FFD60A' },
  warnMsg: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.60)', textAlign: 'center', lineHeight: 19 },

  badBox: {
    width: '100%', backgroundColor: 'rgba(255,59,48,0.10)',
    borderWidth: 1, borderColor: 'rgba(255,59,48,0.38)',
    borderRadius: 20, padding: 22, marginBottom: 20, alignItems: 'center', gap: 8,
  },
  badIcon: { fontFamily: Typography.fontFamily, fontSize: 36 },
  badTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: '#FF3B30' },
  badMsg: { fontFamily: Typography.fontFamily, fontSize: 13, color: 'rgba(255,255,255,0.60)', textAlign: 'center', lineHeight: 20 },
  tryAgainBtn: { marginTop: 8, backgroundColor: ORANGE, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 36 },
  tryAgainText: { fontFamily: Typography.fontFamily, fontSize: Typography.body, fontWeight: '700', color: '#FFF' },

  analyseBtn: {
    width: '100%', backgroundColor: ORANGE, borderRadius: 18,
    paddingVertical: 18, alignItems: 'center', marginBottom: 8,
    shadowColor: ORANGE, shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45, shadowRadius: 16, elevation: 8,
  },
  analyseBtnText: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '600', color: '#FFF', letterSpacing: 0.3 },

  scanVisualCard: {
    width: '100%', alignItems: 'center', padding: 18, paddingBottom: 22, gap: 8,
    borderRadius: 20, borderWidth: 1, borderColor: 'rgba(131,232,255,0.28)',
    backgroundColor: 'rgba(26,52,64,0.42)', overflow: 'hidden', marginBottom: 18,
  },
  scanVisualEyebrow: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '800', color: '#83E8FF', letterSpacing: 1.7 },
  scanVisualStage: { width: '100%', height: 300, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  scanOrbit: {
    position: 'absolute', width: 184, height: 276, borderRadius: 100,
    borderWidth: 1, borderColor: 'rgba(87,210,255,0.56)',
  },
  scanOrbitDot: {
    position: 'absolute', top: 22, left: 18, width: 10, height: 10, borderRadius: 5,
    backgroundColor: '#B5F5FF', shadowColor: '#61DFFF', shadowOpacity: 0.9, shadowRadius: 8, elevation: 5,
  },
  scanFigure: { width: 190, height: 270, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  scanSweep: {
    position: 'absolute', left: 0, right: 0, top: '50%', height: 2,
    backgroundColor: '#A6F4FF', opacity: 0.85,
    shadowColor: '#45D8FF', shadowOpacity: 1, shadowRadius: 10, elevation: 6,
  },
  scanVisualTitle: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '800', color: '#FFFFFF', marginTop: 2 },
  scanVisualCaption: { maxWidth: 300, fontFamily: Typography.fontFamily, fontSize: Typography.label, lineHeight: 20, color: 'rgba(255,255,255,0.72)', textAlign: 'center' },

  resultCard: {
    width: '100%', backgroundColor: SURFACE,
    borderRadius: 16, borderWidth: 1, borderColor: BORDER,
    padding: 18, gap: 12, marginBottom: 4,
  },
  resultTitle: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '700', color: ORANGE, textAlign: 'center', letterSpacing: 1, textTransform: 'uppercase' },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  resultItem: { alignItems: 'center', flex: 1 },
  resultValue: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '700', color: '#FFF' },
  resultLabel: { fontFamily: Typography.fontFamily, fontSize: 11, color: 'rgba(255,255,255,0.45)', marginTop: 3 },
  resultDivider: { width: 1, height: 30, backgroundColor: BORDER },
  insightBox: {
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12,
    padding: 14, gap: 6,
  },
  insightConfidence: { fontFamily: Typography.fontFamily, fontSize: 11, fontWeight: '700', color: ORANGE, textTransform: 'uppercase' },
  insightText: { fontFamily: Typography.fontFamily, fontSize: Typography.caption, color: 'rgba(255,255,255,0.68)', lineHeight: 18 },
  disclaimer: { fontFamily: Typography.fontFamily, fontSize: 10, color: 'rgba(255,255,255,0.28)', textAlign: 'center', lineHeight: 15 },

  doneBtn: {
    width: '100%', backgroundColor: ORANGE, borderRadius: 18,
    paddingVertical: 18, alignItems: 'center', marginTop: 16,
    shadowColor: ORANGE, shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45, shadowRadius: 16, elevation: 8,
  },
  doneBtnText: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, fontWeight: '600', color: '#FFF', letterSpacing: 0.3 },
  rescanLink: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', color: 'rgba(255,255,255,0.45)', textDecorationLine: 'underline' },
  retakeLink: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', color: 'rgba(255,255,255,0.45)', textDecorationLine: 'underline' },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
