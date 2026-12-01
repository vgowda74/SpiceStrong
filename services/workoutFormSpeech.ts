import * as Speech from 'expo-speech';
import { Audio, InterruptionModeIOS, InterruptionModeAndroid, type AVPlaybackSource, type AVPlaybackStatus } from 'expo-av';
import { getWorkoutCoachingAudio } from '@/src/workouts/workoutCoachingAudio';
import { isWorkoutCoachingAudioSourceCurrent, retainWorkoutCoachingAudioSource } from './workoutCoachingAudioCache';
import { supabase } from './supabase';

type SpeechRequest = {
  owner: symbol;
  token: number;
  controller: AbortController;
  pendingSourceRelease?: () => void;
  isCurrent: () => boolean;
  onStart?: () => void;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: () => void;
  onceKey?: string;
  onlyIfIdle?: boolean;
  /** Short timer cues must not wait for a recording download. */
  deviceOnly?: boolean;
};

let revision = 0;
let request: SpeechRequest | null = null;
let nativeOwner: symbol | null = null;
let nativeDuckingToken: number | null = null;
type RecordedPlayback = {
  owner: symbol;
  token: number;
  sound: Audio.Sound;
  loaded: boolean;
  cancelled: boolean;
  ducking: boolean;
  loadTask: Promise<AVPlaybackStatus> | null;
  disposeTask?: Promise<void>;
  releaseSource: () => void;
};
let recordedPlayback: RecordedPlayback | null = null;
let pendingStop: Promise<void> = Promise.resolve();
let audioModeTask: Promise<void> = Promise.resolve();
function setGuidanceDucking(enabled: boolean): Promise<void> {
  const update = audioModeTask.catch(() => {}).then(() => Audio.setAudioModeAsync({
    playsInSilentModeIOS: true,
    allowsRecordingIOS: false,
    staysActiveInBackground: false,
    interruptionModeIOS: enabled ? InterruptionModeIOS.DuckOthers : InterruptionModeIOS.MixWithOthers,
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  }));
  audioModeTask = update;
  return update;
}
function releaseNativeDucking(token: number) {
  if (nativeDuckingToken !== token) return;
  nativeDuckingToken = null;
  pendingStop = pendingStop.then(() => setGuidanceDucking(false)).catch(() => {});
}
const narrated = new Set<string>();
const MAX_NARRATED_KEYS = 256;
let preferredVoice: Promise<string | undefined> | undefined;
let observedAccount: string | null | undefined;
let accountEpoch = 0;

// A timeout must not turn an account change into spoken device-voice fallback.
// This callback only observes local auth events; it never requests auth data.
supabase.auth.onAuthStateChange((_event, session) => {
  const next = session?.user.id ?? null;
  if (observedAccount !== undefined && observedAccount !== next) accountEpoch += 1;
  observedAccount = next;
});

export function isWorkoutFormSpeechBusy(): boolean { return request !== null; }

/** Prefer an enhanced English voice already available on the device. */
function availableVoice(): Promise<string | undefined> {
  preferredVoice ??= Speech.getAvailableVoicesAsync().then(voices =>
    voices.find(voice => voice.language.toLowerCase() === 'en-us' && voice.quality === Speech.VoiceQuality.Enhanced)?.identifier,
  ).catch(() => undefined);
  return preferredVoice;
}

function remember(key?: string) {
  if (!key) return;
  narrated.add(key);
  while (narrated.size > MAX_NARRATED_KEYS) narrated.delete(narrated.values().next().value!);
}

function releaseRecorded(playback: RecordedPlayback): Promise<void> {
  playback.cancelled = true;
  playback.sound.setOnPlaybackStatusUpdate(null);
  if (!playback.disposeTask) {
    playback.disposeTask = (playback.loadTask ?? Promise.resolve()).catch(() => {}).then(async () => {
      try {
        if (playback.loaded) await playback.sound.stopAsync().catch(() => {});
        await playback.sound.unloadAsync().catch(() => {});
      } finally {
        playback.releaseSource();
        // Restore mixing after this cue stops, including cancellation or failure.
        if (playback.ducking) await setGuidanceDucking(false).catch(() => {});
      }
    });
  }
  return playback.disposeTask;
}

function stopRecorded(playback: RecordedPlayback) {
  if (recordedPlayback === playback) recordedPlayback = null;
  const wasLoaded = playback.loaded;
  const disposal = releaseRecorded(playback);
  // Pending loads cannot play (shouldPlay:false). Do not block the next guide on
  // an old asset download; that old Sound unloads as soon as its load settles.
  if (wasLoaded) pendingStop = pendingStop.then(() => disposal).catch(() => {});
  else void disposal;
}

/** Stop only this feature's owned utterance; old cleanup cannot stop a newer guide. */
export function stopWorkoutFormSpeech(owner: symbol): Promise<void> {
  if (request?.owner === owner) {
    const previous = request; request = null; revision += 1;
    previous.controller.abort();
    previous.pendingSourceRelease?.(); previous.pendingSourceRelease = undefined;
    previous.onStopped?.();
  }
  if (nativeOwner === owner) {
    nativeOwner = null;
    // A later request awaits this stop before it can send a new utterance.
    pendingStop = pendingStop.then(() => Speech.stop()).catch(() => {});
    if (nativeDuckingToken !== null) releaseNativeDucking(nativeDuckingToken);
  }
  if (recordedPlayback?.owner === owner) stopRecorded(recordedPlayback);
  return pendingStop;
}

/** Cached balanced coaching with a device-voice fallback for unavailable recordings. */
export async function speakWorkoutFormSpeech(owner: symbol, text: string,
  options: Omit<SpeechRequest, 'owner' | 'token' | 'controller' | 'pendingSourceRelease'>): Promise<void> {
  if (!text.trim() || (options.onceKey && narrated.has(options.onceKey))) return;
  if (options.onlyIfIdle && request) { options.onStopped?.(); return; }
  if (request) void stopWorkoutFormSpeech(request.owner);
  const token = ++revision;
  const current: SpeechRequest = { owner, token, ...options, controller: new AbortController() };
  request = current;
  const requestAccountEpoch = accountEpoch;
  let resolvedSource: AVPlaybackSource | undefined;
  const owned = () => request === current && revision === token;
  const valid = () => owned() && !current.controller.signal.aborted && requestAccountEpoch === accountEpoch && current.isCurrent()
    && (resolvedSource === undefined || isWorkoutCoachingAudioSourceCurrent(resolvedSource));
  const finish = (kind: 'done' | 'stopped' | 'error') => {
    if (!owned()) return;
    request = null;
    current.controller.abort();
    current.pendingSourceRelease?.(); current.pendingSourceRelease = undefined;
    if (nativeOwner === owner) nativeOwner = null;
    releaseNativeDucking(token);
    if (recordedPlayback?.owner === owner && recordedPlayback.token === token) stopRecorded(recordedPlayback);
    if (kind === 'done') { remember(current.onceKey); current.onDone?.(); }
    else if (kind === 'stopped') current.onStopped?.();
    else current.onError?.();
  };
  const speakUsingDevice = async () => {
    await pendingStop;
    if (!valid()) { finish('stopped'); return; }
    const voice = await availableVoice();
    if (!valid()) { finish('stopped'); return; }
    // Other screens may use expo-speech too. Never cancel their spoken content.
    const speakingElsewhere = await Speech.isSpeakingAsync();
    if (!valid()) { finish('stopped'); return; }
    if (speakingElsewhere) { finish('error'); return; }
    nativeOwner = owner;
    nativeDuckingToken = token;
    await setGuidanceDucking(true);
    if (!valid()) { finish('stopped'); return; }
    Speech.speak(text.trim(), {
      language: 'en-US', voice, rate: 0.94, pitch: 1, useApplicationAudioSession: false,
      onStart: () => { if (valid()) { remember(current.onceKey); current.onStart?.(); } },
      onDone: () => finish('done'), onStopped: () => finish('stopped'), onError: () => finish('error'),
    });
  };
  try {
    await pendingStop;
    if (!valid()) { finish('stopped'); return; }
    if (current.deviceOnly) { await speakUsingDevice(); return; }
    let source: AVPlaybackSource | undefined;
    const resolution = new AbortController();
    let resolutionTimedOut = false;
    const stopResolution = () => resolution.abort();
    current.controller.signal.addEventListener('abort', stopResolution, { once: true });
    if (current.controller.signal.aborted) resolution.abort();
    // Short movements cannot wait for a slow sign/download request. Abort just
    // this consumer; a shared prefetch may continue preparing the cached clip.
    const resolutionTimer = setTimeout(() => { resolutionTimedOut = true; resolution.abort(); }, 4000);
    try { source = await getWorkoutCoachingAudio(text.trim(), resolution.signal); }
    catch (error) {
      if (!valid() || current.controller.signal.aborted
        || !resolutionTimedOut && error instanceof Error && error.name === 'AbortError') { finish('stopped'); return; }
      // Keep the device voice available for an unavailable hosted recording.
    } finally {
      clearTimeout(resolutionTimer);
      current.controller.signal.removeEventListener('abort', stopResolution);
      resolution.abort();
    }
    resolvedSource = source;
    if (!valid()) { finish('stopped'); return; }
    if (source !== undefined) {
      current.pendingSourceRelease = retainWorkoutCoachingAudioSource(source);
      const speakingElsewhere = await Speech.isSpeakingAsync();
      if (!valid()) { finish('stopped'); return; }
      if (speakingElsewhere) { finish('error'); return; }
      const playback: RecordedPlayback = { owner, token, sound: new Audio.Sound(),
        loaded: false, cancelled: false, ducking: false, loadTask: null, releaseSource: current.pendingSourceRelease ?? (() => {}) };
      current.pendingSourceRelease = undefined;
      recordedPlayback = playback;
      let started = false;
      let fallingBack = false;
      const fallback = () => {
        if (fallingBack || playback.cancelled) return;
        fallingBack = true;
        stopRecorded(playback);
        if (valid()) void speakUsingDevice().catch(() => finish('error'));
      };
      playback.sound.setOnPlaybackStatusUpdate(status => {
        if (!valid() || playback.cancelled) { stopRecorded(playback); finish('stopped'); return; }
        if (!status.isLoaded) { if (status.error) fallback(); return; }
        if (status.isPlaying && !started) {
          started = true; remember(current.onceKey); current.onStart?.();
        }
        if (status.didJustFinish) finish('done');
      });
      try {
        playback.loadTask = playback.sound.loadAsync(source, { shouldPlay: false, isLooping: false, volume: 1 });
        const status = await playback.loadTask;
        playback.loaded = status.isLoaded;
        if (!valid() || playback.cancelled) { stopRecorded(playback); if (!fallingBack) finish('stopped'); return; }
        if (!status.isLoaded) { fallback(); return; }
        playback.ducking = true;
        await setGuidanceDucking(true);
        if (!valid() || playback.cancelled) { stopRecorded(playback); if (!fallingBack) finish('stopped'); return; }
        const playing = await playback.sound.playAsync();
        if (!valid() || playback.cancelled) { stopRecorded(playback); if (!fallingBack) finish('stopped'); return; }
        if (!playing.isLoaded) { fallback(); return; }
        if (playing.isPlaying && !started) {
          started = true; remember(current.onceKey); current.onStart?.();
        }
      } catch { fallback(); }
      return;
    }
    await speakUsingDevice();
  } catch { finish('error'); }
}
