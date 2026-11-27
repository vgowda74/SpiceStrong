import * as Speech from 'expo-speech';

type SpeechRequest = {
  owner: symbol;
  token: number;
  isCurrent: () => boolean;
  onStart?: () => void;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: () => void;
  onceKey?: string;
};

let revision = 0;
let request: SpeechRequest | null = null;
let nativeOwner: symbol | null = null;
let pendingStop: Promise<void> = Promise.resolve();
const narrated = new Set<string>();
const MAX_NARRATED_KEYS = 256;
let preferredVoice: Promise<string | undefined> | undefined;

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

/** Stop only this feature's owned utterance; old cleanup cannot stop a newer guide. */
export function stopWorkoutFormSpeech(owner: symbol): Promise<void> {
  if (request?.owner === owner) {
    const previous = request; request = null; revision += 1;
    previous.onStopped?.();
  }
  if (nativeOwner === owner) {
    nativeOwner = null;
    // A later request awaits this stop before it can send a new utterance.
    pendingStop = pendingStop.then(() => Speech.stop()).catch(() => {});
  }
  return pendingStop;
}

/** Local short coaching shared by the slideshow and its optional form popup. */
export async function speakWorkoutFormSpeech(owner: symbol, text: string,
  options: Omit<SpeechRequest, 'owner' | 'token'>): Promise<void> {
  if (!text.trim() || (options.onceKey && narrated.has(options.onceKey))) return;
  if (request) void stopWorkoutFormSpeech(request.owner);
  const token = ++revision;
  const current: SpeechRequest = { owner, token, ...options };
  request = current;
  const owned = () => request === current && revision === token;
  const valid = () => owned() && current.isCurrent();
  const finish = (kind: 'done' | 'stopped' | 'error') => {
    if (!owned()) return;
    request = null;
    if (nativeOwner === owner) nativeOwner = null;
    if (kind === 'done') { remember(current.onceKey); current.onDone?.(); }
    else if (kind === 'stopped') current.onStopped?.();
    else current.onError?.();
  };
  try {
    await pendingStop;
    if (!valid()) { finish('stopped'); return; }
    const voice = await availableVoice();
    if (!valid()) { finish('stopped'); return; }
    // Other screens may use expo-speech too. Never cancel their spoken content.
    const speakingElsewhere = await Speech.isSpeakingAsync();
    if (!valid()) { finish('stopped'); return; }
    if (speakingElsewhere) { finish('error'); return; }
    nativeOwner = owner;
    Speech.speak(text.trim(), {
      language: 'en-US', voice, rate: 0.94, pitch: 1, useApplicationAudioSession: false,
      onStart: () => { if (valid()) { remember(current.onceKey); current.onStart?.(); } },
      onDone: () => finish('done'), onStopped: () => finish('stopped'), onError: () => finish('error'),
    });
  } catch { finish('error'); }
}
