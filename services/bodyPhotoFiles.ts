import { Directory, File, Paths } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';

const directory = () => new Directory(Paths.cache, 'private-body-photos');
const progressKey = 'spicestrong_progress_photos';

// Picker and camera create temporary app-owned files. Library originals are outside this directory.
export function removeTemporaryPhoto(uri: string) {
  if (!uri.startsWith(Paths.cache.uri.replace(/\/$/, '') + '/')) return;
  const file = new File(uri);
  if (file.exists) file.delete();
}

export function keepBodyPhoto(uri: string) {
  const dir = directory();
  dir.create({ idempotent: true, intermediates: true });
  const source = new File(uri);
  const file = new File(dir, Date.now() + '-' + Math.random().toString(36).slice(2) + (source.extension || '.jpg'));
  source.copy(file);
  removeTemporaryPhoto(uri);
  return file.uri;
}

export async function clearBodyPhotos() {
  const raw = await AsyncStorage.getItem(progressKey);
  let previous: { uri?: string }[] = [];
  try { previous = raw ? JSON.parse(raw) : []; } catch { /* Legacy index may be incomplete. */ }
  if (Array.isArray(previous)) for (const photo of previous) {
    if (typeof photo?.uri === 'string') removeTemporaryPhoto(photo.uri);
  }
  const dir = directory();
  if (dir.exists) dir.delete();
  await AsyncStorage.removeItem(progressKey);
}
