type SpeechModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

export type VoicePhase = 'starting' | 'listening' | 'finishing';

export function takeMealNote(
  initialText: string,
  signal: AbortSignal,
  stopSignal: AbortSignal,
  onPhase: (phase: VoicePhase) => void,
  onTranscript: (text: string) => void,
  context: 'meal' | 'workout' = 'meal',
): Promise<string> {
  return new Promise((resolve, reject) => {
    let speech: SpeechModule;
    try {
      speech = require('expo-speech-recognition').ExpoSpeechRecognitionModule;
      if (!speech.isRecognitionAvailable()) throw new Error();
    } catch {
      reject(new Error(context === 'meal' ? 'Dictation is unavailable on this device. You can type your meal below.' : 'Dictation is unavailable on this device. You can type your workout note below.'));
      return;
    }

    const subscriptions: { remove(): void }[] = [];
    let confirmed = initialText.trim();
    let partial = '';
    let running = false;
    let heardSpeech = false;
    let captureTimer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    let timer: ReturnType<typeof setTimeout>;
    const transcript = () => [confirmed, partial].filter(Boolean).join(' ');

    function finish(error?: string) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(captureTimer);
      signal.removeEventListener('abort', cancel);
      stopSignal.removeEventListener('abort', stop);
      subscriptions.forEach(subscription => subscription.remove());
      try {
        if (running) speech.abort();
      } catch {
        error ??= 'Dictation was interrupted. You can review your words below.';
      }
      if (error) reject(new Error(error));
      else resolve(transcript());
    }

    function cancel() {
      finish('Dictation cancelled.');
    }

    function stop() {
      if (!running) { finish(); return; }
      clearTimeout(timer);
      clearTimeout(captureTimer);
      onPhase('finishing');
      // Give the recognizer time to deliver the last words, even after a quick tap.
      // If the OS never sends its end event, release the mic and keep the latest text.
      timer = setTimeout(() => finish(), 2000);
      try { speech.stop(); } catch { finish(); }
    }

    function startRecognition() {
      if (done) return;
      try {
        running = true;
        speech.start({
          lang: 'en-US', continuous: true, interimResults: true, addsPunctuation: true,
          ...(context === 'workout' ? { iosCategory: { category: 'record' as const, mode: 'measurement' as const, categoryOptions: [] } } : {}),
          iosTaskHint: 'dictation', recordingOptions: { persist: false },
        });
      } catch {
        finish(context === 'meal' ? 'Could not start dictation. You can type your meal or try again.' : 'Could not start dictation. You can type your workout note or try again.');
      }
    }

    async function start() {
      const permission = await speech.requestPermissionsAsync();
      if (done) return;
      if (!permission.granted) {
        finish(context === 'meal' ? 'Allow microphone and speech recognition access in Settings to dictate your meal.' : 'Allow microphone and speech recognition access in Settings to dictate your workout note.');
        return;
      }
      if (context === 'workout') {
        captureTimer = setTimeout(() => {
          if (!heardSpeech) finish('No speech was captured. Check microphone access and make sure another call or recording is not using the microphone, then try again. You can also type your note.');
        }, 15000);
      }
      subscriptions.push(
        speech.addListener('start', () => {
          if (done) return;
          if (stopSignal.aborted) {
            try { speech.stop(); } catch { finish(); }
          } else onPhase('listening');
        }),
        speech.addListener('result', event => {
          if (done) return;
          const words = event.results[0]?.transcript.trim();
          if (!words) return;
          heardSpeech = true;
          clearTimeout(captureTimer);
          partial = words;
          const text = transcript();
          if (event.isFinal) { confirmed = text; partial = ''; }
          onTranscript(text);
        }),
        speech.addListener('end', () => {
          if (done || !running) return;
          running = false;
          if (stopSignal.aborted) { finish(); return; }
          // Some recognizers close an utterance after silence even in continuous mode.
          confirmed = transcript();
          partial = '';
          timer = setTimeout(startRecognition, 100);
        }),
        speech.addListener('error', event => {
          if (done) return;
          if (event.error === 'no-speech' || event.error === 'speech-timeout') {
            if (context === 'meal') return;
            if (heardSpeech) finish();
            else finish('No speech was detected. Check microphone access, stop any other call or recording, and try again. You can also type your note.');
            return;
          }
          if (stopSignal.aborted) { finish(); return; }
          finish('Dictation was interrupted. You can edit your words or tap the microphone to continue.');
        }),
      );
      startRecognition();
    }

    signal.addEventListener('abort', cancel, { once: true });
    stopSignal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) cancel();
    else if (stopSignal.aborted) stop();
    else void start().catch(() => finish('Dictation could not start. Check your microphone and speech permissions.'));
  });
}
