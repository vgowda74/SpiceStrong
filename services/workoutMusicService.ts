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
  try {
    if (choice === 'spotify') {
      // Spotify documents this URI scheme and its Info.plist query declaration:
      // https://developer.spotify.com/documentation/ios/tutorials/content-linking
      if (!await Linking.canOpenURL('spotify:')) {
        Alert.alert('Spotify unavailable', 'Open Spotify after installing it, or choose another music app. Your workout is ready in SpiceStrong.');
        return;
      }
      await Linking.openURL('spotify:');
    } else {
      // Use Apple's public music link so the OS can route to Music, with a web
      // fallback if the app or its universal-link association is unavailable.
      await Linking.openURL('https://music.apple.com/');
    }
  } catch {
    Alert.alert('Could not open music', 'Open your music app manually, then return to SpiceStrong. Your workout is ready.');
  }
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
