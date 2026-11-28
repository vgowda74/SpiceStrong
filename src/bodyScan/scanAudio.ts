import { Audio } from 'expo-av';
import { recordedScanCues } from './recordedCues';

let generation = 0;
let current: Audio.Sound | null = null;
let active = false;
export const scanAudioPlaying = () => active;

export function stopScanAudio() {
  generation += 1;
  active = false;
  const sound = current;
  current = null;
  if (sound) void sound.unloadAsync().catch(() => {});
}

/** Only prerecorded coaching is played; never fall back to the device voice. */
export async function playScanAudio(text: string) {
  stopScanAudio();
  const source = recordedScanCues[text];
  if (!source) return;
  const token = generation;
  active = true;
  const sound = new Audio.Sound();
  current = sound;
  try {
    await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, allowsRecordingIOS: false, staysActiveInBackground: false });
    if (token !== generation) return;
    await sound.loadAsync(source);
    if (token !== generation) return;
    sound.setOnPlaybackStatusUpdate(status => {
      if (token === generation && (!status.isLoaded || status.didJustFinish)) stopScanAudio();
    });
    await sound.playAsync();
  } catch {
    if (token === generation) stopScanAudio();
  } finally {
    if (token !== generation) void sound.unloadAsync().catch(() => {});
  }
}
