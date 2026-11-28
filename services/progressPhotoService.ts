import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { accountId, assertAccount } from './accountData';
import { clearBodyPhotos, keepBodyPhoto, removeTemporaryPhoto } from './bodyPhotoFiles';

// Keep the existing index so photos already on this device remain available.
// AuthProvider clears this index and the private files when signing out.
const PROGRESS_PHOTOS_KEY = 'spicestrong_progress_photos';
let captureInProgress = false;
let indexTail: Promise<void> = Promise.resolve();
class ProgressPhotoError extends Error {}

export type ProgressPhoto = { uri: string; date: string; label: string; ownerId?: string };
export type ProgressPhotoSource = 'camera' | 'library';
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function withPhotoIndex<T>(action: () => Promise<T>): Promise<T> {
  const operation = indexTail.then(action, action);
  indexTail = operation.then(() => {}, () => {});
  return operation;
}

/** Auth transitions wait for pending photo writes before removing local files. */
export function clearProgressPhotos(): Promise<void> {
  return withPhotoIndex(clearBodyPhotos);
}

async function readPhotoIndex(owner: string): Promise<ProgressPhoto[]> {
  await assertAccount(owner);
  const raw = await AsyncStorage.getItem(PROGRESS_PHOTOS_KEY);
  let saved: unknown;
  try { saved = raw ? JSON.parse(raw) : []; }
  catch { throw new ProgressPhotoError('Could not read your progress photos. Please try again.'); }
  if (!Array.isArray(saved)) throw new ProgressPhotoError('Could not read your progress photos. Please try again.');
  await assertAccount(owner);
  const valid: ProgressPhoto[] = saved.flatMap(photo => {
    if (!photo || typeof photo.uri !== 'string' || !photo.uri || typeof photo.date !== 'string') return [];
    if (photo.ownerId !== undefined && typeof photo.ownerId !== 'string') return [];
    return [{ uri: photo.uri, date: photo.date,
      label: typeof photo.label === 'string' ? photo.label : `Progress photo ${photo.date}`,
      ...(typeof photo.ownerId === 'string' ? { ownerId: photo.ownerId } : {}) }];
  });
  // Claim compatible legacy rows on the first verified read, not only after a
  // capture. Serialized index access keeps a second account from reading an
  // unstamped snapshot while this migration/write is still pending.
  if (valid.some(photo => photo.ownerId === undefined)) {
    const claimed = valid.map(photo => ({ ...photo, ownerId: photo.ownerId ?? owner }));
    await assertAccount(owner);
    await AsyncStorage.setItem(PROGRESS_PHOTOS_KEY, JSON.stringify(claimed));
    await assertAccount(owner);
    return claimed.filter(photo => photo.ownerId === owner);
  }
  return valid.filter(photo => photo.ownerId === owner);
}

export async function readProgressPhotos(suppliedOwner?: string): Promise<ProgressPhoto[]> {
  try {
    const owner = suppliedOwner ?? await accountId();
    return await withPhotoIndex(() => readPhotoIndex(owner));
  } catch (error) {
    if (error instanceof ProgressPhotoError) throw error;
    throw new ProgressPhotoError('Could not open your progress photos. Check your signed-in account and try again.');
  }
}

export function getProgressPhotoThisWeek(photos: readonly ProgressPhoto[], now = new Date()): ProgressPhoto | undefined {
  const first = new Date(now);
  first.setDate(first.getDate() - first.getDay());
  const start = dateKey(first), end = dateKey(now);
  return photos.find(photo => photo.date >= start && photo.date <= end);
}

/** Only an explicit camera/library action calls this function. Photos stay local. */
export async function captureProgressPhoto(
  owner: string,
  source: ProgressPhotoSource,
  isCurrent: () => boolean = () => true,
  { allowAdditionalThisWeek = false }: { allowAdditionalThisWeek?: boolean } = {},
): Promise<ProgressPhoto[] | null> {
  if (!isCurrent()) return null;
  if (captureInProgress) throw new ProgressPhotoError('A photo is already open. Finish or cancel it before adding another.');
  captureInProgress = true;
  let temporaryUri: string | undefined;
  let unsavedUri: string | undefined;
  let failureMessage = 'Please sign in again to add a progress photo.';
  try {
    await assertAccount(owner);
    if (!isCurrent()) return null;
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      await assertAccount(owner);
      if (!isCurrent()) return null;
      if (!permission.granted) throw new ProgressPhotoError('Allow camera access in Settings to take a progress photo. You can also choose a photo from your library.');
    }
    failureMessage = source === 'camera' ? 'Could not open the camera. Try again or choose a photo from your library.' : 'Could not open your photo library. Please try again.';
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 0.5 };
    const picked = source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || !picked.assets?.[0]?.uri) return null;
    temporaryUri = picked.assets[0].uri;
    await assertAccount(owner);
    if (!isCurrent()) return null;
    failureMessage = 'Could not save the photo on this device. Check your available storage and try again.';
    return await withPhotoIndex(async () => {
      const existing = await readPhotoIndex(owner);
      if (!isCurrent()) return null;
      const now = new Date();
      const earlierThisWeek = getProgressPhotoThisWeek(existing, now);
      if (!allowAdditionalThisWeek && earlierThisWeek) {
        throw new ProgressPhotoError(`You already added a progress photo this week (${earlierThisWeek.date}).`);
      }
      const today = dateKey(now);
      await assertAccount(owner);
      if (!isCurrent()) return null;
      unsavedUri = keepBodyPhoto(temporaryUri!);
      temporaryUri = undefined;
      const sixMonthsAgo = new Date(now);
      sixMonthsAgo.setMonth(now.getMonth() - 6);
      const firstDay = dateKey(sixMonthsAgo);
      const updated: ProgressPhoto[] = [
        ...existing.filter(photo => photo.date >= firstDay).map(photo => ({ ...photo, ownerId: owner })),
        { uri: unsavedUri, date: today, label: `Progress photo ${today}`, ownerId: owner },
      ];
      await assertAccount(owner);
      if (!isCurrent()) return null;
      await AsyncStorage.setItem(PROGRESS_PHOTOS_KEY, JSON.stringify(updated));
      await assertAccount(owner);
      // Successful persistence owns this private copy even after a late blur.
      // Auth transitions use the same queue to clear both the index and files.
      unsavedUri = undefined;
      return isCurrent() ? updated : null;
    });
  } catch (error) {
    if (!isCurrent()) return null;
    if (error instanceof ProgressPhotoError) throw error;
    throw new ProgressPhotoError(failureMessage);
  } finally {
    try {
      if (temporaryUri) removeTemporaryPhoto(temporaryUri);
      if (unsavedUri) removeTemporaryPhoto(unsavedUri);
    } finally { captureInProgress = false; }
  }
}
