import { Typography } from '@/src/theme/typography';
import { accountId, latestRecord, readRecord, saveRecords } from '@/services/accountData';
import { useAuth } from '@/src/auth/AuthProvider';
import { keepBodyPhoto, removeTemporaryPhoto } from '@/services/bodyPhotoFiles';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import React, { type ComponentType, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, AppState, Easing, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type ViewProps } from 'react-native';
import { Image } from 'expo-image';
import { ResizeMode, Video } from 'expo-av';
import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import Svg, { Circle, Line } from 'react-native-svg';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Speech from 'expo-speech';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { saveFitnessProfile, type FitnessProfile } from '../../services/fitnessProfileService';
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
import { advanceFrontGuide, advanceTurnGuide, newFrontGuide, newTurnGuide, poseQuality, readyForTurn, staysStill, TURN_CUES, type PoseSnapshot, type TurnGuideState } from '@/src/bodyScan/captureGuidance';
import { readSavedBodyScanEstimate, validateBodyScanEstimate, type BodyScanEstimate } from '@/src/bodyScan/resultValidation';
import { BODY_SCAN_FLOW_NAME, ENABLE_LEGACY_BODY_SCAN } from '@/src/bodyScan/flowConfig';

const ORANGE = '#E85D26';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';
type Screen = 'start' | 'clothingGuide' | 'camera' | 'photo' | 'rotation' | 'review';
type Pose = 'front' | 'side';
type ScanResult = BodyScanEstimate;
type NativePoseCameraHandle = {
  captureStill: () => Promise<string>;
  startRotationRecording: () => Promise<void>;
  stopRotationRecording: () => Promise<string>;
};
type NativePoseCameraApi = {
  extractRotationFrames: (videoUri: string, frameCount: number) => Promise<string[]>;
  getGuidedCaptureCapabilities?: () => Promise<{ version: number }>;
};
type NativePoseCameraProps = ViewProps & {
  active?: boolean;
  onCameraReady?: (event: { nativeEvent: Record<string, never> }) => void;
  onPoseDetected?: (event: { nativeEvent: PoseSnapshot }) => void;
  onCameraError?: (event: { nativeEvent: { message?: string } }) => void;
};

let NativePoseCameraView: ComponentType<NativePoseCameraProps & React.RefAttributes<NativePoseCameraHandle>> | null = null;
const NativePoseCameraApi = Platform.OS === 'ios'
  ? requireOptionalNativeModule('BodyPoseCamera') as NativePoseCameraApi | null
  : null;
if (NativePoseCameraApi) {
  try {
    NativePoseCameraView = requireNativeViewManager('BodyPoseCamera') as typeof NativePoseCameraView;
  } catch {
    NativePoseCameraView = null;
  }
}

function PoseSkeleton({ snapshot, width, height, mirrored }: { snapshot: PoseSnapshot; width: number; height: number; mirrored: boolean }) {
  const bones: [string, string][] = [
    ['nose', 'neck'], ['neck', 'leftShoulder'], ['neck', 'rightShoulder'], ['leftShoulder', 'rightShoulder'],
    ['leftShoulder', 'leftElbow'], ['leftElbow', 'leftWrist'], ['rightShoulder', 'rightElbow'], ['rightElbow', 'rightWrist'],
    ['leftShoulder', 'leftHip'], ['rightShoulder', 'rightHip'], ['leftHip', 'rightHip'],
    ['leftHip', 'leftKnee'], ['leftKnee', 'leftAnkle'], ['rightHip', 'rightKnee'], ['rightKnee', 'rightAnkle'],
  ];
  const coordinate = (name: string) => {
    const previewPoint = snapshot.previewJoints?.[name];
    if (previewPoint && previewPoint.confidence >= 0.18) return { x: previewPoint.x * width, y: previewPoint.y * height };
    const point = snapshot.joints[name];
    if (!point || point.confidence < 0.18) return null;
    return { x: (mirrored ? 1 - point.x : point.x) * width, y: (1 - point.y) * height };
  };
  return <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
    {bones.map(([from, to]) => {
      const a = coordinate(from); const b = coordinate(to);
      return a && b ? <Line key={`${from}-${to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#72E7FF" strokeWidth={3} strokeLinecap="round" opacity={0.95} /> : null;
    })}
    {Object.keys(snapshot.joints).map(name => {
      const point = coordinate(name);
      return point ? <Circle key={name} cx={point.x} cy={point.y} r={4.5} fill="#FFFFFF" stroke="#15B8E8" strokeWidth={2} /> : null;
    })}
  </Svg>;
}

async function boundedCapture<T>(promise: Promise<T>, milliseconds: number, onLate: (value: T) => void): Promise<T> {
  let expired = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const guarded = promise.then(value => { if (expired) onLate(value); return value; });
  try {
    return await Promise.race([guarded, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => { expired = true; reject(new Error('The camera took too long. Please restart this capture.')); }, milliseconds);
    })]);
  } finally { if (timeout) clearTimeout(timeout); }
}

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
      <Text style={styles.scanVisualEyebrow}>PREPARING A VISUAL ESTIMATE</Text>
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
      <Text style={styles.scanVisualCaption}>Reviewing your photos for a body composition estimate. This animation is an illustration, not a reconstruction of your body.</Text>
    </View>
  );
}

export default function BodyScanScreen() {
  const owner = useAuth().session?.user.id;
  return <BodyScanContent key={owner ?? 'signed-out'} owner={owner} />;
}

function BodyScanContent({ owner }: { owner: string | undefined }) {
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
  const poseCameraRef = useRef<NativePoseCameraHandle>(null);
  const [nativePoseUnavailable, setNativePoseUnavailable] = useState(false);
  const [guidedCapability, setGuidedCapability] = useState<'unchecked' | 'checking' | 'ready' | 'updateRequired'>('unchecked');
  const [guidedNotice, setGuidedNotice] = useState('Follow the short introduction, then let the camera coach your front photo and slow turn.');
  const hasNativePoseCamera = Platform.OS === 'ios' && NativePoseCameraView !== null && !nativePoseUnavailable;
  const PoseCameraView = NativePoseCameraView as ComponentType<NativePoseCameraProps & React.RefAttributes<NativePoseCameraHandle>>;
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [cameraMounted, setCameraMounted] = useState(false);
  const [cameraSession, setCameraSession] = useState(0);
  const cameraSessionRef = useRef(0);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [cameraStalled, setCameraStalled] = useState(false);
  const [frameHeight, setFrameHeight] = useState(0);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const operationRef = useRef(0);
  const mountedRef = useRef(true);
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
  const [poseSnapshot, setPoseSnapshot] = useState<PoseSnapshot | null>(null);
  const [coachMessage, setCoachMessage] = useState('Position your phone upright on a stable support.');
  const [frontCountdown, setFrontCountdown] = useState(0);
  const [guidanceUnsupported, setGuidanceUnsupported] = useState(false);
  const frontGuideRef = useRef(newFrontGuide());
  const [guidePaused, setGuidePaused] = useState(false);
  const [uploadingPose, setUploadingPose] = useState<Pose | null>(null);
  const [counting, setCounting] = useState(false);
  const [timer, setTimer] = useState(12);
  const [sound, setSound] = useState(true);
  const [pendingPhoto, setPendingPhoto] = useState<{ uri: string; b64: string; pose: Pose } | null>(null);
  const [frontUri, setFrontUri] = useState<string | null>(null);
  const [frontB64, setFrontB64] = useState('');
  const [sideUri, setSideUri] = useState<string | null>(null);
  const [sideB64, setSideB64] = useState('');
  const [rotationVideoUri, setRotationVideoUri] = useState<string | null>(null);
  const [rotationFramesUri, setRotationFramesUri] = useState<string[]>([]);
  const [rotationFramesB64, setRotationFramesB64] = useState<string[]>([]);
  const [rotationRecording, setRotationRecording] = useState(false);
  const rotationRecordingRef = useRef(false);
  const [rotationSeconds, setRotationSeconds] = useState(0);
  const [rotationStage, setRotationStage] = useState(0);
  const [rotationProcessing, setRotationProcessing] = useState(false);
  const [rotationReady, setRotationReady] = useState(false);
  const rotationReadySince = useRef(0);
  const rotationReadyAnchor = useRef<PoseSnapshot | null>(null);
  const rotationNotBefore = useRef(0);
  const [rotationPrepSeconds, setRotationPrepSeconds] = useState(0);
  const [rotationAutoPaused, setRotationAutoPaused] = useState(false);
  const startRotationLatest = useRef<() => void>(() => {});
  const [rotationGuideComplete, setRotationGuideComplete] = useState(false);
  const [turnConfirmed, setTurnConfirmed] = useState(false);
  const turnGuideRef = useRef<TurnGuideState | null>(null);
  const startingRotationRef = useRef(false);
  const cancelRotationRef = useRef<(message?: string) => void>(() => {});
  const [scanning, setScanning] = useState(false);
  const [previousResult, setPreviousResult] = useState<ScanResult | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [imageUnusable, setImageUnusable] = useState(false);
  const [unusableReason, setUnusableReason] = useState('');
  const scanFiles = useRef(new Set<string>());
  const clearScanFiles = () => { for (const uri of scanFiles.current) removeTemporaryPhoto(uri); scanFiles.current.clear(); };
  const captureLatest = useRef<() => void>(() => {});
  const finishRotationCaptureRef = useRef<() => void>(() => {});
  const finishingRotationRef = useRef(false);
  const poseSnapshotRef = useRef<PoseSnapshot | null>(null);
  const soundRef = useRef(sound); soundRef.current = sound;
  const captureContext = useRef({ isFocused, appActive, screen }); captureContext.current = { isFocused, appActive, screen };
  const lastSpeechRef = useRef({ key: '', time: 0 });
  const speakGuidance = useCallback((message: string, key = message, immediate = false) => {
    const context = captureContext.current;
    if (!soundRef.current || !context.isFocused || !context.appActive || (context.screen !== 'camera' && context.screen !== 'rotation')) return;
    const now = Date.now(); const last = lastSpeechRef.current;
    if ((last.key === key && now - last.time < (immediate ? 1800 : 10000)) || (!immediate && now - last.time < 3200)) return;
    lastSpeechRef.current = { key, time: now };
    Speech.stop(); Speech.speak(message, { rate: 0.9 });
  }, []);
  useEffect(() => { if (!sound) Speech.stop(); lastSpeechRef.current = { key: '', time: 0 }; }, [sound]);

  useEffect(() => {
    if (!hasNativePoseCamera || screen !== 'camera' || pose !== 'front' || !cameraReady || !appActive || !isFocused || guidePaused || capturing) return;
    const update = () => {
      const snapshot = poseSnapshotRef.current;
      const quality = poseQuality(snapshot, Date.now());
      setGuidanceUnsupported(!!quality.unsupported);
      const next = advanceFrontGuide(frontGuideRef.current, snapshot, Date.now());
      frontGuideRef.current = next.state;
      setCoachMessage(next.message); setFrontCountdown(next.seconds);
      if (next.seconds) speakGuidance(String(next.seconds), `front-count-${next.seconds}`, true);
      else speakGuidance(next.message);
      if (next.capture) captureLatest.current();
    };
    update(); const interval = setInterval(update, 200);
    return () => clearInterval(interval);
  }, [hasNativePoseCamera, screen, pose, cameraReady, appActive, isFocused, guidePaused, capturing, speakGuidance]);

  useEffect(() => {
    if (screen !== 'rotation' || !cameraReady || !appActive || !isFocused || rotationProcessing) return;
    const update = () => {
      const now = Date.now(); const snapshot = poseSnapshotRef.current;
      if (!rotationRecordingRef.current || !turnGuideRef.current) {
        const quality = poseQuality(snapshot, now);
        setGuidanceUnsupported(!!quality.unsupported);
        const inPosition = quality.ready && readyForTurn(snapshot);
        if (!inPosition) { rotationReadySince.current = 0; rotationReadyAnchor.current = null; }
        else if (!snapshot || !staysStill(rotationReadyAnchor.current, snapshot, 0.03)) { rotationReadySince.current = now; rotationReadyAnchor.current = snapshot; }
        const prepStartsAt = Math.max(rotationReadySince.current + 1200, rotationNotBefore.current);
        const ready = inPosition && now >= prepStartsAt;
        setRotationReady(ready);
        const seconds = ready && !rotationAutoPaused ? Math.max(0, Math.ceil((prepStartsAt + 3000 - now) / 1000)) : 0;
        setRotationPrepSeconds(seconds);
        const message = rotationAutoPaused ? 'Turn preparation paused. Resume when you are ready.' : !quality.ready ? quality.message : !readyForTurn(snapshot) ? 'Face forward with both arms relaxed, slightly away from your sides.' : ready ? 'Get ready. Turn slowly when the countdown finishes.' : 'Hold still. We will start the turn automatically.';
        setCoachMessage(message);
        if (seconds) speakGuidance(String(seconds), `turn-count-${seconds}`, true);
        else if (now >= rotationNotBefore.current) speakGuidance(message);
        if (ready && !rotationAutoPaused && !seconds && !startingRotationRef.current) startRotationLatest.current();
        return;
      }
      const next = advanceTurnGuide(turnGuideRef.current, snapshot, now);
      turnGuideRef.current = next.state;
      setRotationStage(Math.min(next.state.stage, 3));
      setRotationSeconds(Math.floor((now - next.state.startedAt) / 1000));
      setCoachMessage(next.message); speakGuidance(next.message);
      if (next.retry) cancelRotationRef.current('Tracking was interrupted or a guided view was missing. Your front photo is safe. Please try the turn again.');
      else if (next.complete) { setRotationGuideComplete(true); finishRotationCaptureRef.current(); }
    };
    update(); const interval = setInterval(update, 200);
    return () => clearInterval(interval);
  }, [screen, cameraReady, appActive, isFocused, rotationProcessing, rotationAutoPaused, speakGuidance]);

  const stopCapture = useCallback(() => {
    operationRef.current += 1;
    busyRef.current = false;
    setCounting(false);
    setCapturing(false);
    setUploadingPose(null);
    setScanning(false);
    setFrontCountdown(0); frontGuideRef.current = newFrontGuide();
    poseSnapshotRef.current = null; setPoseSnapshot(null);
    setCameraMounted(false); setCameraReady(false); cameraSessionRef.current += 1;
    turnGuideRef.current = null; setRotationProcessing(false);
    setRotationPrepSeconds(0); rotationReadySince.current = 0; rotationReadyAnchor.current = null;
    setGuidedCapability(value => value === 'checking' ? 'unchecked' : value);
    Speech.stop();
  }, []);
  useEffect(() => {
    if (ENABLE_LEGACY_BODY_SCAN || !guidanceUnsupported || (screen !== 'camera' && screen !== 'rotation')) return;
    stopCapture(); setGuidedCapability('updateRequired'); setNativePoseUnavailable(true);
    setGuidedNotice('The installed camera module does not support fresh guided tracking. Install the latest compatible app build to use AI Body Scan 360.');
    setScreen('start');
  }, [guidanceUnsupported, screen, stopCapture]);
  useFocusEffect(useCallback(() => () => {
    stopCapture();
    if (rotationRecordingRef.current) {
      rotationRecordingRef.current = false;
      void poseCameraRef.current?.stopRotationRecording().then(removeTemporaryPhoto).catch(() => {});
    }
    clearScanFiles();
    photoConsent.current = false; setHasPhotoConsent(false);
    setPendingPhoto(null); setFrontUri(null); setSideUri(null); setFrontB64(''); setSideB64('');
    setRotationFramesUri([]); setRotationFramesB64([]); setRotationVideoUri(null); setRotationRecording(false);
    setRotationGuideComplete(false); setTurnConfirmed(false);
    setScanResult(null); setScreen('start'); setSamplesVisible(false);
  }, [stopCapture]));
  useEffect(() => {
    let mounted = true;
    mountedRef.current = true;
    logScreenView('BodyScanScreen');
    if (owner) {
      latestRecord<unknown>(owner, 'body_scan_result').then(value => { if (mounted) setPreviousResult(readSavedBodyScanEstimate(value)); }).catch(() => {});
      readRecord<FitnessProfile>(owner, 'profile', 'fitness').then(value => { if (mounted) setProfile(value); }).catch(() => {});
    }
    const listener = AppState.addEventListener('change', state => {
      setAppActive(state === 'active');
      if (state !== 'active') {
        setCounting(false); Speech.stop();
        if (rotationRecordingRef.current) {
          rotationRecordingRef.current = false;
          setRotationRecording(false);
          void poseCameraRef.current?.stopRotationRecording().then(removeTemporaryPhoto).catch(() => {});
        }
      }
      if (!ENABLE_LEGACY_BODY_SCAN && state === 'background') {
        guideCameraStarted.current = true; stopCapture(); setScreen('start');
        setGuidedNotice('The scan paused when you left the app. Restart when you are ready. Accepted views stay private on this screen until you leave or start over.');
      }
      else if (state !== 'active' && (captureContext.current.screen === 'camera' || captureContext.current.screen === 'rotation')) { stopCapture(); setScreen('start'); }
      else if (state === 'background') stopCapture();
    });
    return () => { mounted = false; mountedRef.current = false; operationRef.current += 1; listener.remove(); };
  }, [stopCapture, owner]);

  // Release the native session before reusing the same lens for another pose.
  // Tokens prevent a callback from a retiring camera enabling the next one.
  useEffect(() => {
    const session = ++cameraSessionRef.current;
    setCameraMounted(false); setCameraReady(false); setCameraStalled(false);
    setCounting(false); setTimer(12);
    poseSnapshotRef.current = null; setPoseSnapshot(null); setFrontCountdown(0);
    frontGuideRef.current = newFrontGuide(); setGuidePaused(false); setGuidanceUnsupported(false);
    rotationReadySince.current = 0; setRotationReady(false);
    rotationReadyAnchor.current = null; setRotationPrepSeconds(0); setRotationAutoPaused(false);
    if ((screen !== 'camera' && screen !== 'rotation') || !isFocused || !appActive || samplesVisible || (!ENABLE_LEGACY_BODY_SCAN && guidedCapability !== 'ready')) return;
    const restart = setTimeout(() => {
      setCameraSession(session); setCameraMounted(true);
    }, 250);
    return () => { clearTimeout(restart); cameraSessionRef.current += 1; };
  }, [screen, facing, pose, isFocused, appActive, samplesVisible, cameraAttempt, guidedCapability]);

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
    setRotationVideoUri(null); setRotationFramesUri([]); setRotationFramesB64([]); setRotationRecording(false);
    rotationRecordingRef.current = false;
    setPoseSnapshot(null); poseSnapshotRef.current = null; frontGuideRef.current = newFrontGuide();
    setRotationGuideComplete(false); setTurnConfirmed(false); setRotationProcessing(false);
    setPendingPhoto(null); setPose('front');
    setScanResult(null); setImageUnusable(false); setUnusableReason('');
  }, [stopCapture]);
  const retake = (nextPose: Pose) => {
    if (!ENABLE_LEGACY_BODY_SCAN) {
      resetScan(); setGuidedNotice('Ready for a new front photo and guided turn. Watch the introduction, then follow the live coach.'); setScreen('start'); return;
    }
    stopCapture(); setPose(nextPose); setPendingPhoto(null);
    if (nextPose === 'front') {
      if (rotationVideoUri) { removeTemporaryPhoto(rotationVideoUri); scanFiles.current.delete(rotationVideoUri); }
      for (const uri of rotationFramesUri) { removeTemporaryPhoto(uri); scanFiles.current.delete(uri); }
      setRotationVideoUri(null); setRotationFramesUri([]); setRotationFramesB64([]);
    }
    setScanResult(null); setImageUnusable(false); setUnusableReason('');
    setScreen('start');
  };
  const checkGuidedCapabilities = async (operation: number): Promise<boolean> => {
    if (ENABLE_LEGACY_BODY_SCAN) return true;
    const unavailable = () => {
      if (operation !== operationRef.current || !mountedRef.current) return;
      setGuidedCapability('updateRequired'); setNativePoseUnavailable(true);
      setGuidedNotice('This installed app does not include the guided 360 camera. Install the latest compatible iOS development build or release to continue.');
      setScreen('start');
    };
    if (!NativePoseCameraView || typeof NativePoseCameraApi?.getGuidedCaptureCapabilities !== 'function') { unavailable(); return false; }
    try {
      setGuidedCapability('checking');
      const capabilities = await boundedCapture(NativePoseCameraApi.getGuidedCaptureCapabilities(), 5000, () => {});
      if (operation !== operationRef.current || !mountedRef.current || !photoConsent.current) return false;
      if (!capabilities || typeof capabilities.version !== 'number' || !Number.isFinite(capabilities.version) || capabilities.version < 1) { unavailable(); return false; }
      setGuidedCapability('ready'); setNativePoseUnavailable(false); return true;
    } catch { unavailable(); return false; }
  };
  const restartGuidedCapture = (resumeTurn = false) => {
    if (ENABLE_LEGACY_BODY_SCAN || !photoConsent.current) return;
    if (!resumeTurn) {
      resetScan(); guideCameraStarted.current = false; setGuideFinished(false); setScreen('clothingGuide'); return;
    }
    const operation = ++operationRef.current;
    void checkGuidedCapabilities(operation).then(ready => {
      if (!ready || operation !== operationRef.current || !captureContext.current.isFocused || !captureContext.current.appActive) return;
      setPose('front'); setCameraAttempt(value => value + 1); setScreen('rotation');
    });
  };
  const guidedCameraError = (message: string, updateRequired = false) => {
    const camera = poseCameraRef.current;
    if (rotationRecordingRef.current && camera) void camera.stopRotationRecording().then(removeTemporaryPhoto).catch(() => {});
    rotationRecordingRef.current = false; setRotationRecording(false);
    stopCapture(); setGuidedNotice(message); setScreen('start');
    if (updateRequired) { setGuidedCapability('updateRequired'); setNativePoseUnavailable(true); }
  };
  const startCamera = async (nextPose: Pose) => {
    if (!photoConsent.current || !owner || !captureContext.current.isFocused || !captureContext.current.appActive) return;
    if (!ENABLE_LEGACY_BODY_SCAN && nextPose !== 'front') return;
    const operation = ++operationRef.current;
    try {
      if (!await checkGuidedCapabilities(operation)) return;
      const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
      if (operation !== operationRef.current) return;
      if (!permission.granted) {
        if (!ENABLE_LEGACY_BODY_SCAN) { setGuidedNotice('Camera access is needed for AI Body Scan 360. Allow it in Settings, then restart the guided scan.'); setScreen('start'); }
        Alert.alert('Camera access needed', ENABLE_LEGACY_BODY_SCAN ? 'Allow camera access in Settings, or choose a photo from your library.' : 'Allow camera access in Settings to use AI Body Scan 360.', [
          { text: 'Not now', style: 'cancel' }, { text: 'Open Settings', onPress: () => { void Linking.openSettings(); } },
        ]);
        return;
      }
      busyRef.current = false; setCapturing(false);
      setPose(nextPose); setCameraReady(false); setCounting(false); setTimer(12);
      setPoseSnapshot(null); poseSnapshotRef.current = null; frontGuideRef.current = newFrontGuide();
      setGuidePaused(false); setFrontCountdown(0);
      lastSpeechRef.current = { key: '', time: 0 };
      setCameraAttempt(value => value + 1); setScreen('camera');
    } catch { if (ENABLE_LEGACY_BODY_SCAN) Alert.alert('Camera unavailable', 'Please try again or choose a photo.'); else guidedCameraError('The guided camera could not start. Check camera access and restart the scan.'); }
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
    if (!photoConsent.current || !captureContext.current.isFocused || !captureContext.current.appActive || (!cameraRef.current && !poseCameraRef.current) || !cameraReady || busyRef.current) return;
    if (hasNativePoseCamera && pose === 'front' && !poseQuality(poseSnapshotRef.current, Date.now()).ready) {
      frontGuideRef.current = newFrontGuide(); setFrontCountdown(0); return;
    }
    busyRef.current = true; setCapturing(true); setCounting(false); Speech.stop();
    const operation = ++operationRef.current;
    const capturedPose = pose;
    let copiedUri: string | null = null;
    try {
      if (!ENABLE_LEGACY_BODY_SCAN && (!hasNativePoseCamera || !poseCameraRef.current || capturedPose !== 'front')) throw new Error('The guided camera needs the latest compatible app build.');
      const capturePromise = hasNativePoseCamera && poseCameraRef.current
        ? poseCameraRef.current.captureStill()
        : cameraRef.current!.takePictureAsync({ quality: 0.85, skipProcessing: false }).then(photo => photo?.uri);
      const sourceUri = await boundedCapture(capturePromise, 12000, uri => { if (uri) removeTemporaryPhoto(uri); });
      if (!sourceUri) throw new Error('No photo captured.');
      if (operation !== operationRef.current) { removeTemporaryPhoto(sourceUri); return; }
      const uri = keepBodyPhoto(sourceUri);
      copiedUri = uri;
      if (sourceUri !== uri) removeTemporaryPhoto(sourceUri);
      scanFiles.current.add(uri);
      const b64 = await boundedCapture(compressForApi(uri), 12000, () => {});
      if (operation !== operationRef.current) { removeTemporaryPhoto(uri); scanFiles.current.delete(uri); return; }
      if (hasNativePoseCamera && capturedPose === 'front') {
        setFrontUri(uri); setFrontB64(b64); setPendingPhoto(null);
        for (const oldUri of rotationFramesUri) { removeTemporaryPhoto(oldUri); scanFiles.current.delete(oldUri); }
        setRotationFramesUri([]); setRotationFramesB64([]); setRotationGuideComplete(false); setTurnConfirmed(false);
        rotationNotBefore.current = Date.now() + 4200;
        speakGuidance('Front captured. Stay still. Your turn starts next.', 'front-captured', true);
        setScreen('rotation');
      } else if (ENABLE_LEGACY_BODY_SCAN) { setPendingPhoto({ uri, b64, pose: capturedPose }); setScreen('photo'); }
    } catch (error: any) {
      if (copiedUri) { removeTemporaryPhoto(copiedUri); scanFiles.current.delete(copiedUri); }
      if (operation === operationRef.current) {
        stopCapture(); setScreen('start');
        if (!ENABLE_LEGACY_BODY_SCAN) setGuidedNotice(error?.message || 'We could not get a clear front photo. Restart the guided scan and follow the framing instructions.');
        Alert.alert('Try this photo again', error?.message || 'Restart this view to try again. Your accepted photos are safe.');
      }
    } finally { if (operation === operationRef.current) { busyRef.current = false; setCapturing(false); } }
  };
  captureLatest.current = () => { void capturePhoto(); };
  useEffect(() => {
    if (!ENABLE_LEGACY_BODY_SCAN || screen !== 'camera' || !cameraReady || !counting || (hasNativePoseCamera && pose === 'front')) return;
    let remaining = 12;
    if (soundRef.current) Speech.speak(pose === 'front' ? 'Face the camera. Keep your full body in the frame.' : 'Turn to the side. Keep your full body in the frame.', { rate: 0.92 });
    const interval = setInterval(() => {
      remaining -= 1; setTimer(remaining);
      if (soundRef.current && remaining > 0 && remaining <= 3) Speech.speak(String(remaining));
      if (remaining <= 0) { clearInterval(interval); captureLatest.current(); }
    }, 1000);
    return () => { clearInterval(interval); Speech.stop(); };
  }, [screen, cameraReady, counting, pose, hasNativePoseCamera]);

  const pickFromGallery = async (nextPose: Pose) => {
    if (!ENABLE_LEGACY_BODY_SCAN) return;
    if (!owner || !photoConsent.current || busyRef.current) return;
    busyRef.current = true; setUploadingPose(nextPose);
    const operation = ++operationRef.current;
    let copiedUri: string | null = null;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
      if (result.canceled || !result.assets?.[0]) return;
      if (operation !== operationRef.current) { removeTemporaryPhoto(result.assets[0].uri); return; }
      const uri = keepBodyPhoto(result.assets[0].uri);
      copiedUri = uri;
      scanFiles.current.add(uri);
      const b64 = await boundedCapture(compressForApi(uri), 12000, () => {});
      if (operation !== operationRef.current) { removeTemporaryPhoto(uri); scanFiles.current.delete(uri); return; }
      setPose(nextPose); setPendingPhoto({ uri, b64, pose: nextPose }); setScreen('photo');
    } catch { if (copiedUri) { removeTemporaryPhoto(copiedUri); scanFiles.current.delete(copiedUri); } if (operation === operationRef.current) Alert.alert('Could not use photo', 'Please choose another photo or use the camera.'); }
    finally { if (operation === operationRef.current) { busyRef.current = false; setUploadingPose(null); } }
  };
  const usePhoto = () => {
    if (!ENABLE_LEGACY_BODY_SCAN) return;
    if (!pendingPhoto) return;
    const photo = pendingPhoto;
    if (photo.pose === 'front') { setFrontUri(photo.uri); setFrontB64(photo.b64); }
    else { setSideUri(photo.uri); setSideB64(photo.b64); }
    setPendingPhoto(null);
    if (photo.pose === 'front' && hasNativePoseCamera) {
      if (rotationVideoUri) removeTemporaryPhoto(rotationVideoUri);
      for (const uri of rotationFramesUri) removeTemporaryPhoto(uri);
      setRotationVideoUri(null); setRotationFramesUri([]); setRotationFramesB64([]); setPoseSnapshot(null); poseSnapshotRef.current = null;
      setRotationGuideComplete(false); setTurnConfirmed(false); setRotationStage(0); setRotationSeconds(0);
      setScreen('rotation');
    }
    else if ((photo.pose === 'front' && sideUri) || (photo.pose === 'side' && frontUri)) setScreen('review');
    else { setPose(photo.pose === 'front' ? 'side' : 'front'); setScreen('start'); }
  };

  const finishRotationCapture = async () => {
    if (!rotationRecordingRef.current || !poseCameraRef.current || finishingRotationRef.current || (turnGuideRef.current?.stage ?? 0) < TURN_CUES.length) return;
    finishingRotationRef.current = true;
    const camera = poseCameraRef.current;
    const operation = ++operationRef.current;
    busyRef.current = true; setRotationProcessing(true);
    setRotationRecording(false);
    rotationRecordingRef.current = false;
    Speech.stop();
    const createdFiles = new Set<string>();
    const current = () => operation === operationRef.current && photoConsent.current && captureContext.current.isFocused && captureContext.current.appActive;
    const discard = () => { for (const uri of createdFiles) { removeTemporaryPhoto(uri); scanFiles.current.delete(uri); } };
    try {
      const videoUri = await boundedCapture(camera.stopRotationRecording(), 12000, removeTemporaryPhoto);
      createdFiles.add(videoUri);
      if (!current()) { discard(); return; }
      setCameraMounted(false); setCameraReady(false); cameraSessionRef.current += 1;
      if (rotationVideoUri) { removeTemporaryPhoto(rotationVideoUri); scanFiles.current.delete(rotationVideoUri); }
      setRotationVideoUri(videoUri);
      scanFiles.current.add(videoUri);
      const frameUris = NativePoseCameraApi ? await boundedCapture(NativePoseCameraApi.extractRotationFrames(videoUri, 10), 30000, uris => uris.forEach(removeTemporaryPhoto)) : null;
      if (!frameUris) throw new Error('Rotation-frame processing is unavailable in this app build.');
      frameUris.forEach(uri => { createdFiles.add(uri); scanFiles.current.add(uri); });
      if (!current()) { discard(); return; }
      const frameB64: string[] = [];
      for (const frameUri of frameUris) {
        scanFiles.current.add(frameUri);
        frameB64.push(await boundedCapture(compressForApi(frameUri), 12000, () => {}));
        if (!current()) { discard(); return; }
      }
      if (frameB64.length < 8) throw new Error('We could not collect enough clear views. Please record the turn again.');
      removeTemporaryPhoto(videoUri);
      scanFiles.current.delete(videoUri);
      setRotationVideoUri(null);
      setRotationFramesUri(frameUris);
      setRotationFramesB64(frameB64);
      setScreen('review');
    } catch (error: any) {
      discard();
      if (current()) {
        setRotationVideoUri(null); setRotationFramesUri([]); setRotationFramesB64([]); setRotationGuideComplete(false);
        if (ENABLE_LEGACY_BODY_SCAN) setCameraAttempt(value => value + 1);
        else { setGuidedNotice(error?.message || 'We could not collect clear views. Continue the guided turn or start a new scan.'); setScreen('start'); }
        Alert.alert('Try the turn again', error?.message || 'We could not collect clear views. Your front photo is safe.');
      }
    } finally {
      if (operation === operationRef.current) finishingRotationRef.current = false;
      if (current()) { busyRef.current = false; setRotationProcessing(false); }
    }
  };
  finishRotationCaptureRef.current = () => { void finishRotationCapture(); };

  const startRotationCapture = async () => {
    if (!photoConsent.current || !poseCameraRef.current || busyRef.current || startingRotationRef.current || !rotationReady) return;
    const snapshot = poseSnapshotRef.current;
    const guide = snapshot && poseQuality(snapshot, Date.now()).ready ? newTurnGuide(snapshot, Date.now()) : null;
    if (!guide) { setCoachMessage('Face forward and keep your whole body visible before starting.'); return; }
    const camera = poseCameraRef.current;
    const operation = ++operationRef.current;
    startingRotationRef.current = true;
    try {
      finishingRotationRef.current = false;
      setRotationSeconds(0); setRotationStage(0); setTurnConfirmed(false); setRotationGuideComplete(false);
      await boundedCapture(camera.startRotationRecording(), 10000, () => { void camera.stopRotationRecording().then(removeTemporaryPhoto).catch(() => {}); });
      if (operation !== operationRef.current || !captureContext.current.appActive || !captureContext.current.isFocused) {
        void camera.stopRotationRecording().then(removeTemporaryPhoto).catch(() => {}); return;
      }
      turnGuideRef.current = { ...guide, startedAt: Date.now(), stageStartedAt: Date.now() };
      setRotationRecording(true);
      rotationRecordingRef.current = true;
      speakGuidance(TURN_CUES[0].spoken, 'turn-start', true);
    } catch (error: any) {
      if (operation === operationRef.current) { if (ENABLE_LEGACY_BODY_SCAN) setCameraAttempt(value => value + 1); else guidedCameraError(error?.message || 'The turn could not start. Please retry the guided scan.'); Alert.alert('Could not start the turn', error?.message || 'Please try again.'); }
    } finally { startingRotationRef.current = false; }
  };
  startRotationLatest.current = () => { void startRotationCapture(); };
  const cancelRotationCapture = async (retryMessage?: string) => {
    const camera = poseCameraRef.current;
    const recording = rotationRecordingRef.current;
    rotationRecordingRef.current = false;
    stopCapture();
    setRotationRecording(false);
    setRotationGuideComplete(false); setTurnConfirmed(false);
    setScreen('start');
    if (!ENABLE_LEGACY_BODY_SCAN) setGuidedNotice(retryMessage || 'The turn was canceled. Your accepted front photo is private and ready if you want to try the guided turn again.');
    if (recording && camera) {
      try { removeTemporaryPhoto(await boundedCapture(camera.stopRotationRecording(), 12000, removeTemporaryPhoto)); } catch { /* A retiring session may already have stopped. */ }
    }
    if (retryMessage && captureContext.current.isFocused) Alert.alert('Try the guided turn again', retryMessage);
  };
  cancelRotationRef.current = message => { void cancelRotationCapture(message); };
  const usePhotoFallback = () => {
    if (!ENABLE_LEGACY_BODY_SCAN) { guidedCameraError('The guided camera is unavailable. Restart AI Body Scan 360, or install the latest compatible app build.', true); return; }
    const camera = poseCameraRef.current;
    if (rotationRecordingRef.current && camera) void camera.stopRotationRecording().then(removeTemporaryPhoto).catch(() => {});
    rotationRecordingRef.current = false; setRotationRecording(false);
    stopCapture(); setNativePoseUnavailable(true); setPose(frontUri ? 'side' : 'front'); setScreen('start');
  };
  const receivePose = (snapshot: PoseSnapshot, session: number) => {
    const context = captureContext.current;
    if (session !== cameraSessionRef.current || !context.isFocused || !context.appActive || (context.screen !== 'camera' && context.screen !== 'rotation')) return;
    poseSnapshotRef.current = snapshot; setPoseSnapshot(snapshot);
  };

  const progress = () => <View style={styles.progressRow}>
    {(hasNativePoseCamera ? ['front', 'turn'] : ['front', 'side']).map((value, index) => {
      const complete = value === 'front' ? !!frontUri : hasNativePoseCamera ? rotationFramesUri.length > 0 : !!sideUri;
      const active = value === 'front' ? screen !== 'rotation' : hasNativePoseCamera ? screen === 'rotation' : pose === 'side';
      return <View key={value} style={[styles.progressStep, active && styles.progressSelected]}>
        <Text style={styles.progressText}>{complete ? '✓' : index + 1} · {value === 'front' ? 'Front' : hasNativePoseCamera ? '360° turn' : 'Side'}</Text>
      </View>;
    })}
  </View>;
  const renderStart = () => <ScrollView contentContainerStyle={[styles.guideScroll, { paddingBottom: insets.bottom + 24 }]}>
    {progress()}
    {previousResult && <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction}
      onPress={() => Alert.alert('Last saved body scan', [
        'Estimated body fat ' + previousResult.bodyFatLow + '–' + previousResult.bodyFatHigh + '%',
        previousResult.bodyType, previousResult.muscleMass, previousResult.assessment, previousResult.nutritionFocus,
      ].filter(Boolean).join('\n\n'))}><Text style={styles.secondaryActionText}>View last saved result</Text></TouchableOpacity>}
    <Text style={styles.reviewTitle}>{pose === 'front' ? 'First, face the camera' : hasNativePoseCamera ? 'Guided full-body turn' : 'Next, turn to the side'}</Text>
    <Text style={styles.reviewSub}>{pose === 'front' ? hasNativePoseCamera ? 'Follow the spoken position and movement checks. A clear front photo is taken automatically, then we guide your turn.' : 'Two photos. One simple step at a time.' : 'Turn 90° so either side of your body faces the camera.'}</Text>
    <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => setSamplesVisible(true)}><Text style={styles.secondaryActionText}>🖼️ Sample Pics</Text></TouchableOpacity>
    <View style={styles.poseIllustration}><BodyOutline pose={pose} gender={profile?.gender ?? 'other'} color={themeColor(ORANGE)} height={190} /></View>
    <View style={styles.guideCard}>
      <Text style={styles.guideLine}>📱 Prop your phone upright at about waist height on a stable support, or ask someone to help. Live guidance checks tilt, not physical phone height.</Text>
      <Text style={styles.guideLine}>☀️ Use a well-lit space and keep your head and feet visible.</Text>
      <Text style={styles.guideLine}>{pose === 'front' ? hasNativePoseCamera ? '🧍 Follow the live skeleton guide. Raise your hands when asked, then relax with your arms slightly away from your sides.' : '🧍 Stand naturally with your arms slightly away from your body.' : '↪️ Look straight ahead, relax your shoulders, and keep your arms at your sides.'}</Text>
      <Text style={styles.guideLine}>👕 Wear fitted clothing that you feel comfortable in.</Text>
    </View>
    {hasNativePoseCamera && frontUri && rotationFramesUri.length === 0 && <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => { setPose('front'); setPoseSnapshot(null); poseSnapshotRef.current = null; setScreen('rotation'); }}><Text style={styles.secondaryActionText}>Continue Guided Turn</Text></TouchableOpacity>}
    <TouchableOpacity accessibilityRole="button" disabled={!!uploadingPose} style={styles.analyseBtn} onPress={beginCapture}>
      <Text style={styles.analyseBtnText}>{hasNativePoseCamera ? frontUri ? 'Retake Front Photo' : 'Start Live Scan' : `Take ${pose === 'front' ? 'Front' : 'Side'} Photo`}</Text>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" disabled={!!uploadingPose} style={styles.secondaryAction} onPress={() => { void pickFromGallery(pose); }}>
      {uploadingPose ? <ActivityIndicator color={themeColor(ORANGE)} /> : <Text style={styles.secondaryActionText}>Choose a Photo Instead</Text>}
    </TouchableOpacity>
    {frontUri && sideUri && <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => setScreen('review')}><Text style={styles.secondaryActionText}>Back to Both Photos</Text></TouchableOpacity>}
    <Text style={styles.privacyNote}>Photos are sent to our AI service only when you tap Analyze. Photo-based estimates are for trend tracking, not medical measurements.</Text>
  </ScrollView>;

  const renderGuidedRestart = () => <ScrollView contentContainerStyle={[styles.guideScroll, { paddingBottom: insets.bottom + 24 }]}>
    <Text style={styles.reviewTitle}>{guidedCapability === 'updateRequired' ? 'Update required' : 'Your guided 360 scan'}</Text>
    <View style={styles.poseIllustration}><BodyOutline pose="front" gender={profile?.gender ?? 'other'} color={themeColor(ORANGE)} height={190} /></View>
    <Text style={styles.guideLine}>{guidedNotice}</Text>
    <View style={styles.guideCard}>
      <Text style={styles.guideLine}>📱 Set your phone upright on a stable support, with room to show your whole body.</Text>
      <Text style={styles.guideLine}>🧍 The live coach checks your position and hand movement, then takes your front photo automatically.</Text>
      <Text style={styles.guideLine}>↪️ Follow the slow-turn cues. Review the captured views before you choose Analyze.</Text>
    </View>
    {guidedCapability === 'checking' ? <ActivityIndicator color={themeColor(ORANGE)} /> : guidedCapability === 'updateRequired' ?
      <TouchableOpacity accessibilityRole="button" style={styles.analyseBtn} onPress={() => { void startCamera('front'); }}><Text style={styles.analyseBtnText}>Check Installed Build</Text></TouchableOpacity> : <>
        {frontUri && !rotationFramesUri.length && <TouchableOpacity accessibilityRole="button" style={styles.analyseBtn} onPress={() => restartGuidedCapture(true)}><Text style={styles.analyseBtnText}>Continue Guided Turn</Text></TouchableOpacity>}
        {frontUri && rotationFramesUri.length >= 8 && <TouchableOpacity accessibilityRole="button" style={styles.analyseBtn} onPress={() => setScreen('review')}><Text style={styles.analyseBtnText}>Review Captured Views</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => restartGuidedCapture()}><Text style={styles.secondaryActionText}>{frontUri ? 'Start a New 360 Scan' : 'Start AI Body Scan 360'}</Text></TouchableOpacity>
      </>}
    {previousResult && <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => Alert.alert('Last saved visual estimate', [
      `Model-estimated body fat ${previousResult.bodyFatLow}–${previousResult.bodyFatHigh}%`, previousResult.assessment,
      'Visual estimate for trend tracking, not a medical measurement.',
    ].join('\n\n'))}><Text style={styles.secondaryActionText}>View Last Saved Result</Text></TouchableOpacity>}
    <Text style={styles.privacyNote}>Photos stay private on this device until you choose Analyze. Only your front photo and selected still frames are sent; the video stays on the device. Results are visual estimates, not medical measurements or a 3D reconstruction.</Text>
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

  const renderCamera = () => <View style={styles.liveCamera} onLayout={event => setPreviewSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
    {cameraMounted && (hasNativePoseCamera && pose === 'front'
      ? <PoseCameraView
        key={`native-${cameraSession}`}
        ref={poseCameraRef}
        style={StyleSheet.absoluteFill}
        active={isFocused && appActive && cameraMounted}
        onCameraReady={() => { if (cameraSession === cameraSessionRef.current) { setCameraReady(true); setCameraStalled(false); } }}
        onPoseDetected={event => receivePose(event.nativeEvent, cameraSession)}
        onCameraError={event => {
          if (cameraSession !== cameraSessionRef.current) return;
          if (ENABLE_LEGACY_BODY_SCAN) { usePhotoFallback(); Alert.alert('Live scan unavailable', `${event.nativeEvent.message || 'Pose tracking could not start.'} You can continue with the two-photo scan.`); }
          else guidedCameraError(event.nativeEvent.message || 'The guided camera could not start. Restart the scan to try again.');
        }}
      />
      : ENABLE_LEGACY_BODY_SCAN ? <CameraView key={`${cameraSession}-${facing}-${pose}`} ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} mute
        onCameraReady={() => { if (cameraSession === cameraSessionRef.current) { setCameraReady(true); setCameraStalled(false); } }}
        onMountError={() => { if (cameraSession !== cameraSessionRef.current) return; stopCapture(); setScreen('start'); Alert.alert('Camera unavailable', 'Please try again or choose a photo.'); }} /> : null)}
    {hasNativePoseCamera && pose === 'front' && poseSnapshot && previewSize.width > 0 && <PoseSkeleton snapshot={poseSnapshot} width={previewSize.width} height={previewSize.height} mirrored />}
    <View style={[styles.liveOverlay, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.liveTopRow}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close camera" onPress={() => { stopCapture(); setScreen('start'); }} style={styles.liveIconButton}><Ionicons name="close" color="#FFFFFF" size={24} /></TouchableOpacity>
        <Text style={styles.liveTitle}>{!ENABLE_LEGACY_BODY_SCAN ? 'AI Body Scan 360 · Front' : hasNativePoseCamera ? 'Live pose check · Front view' : pose === 'front' ? '1 of 2 · Front view' : '2 of 2 · Side view'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={sound ? 'Mute spoken guidance' : 'Enable spoken guidance'} onPress={() => setSound(value => !value)} style={styles.liveIconButton}><Ionicons name={sound ? 'volume-high-outline' : 'volume-mute-outline'} color="#FFFFFF" size={22} /></TouchableOpacity>
      </View>
      <View style={[styles.liveFrame, { borderColor: guideColor }]} onLayout={event => setFrameHeight(event.nativeEvent.layout.height)}>
        {ENABLE_LEGACY_BODY_SCAN && !(hasNativePoseCamera && pose === 'front') && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <BodyOutline pose={pose} gender={profile?.gender ?? 'other'} color={guideColor} opacity={0.9} sideWidthScale={1.25} height={Math.max(160, (frameHeight || height - insets.top - insets.bottom - 100) - 24)} />
        </View>}
        {hasNativePoseCamera && pose === 'front' && <View pointerEvents="none" style={styles.poseStatusPill}><Text accessibilityLiveRegion="polite" style={styles.poseStatusText}>{!cameraReady ? 'Starting live pose tracking…' : guidePaused ? 'Automatic capture paused' : coachMessage}</Text></View>}
        {(counting || frontCountdown > 0) && <View style={styles.countdownBubble}><Text accessibilityLiveRegion="polite" style={styles.countdownNumber}>{frontCountdown || timer}</Text></View>}
        {capturing && <ActivityIndicator size="large" color="#FFFFFF" style={StyleSheet.absoluteFill} />}
      <View style={{ flex: 1 }} pointerEvents="none" />
      <View style={styles.liveInstructions}>
        <Text style={styles.liveInstructionText}>{hasNativePoseCamera && pose === 'front' ? 'Stand facing forward · Keep your whole body in frame' : pose === 'front' ? 'Face the camera · Head and feet inside the frame' : 'Turn 90° · Show your full side profile'}</Text>
        <Text style={styles.liveHint}>{hasNativePoseCamera && pose === 'front' ? guidanceUnsupported ? ENABLE_LEGACY_BODY_SCAN ? 'This installed build needs the updated live camera module. Use the two-photo option below.' : 'Install the latest compatible build to continue guided tracking.' : poseSnapshot?.motion?.available ? 'Phone tilt is checked live. Raise, then lower both hands when asked. Hold still for an automatic photo.' : 'Keep the phone upright on a stable support. Automatic phone-level sensing is unavailable on this device.' : counting ? 'Hold your pose. The photo will be taken automatically.' : 'Get comfortable first. The timer starts only when you tap.'}</Text>
      </View>
      {cameraStalled && <TouchableOpacity accessibilityRole="button" onPress={() => setCameraAttempt(value => value + 1)} style={[styles.liveSecondary, { flex: 0, marginBottom: 8 }]}>
        <Text style={styles.liveSecondaryText}>Camera not ready · Tap to restart</Text>
      </TouchableOpacity>}
      <TouchableOpacity accessibilityRole="button" disabled={!cameraReady || capturing || guidanceUnsupported} style={[styles.livePrimary, (!cameraReady || capturing || guidanceUnsupported) && { opacity: 0.55 }]}
        onPress={() => { if (hasNativePoseCamera && pose === 'front') { frontGuideRef.current = newFrontGuide(); setFrontCountdown(0); setGuidePaused(value => !value); Speech.stop(); } else if (counting) { setCounting(false); Speech.stop(); } else { setTimer(12); setCounting(true); } }}>
        <Text style={styles.livePrimaryText}>{capturing ? 'Taking photo…' : !cameraReady ? 'Starting camera…' : hasNativePoseCamera && pose === 'front' ? guidePaused ? 'Resume Guided Capture' : 'Pause Automatic Capture' : counting ? 'Cancel Timer' : 'Start 12-Second Timer'}</Text>
      </TouchableOpacity>
      {ENABLE_LEGACY_BODY_SCAN && <View style={styles.liveBottomRow}>
        <TouchableOpacity accessibilityRole="button" disabled={counting || capturing} onPress={() => setSamplesVisible(true)} style={styles.liveSecondary}><Text style={styles.liveSecondaryText}>Sample Pics</Text></TouchableOpacity>
        {hasNativePoseCamera && <TouchableOpacity accessibilityRole="button" disabled={capturing} onPress={usePhotoFallback} style={styles.liveSecondary}><Text style={styles.liveSecondaryText}>Use Two Photos</Text></TouchableOpacity>}
        {!(hasNativePoseCamera && pose === 'front') && <TouchableOpacity accessibilityRole="button" disabled={!cameraReady || counting || capturing} onPress={() => { void capturePhoto(); }} style={styles.liveSecondary}><Text style={styles.liveSecondaryText}>Take Photo Now</Text></TouchableOpacity>}
        {!(hasNativePoseCamera && pose === 'front') && <TouchableOpacity accessibilityRole="button" disabled={counting || capturing} onPress={() => { setCameraReady(false); setFacing(value => value === 'front' ? 'back' : 'front'); }} style={styles.liveSecondary}><Text style={styles.liveSecondaryText}>Flip Camera</Text></TouchableOpacity>}
      </View>}
      </View>
    </View>
  </View>;

  const renderRotation = () => <View style={styles.liveCamera} onLayout={event => setPreviewSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
    {cameraMounted && NativePoseCameraView && <PoseCameraView
      key={`rotation-${cameraSession}`}
      ref={poseCameraRef}
      style={StyleSheet.absoluteFill}
      active={isFocused && appActive && cameraMounted}
      onCameraReady={() => { if (cameraSession === cameraSessionRef.current) { setCameraReady(true); setCameraStalled(false); } }}
      onPoseDetected={event => receivePose(event.nativeEvent, cameraSession)}
      onCameraError={event => {
        if (cameraSession !== cameraSessionRef.current) return;
        if (ENABLE_LEGACY_BODY_SCAN) { usePhotoFallback(); Alert.alert('Live scan unavailable', `${event.nativeEvent.message || 'Pose tracking could not start.'} You can continue with the two-photo scan.`); }
        else guidedCameraError(event.nativeEvent.message || 'The guided camera could not start. Restart the scan to try again.');
      }}
    />}
    {poseSnapshot && previewSize.width > 0 && <PoseSkeleton snapshot={poseSnapshot} width={previewSize.width} height={previewSize.height} mirrored />}
    <View style={[styles.liveOverlay, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
      <View style={styles.liveTopRow}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel 360 degree turn" onPress={() => { void cancelRotationCapture(); }} style={styles.liveIconButton}><Ionicons name="close" color="#FFFFFF" size={24} /></TouchableOpacity>
        <Text style={styles.liveTitle}>{rotationProcessing ? 'Selecting clear views…' : !ENABLE_LEGACY_BODY_SCAN ? 'AI Body Scan 360 · Turn' : 'Guided full-body turn'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={sound ? 'Mute spoken guidance' : 'Enable spoken guidance'} onPress={() => setSound(value => !value)} style={styles.liveIconButton}><Ionicons name={sound ? 'volume-high-outline' : 'volume-mute-outline'} color="#FFFFFF" size={22} /></TouchableOpacity>
      </View>
      <View style={[styles.liveFrame, { borderColor: guideColor }]}>
        <View pointerEvents="none" style={styles.poseStatusPill}><Text accessibilityLiveRegion="polite" style={styles.poseStatusText}>{rotationProcessing ? 'Checking clear, time-distributed frames. Your front photo is safe.' : !cameraReady ? 'Starting camera…' : coachMessage}</Text></View>
        {rotationProcessing && <ActivityIndicator size="large" color="#FFFFFF" style={StyleSheet.absoluteFill} />}
        {rotationPrepSeconds > 0 && !rotationRecording && !rotationProcessing && <View style={styles.countdownBubble}><Text accessibilityLiveRegion="polite" style={styles.countdownNumber}>{rotationPrepSeconds}</Text></View>}
        <View style={{ flex: 1 }} pointerEvents="none" />
        <View style={styles.liveInstructions}>
          <Text style={styles.liveInstructionText}>{rotationRecording ? `${rotationStage + 1} of 4 · ${TURN_CUES[rotationStage].title}` : 'Turn slowly in one direction, then face front and hold still.'}</Text>
          <Text style={styles.liveHint}>{rotationRecording ? `${rotationSeconds}s · We check visible movement, not exact angles. Follow each cue without rushing.` : 'Angles are guidance only. A 2D camera cannot verify a complete 360° turn. You will review and confirm the views.'}</Text>
          <Text style={styles.liveHint}>The video stays on this device. Selected still frames are sent only after you tap Analyze.</Text>
        </View>
      </View>
      {cameraStalled && !rotationProcessing && <TouchableOpacity accessibilityRole="button" onPress={() => setCameraAttempt(value => value + 1)} style={[styles.liveSecondary, { flex: 0, marginVertical: 8 }]}><Text style={styles.liveSecondaryText}>Camera not ready · Restart</Text></TouchableOpacity>}
      <TouchableOpacity accessibilityRole="button" disabled={rotationRecording || rotationProcessing || !cameraReady || guidanceUnsupported} style={[styles.livePrimary, (rotationRecording || rotationProcessing || !cameraReady || guidanceUnsupported) && { opacity: 0.55 }]}
        onPress={() => { rotationReadySince.current = 0; rotationReadyAnchor.current = null; setRotationPrepSeconds(0); setRotationAutoPaused(value => !value); Speech.stop(); }}>
        <Text style={styles.livePrimaryText}>{rotationProcessing ? 'Preparing Review…' : rotationRecording ? 'Follow the Turn Cues…' : !cameraReady ? 'Starting camera…' : rotationAutoPaused ? 'Resume Automatic Turn' : 'Pause Automatic Turn'}</Text>
      </TouchableOpacity>
      {ENABLE_LEGACY_BODY_SCAN && !rotationRecording && !rotationProcessing && <TouchableOpacity accessibilityRole="button" style={[styles.liveSecondary, { flex: 0, marginTop: 8 }]} onPress={usePhotoFallback}><Text style={styles.liveSecondaryText}>Use Front + Side Photos Instead</Text></TouchableOpacity>}
    </View>
  </View>;

  const renderPhoto = () => <ScrollView contentContainerStyle={[styles.guideScroll, { paddingBottom: insets.bottom + 24 }]}>
    {progress()}
    <Text style={styles.reviewTitle}>Check your {pose} photo</Text>
    <Text style={styles.reviewSub}>Can you see your full body clearly, from head to feet?</Text>
    {pendingPhoto && <Image cachePolicy="none" source={{ uri: pendingPhoto.uri }} contentFit="contain" style={[styles.posePreview, { height: Math.min(400, height * 0.43) }]} />}
    <Text style={styles.guideLine}>{pose === 'front' ? 'Face forward with your body centered.' : 'Make sure your body is turned fully sideways.'} Check for blur and shadows.</Text>
    <TouchableOpacity accessibilityRole="button" style={styles.analyseBtn} onPress={usePhoto}><Text style={styles.analyseBtnText}>{pose === 'front' && hasNativePoseCamera ? 'Use Photo · Next: 360° Turn' : pose === 'front' && !sideUri ? 'Use Photo · Next: Side View' : 'Use This Photo'}</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" style={styles.secondaryAction} onPress={() => { setPendingPhoto(null); setScreen('start'); }}><Text style={styles.secondaryActionText}>Retake or Choose Another</Text></TouchableOpacity>
  </ScrollView>;

  // ── Run AI analysis ──
  const runAnalysis = async () => {
    if (!ENABLE_LEGACY_BODY_SCAN && (!hasNativePoseCamera || guidedCapability !== 'ready')) return;
    const analysisImages = hasNativePoseCamera ? [frontB64, ...rotationFramesB64] : [frontB64, sideB64];
    if (!owner || !photoConsent.current || !frontB64 || (hasNativePoseCamera ? rotationFramesB64.length < 8 || !rotationGuideComplete || !turnConfirmed : !sideB64) || busyRef.current) return;
    busyRef.current = true;
    const operation = ++operationRef.current;
    const current = () => mountedRef.current && operation === operationRef.current && photoConsent.current;
    const sameAccount = async () => current() && (await accountId()) === owner && current();
    setImageUnusable(false);
    setScanResult(null);
    setScanning(true);
    try {
      if (!await sameAccount()) return;
      const access = await checkLimit('body_scan');
      if (!await sameAccount()) return;
      if (!access.allowed) { setPaywallCheck(access); return; }
      const gender = profile?.gender ?? 'not provided';
      const age = profile?.age ?? 'not provided';
      const weightKg = profile?.weightKg ?? 'not provided';
      const heightCm = profile?.heightCm ?? 'not provided';

      const content: any[] = [
        ...analysisImages.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
        {
          type: 'text',
          text: `Estimate body composition for trend tracking only from these ${hasNativePoseCamera ? 'front photo followed by still frames sampled from a user-guided turn; exact angles and a complete 360-degree turn are not verified' : 'front and side photos'}. These are ordinary 2D images, not a validated 3D scan; do not claim clinical accuracy. Person: ${gender}, age ${age}, ${weightKg}kg, ${heightCm}cm.

First, are the photos usable? Not usable if: full body not visible, too dark/blurry, baggy clothing hiding body shape, or clearly not a body scan.
The percentage range is your uncertain visual estimate, not a calibrated confidence interval. Confidence is qualitative model confidence, not measured accuracy. Use whole percentages with 0 < bodyFatLow <= bodyFatPercent <= bodyFatHigh < 100 and bodyFatLow < bodyFatHigh. Do not invent missing bounds; return null for any estimate you cannot support.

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

      if (!await sameAccount()) return;
      const data = await invokeAnthropicMessages({ model: 'claude-sonnet-4-6', max_tokens: 320, messages: [{ role: 'user', content }] });
      if (!await sameAccount()) return;
      const responseText = data.content?.[0]?.text;
      const text = typeof responseText === 'string' ? responseText : '';
      const s = text.indexOf('{'); const e = text.lastIndexOf('}');
      if (s < 0 || e <= s) throw new Error('The analysis did not return a usable visual estimate. Please try again.');
      const parsed: unknown = JSON.parse(text.slice(s, e + 1));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The analysis returned an incomplete estimate. Please try again.');
      const response = parsed as Record<string, unknown>;

      if (response.imageUsable === false) {
        setImageUnusable(true);
        setUnusableReason(typeof response.unusableReason === 'string' ? response.unusableReason.slice(0, 500) : '');
        trackEvent('body_scan_image_unusable', { screen: 'BodyScanScreen' });
        return;
      }

      const result = validateBodyScanEstimate(parsed);
      if (!await sameAccount()) return;
      const latestProfile = await readRecord<FitnessProfile>(owner, 'profile', 'fitness');
      if (!await sameAccount()) return;
      await recordUsage('body_scan');
      if (!await sameAccount()) return;
      await saveRecords(owner, [{ kind: 'body_scan_result', id: String(Date.now()), value: result }]);
      if (!await sameAccount()) return;
      setPreviousResult(result);
      setScanResult(result);

      // Persist body fat into the fitness profile
      if (latestProfile) {
        const updated: FitnessProfile = { ...latestProfile, bodyFatPercent: result.bodyFat, updatedAt: Date.now() };
        await saveFitnessProfile(updated, owner);
      }
      if (!await sameAccount()) return;
      trackEvent('body_scan_completed', { screen: 'BodyScanScreen', metadata: { confidence: result.confidence, gender } });
    } catch (err: any) {
      if (current()) {
        if (!ENABLE_LEGACY_BODY_SCAN) { setGuidedNotice(err?.message || 'The visual estimate could not be prepared. Review your captured views or restart the guided scan.'); setScreen('start'); }
        Alert.alert('Analysis unavailable', err?.message || 'Could not analyze the photos. Please try again.');
      }
    } finally {
      if (current()) { busyRef.current = false; setScanning(false); }
    }
  };

  // ── Render: Review screen ──
  const renderReview = () => (
    <ScrollView
      contentContainerStyle={[styles.reviewScroll, { paddingBottom: insets.bottom + 24 }]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.reviewTitle}>Review Your Photos</Text>
      <Text style={styles.reviewSub}>{hasNativePoseCamera ? 'Review the front photo and sampled views from your guided turn.' : 'Make sure your full body is visible in both shots'}</Text>
      {ENABLE_LEGACY_BODY_SCAN && <TouchableOpacity accessibilityRole="button" disabled={scanning} style={[styles.secondaryAction, { marginBottom: 16 }]} onPress={() => setSamplesVisible(true)}><Text style={styles.secondaryActionText}>🖼️ Sample Pics</Text></TouchableOpacity>}

      {/* Captured photos stay visible for review; scan feedback takes focus during analysis. */}
      {!scanning && hasNativePoseCamera && <View style={styles.nativeReviewPhotos}>
        <View style={styles.nativeReviewCard}>
          <Text style={styles.photoLabel}>Front view</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => retake('front')} style={styles.retakeButton}><Text style={styles.retakeButtonText}>Retake front</Text></TouchableOpacity>
          {frontUri ? <Image cachePolicy="none" source={{ uri: frontUri }} style={styles.photo} contentFit="contain" /> : <View style={[styles.photo, styles.photoEmpty]} />}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rotationReviewRow}>
          {rotationFramesUri.map((uri, index) => <View style={styles.rotationFrameCard} key={`${uri}-${index}`}>
            <Text style={styles.photoLabel}>Turn {index + 1}</Text>
            <Image cachePolicy="none" source={{ uri }} style={styles.rotationFramePhoto} contentFit="contain" />
          </View>)}
        </ScrollView>
        <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: turnConfirmed }} style={styles.secondaryAction} onPress={() => setTurnConfirmed(value => !value)}>
          <Text style={styles.secondaryActionText}>{turnConfirmed ? '☑' : '☐'} I completed one slow turn in the same direction and can see clear front, side and back views.</Text>
        </TouchableOpacity>
        <Text style={styles.privacyNote}>The angle cues and movement checks cannot verify a complete 360° turn. Review the photos yourself before continuing.</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.retakeButton} onPress={() => {
          for (const uri of rotationFramesUri) { removeTemporaryPhoto(uri); scanFiles.current.delete(uri); }
          setRotationFramesUri([]); setRotationFramesB64([]); setTurnConfirmed(false); setRotationGuideComplete(false);
          setPose('front'); setScreen('rotation');
        }}><Text style={styles.retakeButtonText}>Retake turn · Keep front photo</Text></TouchableOpacity>
      </View>}
      {ENABLE_LEGACY_BODY_SCAN && !scanning && !hasNativePoseCamera && <View style={styles.photoRow}>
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
            {unusableReason || 'Your photos could not be used for a visual estimate.'}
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

      {!scanResult && <Text style={styles.privacyNote}>{hasNativePoseCamera ? 'When you tap Analyze, the front photo and sampled still frames are sent to our AI service. The rotation video stays on this device. This is not a medical measurement.' : 'When you tap Analyze, both photos are sent to our AI service to produce an estimate. This is not a medical measurement.'}</Text>}
      {/* Analyse button */}
      {!imageUnusable && !scanning && !scanResult && (
        <TouchableOpacity accessibilityRole="button" disabled={hasNativePoseCamera && !turnConfirmed} style={[styles.analyseBtn, hasNativePoseCamera && !turnConfirmed && { opacity: 0.5 }]} onPress={runAnalysis} activeOpacity={0.85}>
          <Text style={styles.analyseBtnText}>{hasNativePoseCamera ? 'Analyze Scan Views' : 'Analyze Both Photos'}</Text>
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
                <Text style={styles.resultLabel}>Model-estimated body fat</Text>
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
              <Text style={styles.insightConfidence}>Model-reported confidence: {scanResult.confidence}</Text>
              <Text style={styles.insightText}>{scanResult.assessment}</Text>
              <Text style={styles.insightText}>{scanResult.nutritionFocus}</Text>
            </View>
            <Text style={styles.disclaimer}>
              Visual estimate for trend tracking, not a medical measurement. The model-reported range and confidence are not validated accuracy or a statistical confidence interval.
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
          <Text style={styles.retakeLink}>{hasNativePoseCamera ? 'Start Over with New Views' : 'Start Over with Both Photos'}</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );


  const guidedCameraAvailable = hasNativePoseCamera && guidedCapability === 'ready';
  const liveStage = screen === 'camera' || screen === 'rotation';
  const showGuidedRecovery = !ENABLE_LEGACY_BODY_SCAN && (screen === 'start' || screen === 'photo' || ((liveStage || screen === 'review') && !guidedCameraAvailable));

  if (!hasPhotoConsent) return <BodyScanConsent flowName={BODY_SCAN_FLOW_NAME} onAccept={() => {
    if (!owner) { Alert.alert('Sign in required', 'Sign in before starting a private body scan.'); return; }
    photoConsent.current = true; setHasPhotoConsent(true);
    if (!ENABLE_LEGACY_BODY_SCAN) { guideCameraStarted.current = false; setGuideFinished(false); setScreen('clothingGuide'); }
  }} onDecline={() => { if (router.canGoBack()) router.back(); else router.replace('/screens/HomeHubScreen'); }} />;

  return <PremiumScreen>
    <PaywallModal visible={paywallCheck !== null} limitCheck={paywallCheck} onClose={() => setPaywallCheck(null)} onUpgrade={() => setPaywallCheck(null)} />
    {ENABLE_LEGACY_BODY_SCAN && <BodyScanSamplesModal visible={samplesVisible} initialPose={pose} onClose={() => setSamplesVisible(false)} />}
    {(!liveStage || showGuidedRecovery) && <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={() => {
        if (screen === 'photo') { stopCapture(); setPendingPhoto(null); setScreen('start'); }
        else if (screen === 'clothingGuide') { guideCameraStarted.current = true; stopCapture(); setScreen('start'); }
        else if (screen === 'rotation') { void cancelRotationCapture(); }
        else if (screen === 'review' && !scanning) { setPose('front'); setScreen('start'); }
        else { stopCapture(); router.back(); }
      }}><Text style={styles.back}>←</Text></TouchableOpacity>
      <Text style={styles.headerTitle}>{BODY_SCAN_FLOW_NAME}</Text><HomeButton />
    </View>}
    {ENABLE_LEGACY_BODY_SCAN && screen === 'start' && renderStart()}
    {showGuidedRecovery && renderGuidedRestart()}
    {screen === 'clothingGuide' && renderClothingGuide()}
    {screen === 'camera' && (ENABLE_LEGACY_BODY_SCAN || guidedCameraAvailable) && renderCamera()}
    {screen === 'rotation' && (ENABLE_LEGACY_BODY_SCAN || guidedCameraAvailable) && renderRotation()}
    {ENABLE_LEGACY_BODY_SCAN && screen === 'photo' && renderPhoto()}
    {screen === 'review' && (ENABLE_LEGACY_BODY_SCAN || guidedCameraAvailable) && renderReview()}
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
  poseStatusPill: { position: 'absolute', top: 14, left: 14, right: 14, alignItems: 'center', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: 'rgba(0,0,0,0.82)', borderWidth: 1, borderColor: 'rgba(114,231,255,0.8)', zIndex: 2 },
  poseStatusText: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, fontWeight: '700', textAlign: 'center', lineHeight: 18 },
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
  nativeReviewPhotos: { width: '100%', gap: 16, marginBottom: 20 },
  nativeReviewCard: { width: '100%', alignItems: 'center', gap: 8 },
  rotationReviewRow: { gap: 10, paddingRight: 4 },
  rotationFrameCard: { width: 96, alignItems: 'center', gap: 6 },
  rotationFramePhoto: { width: 96, height: 150, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)' },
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
