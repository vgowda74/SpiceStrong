import { Directory, File, Paths } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';

const directory = () => new Directory(Paths.cache, 'private-body-photos');
const progressKey = 'spicestrong_progress_photos';
const nativeScanPhoto = /^body-scan-(?:front|frame)-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$/i;
const nativeScanVideo = /^body-scan-rotation-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.mov$/i;

// Picker and camera create temporary app-owned files. Library originals are outside this directory.
export function removeTemporaryPhoto(uri: string) {
  try {
    if (!uri.startsWith(Paths.cache.uri.replace(/\/$/, '') + '/')) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // A retired camera/picker or another cleanup may already own this file.
    // Cleanup must never interrupt cancellation or removal of the other files.
  }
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
  // Clean only the native camera's known direct-cache outputs. A crash may
  // leave these outside the private photo folder before JS receives their URIs.
  // Do this synchronously before the first await so a later sign-in cannot add
  // a new account's camera outputs while this old sign-out sweep is waiting.
  try {
    const cache = new Directory(Paths.cache);
    if (cache.exists) for (const entry of cache.list()) {
      try {
        if (!(entry instanceof File) || (!nativeScanPhoto.test(entry.name) && !nativeScanVideo.test(entry.name))) continue;
        if (entry.parentDirectory.uri.replace(/\/$/, '') !== cache.uri.replace(/\/$/, '')) continue;
        removeTemporaryPhoto(entry.uri);
      } catch { /* One inaccessible file must not stop the remaining cleanup. */ }
    }
  } catch { /* A missing/inaccessible cache must not stop indexed-photo cleanup. */ }
  try {
    const dir = directory();
    if (dir.exists) dir.delete();
  } catch { /* Continue removing the legacy index if its directory is unavailable. */ }
  const raw = await AsyncStorage.getItem(progressKey).catch(() => null);
  let previous: { uri?: string }[] = [];
  try { previous = raw ? JSON.parse(raw) : []; } catch { /* Legacy index may be incomplete. */ }
  if (Array.isArray(previous)) for (const photo of previous) {
    if (typeof photo?.uri === 'string') removeTemporaryPhoto(photo.uri);
  }
  await AsyncStorage.removeItem(progressKey).catch(() => {});
}
