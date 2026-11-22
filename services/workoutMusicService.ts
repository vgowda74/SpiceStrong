import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Linking } from 'react-native';
import { assertAccount } from './accountData';

type WorkoutMusicApp = 'appleMusic' | 'spotify' | 'none';
type MusicOptions = { chooseAgain?: boolean; beforeOpen?: () => boolean | void };
const preferenceKey = (owner: string) => `spicestrong:workout-music:${owner}`;

function isMusicApp(value: string | null): value is WorkoutMusicApp {
  return value === 'appleMusic' || value === 'spotify' || value === 'none';
}

function requestMusicApp(): Promise<WorkoutMusicApp | null> {
  return new Promise(resolve => {
    Alert.alert('Workout music', 'Choose an app, play your music, then return to SpiceStrong.', [
      { text: 'Apple Music', onPress: () => resolve('appleMusic') },
      { text: 'Spotify', onPress: () => resolve('spotify') },
      { text: 'No music', style: 'cancel', onPress: () => resolve('none') },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
}

async function openMusicApp(choice: Exclude<WorkoutMusicApp, 'none'>): Promise<void> {
  const name = choice === 'spotify' ? 'Spotify' : 'Apple Music';
  const links = choice === 'spotify'
    ? ['spotify:', 'https://open.spotify.com/']
    : ['https://music.apple.com/'];
  // Launch directly: iOS can reject canOpenURL in an older development build
  // whose query-scheme list predates Spotify, even when Spotify is installed.
  // A public music link also gives the OS its normal app/web fallback.
  for (const link of links) {
    try {
      await Linking.openURL(link);
      return;
    } catch { /* Try the public link if the direct app launch is unavailable. */ }
  }
  Alert.alert(`Could not open ${name}`, `Open ${name} manually, then return to SpiceStrong. You can use the Music button to choose another app. Your workout is ready.`);
}

/** Remember an account's app choice; launching music never starts playback. */
export async function chooseWorkoutMusic(owner: string, options: MusicOptions = {}): Promise<void> {
  await assertAccount(owner);
  const stored = await AsyncStorage.getItem(preferenceKey(owner)).catch(() => null);
  const remembered = isMusicApp(stored) ? stored : null;
  const choice = !options.chooseAgain && remembered !== null ? remembered : await requestMusicApp();
  // A sign-out while the system chooser is visible must not affect another account.
  await assertAccount(owner);
  if (choice !== null && choice !== remembered) {
    // A local preference failure should not prevent the person from exercising.
    await AsyncStorage.setItem(preferenceKey(owner), choice).catch(() => {});
  }
  if (options.beforeOpen?.() === false) return;
  if (choice && choice !== 'none') await openMusicApp(choice);
}
