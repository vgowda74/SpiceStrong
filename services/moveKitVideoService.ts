import type { AVPlaybackSource } from 'expo-av';
import * as FileSystem from 'expo-file-system/legacy';
import { NativeModules, Platform } from 'react-native';
import { getMoveKitExercise, type MoveKitExercise } from '@/src/workouts/moveKitCatalog';
import { resolveMoveKitExercise } from '@/src/workouts/moveKitCompatibility';
import type { WorkoutExercise } from '@/src/workouts/types';
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';

const BUCKET = 'movekit-videos';
// Increment this when replacing vendor files. Existing complete clips are immutable.
const CACHE_REVISION = 'v1';
const CACHE_LIMIT = 150 * 1024 * 1024;
const MAX_CLIP_BYTES = 32 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 90_000;
const AUTH_TIMEOUT_MS = 10_000;
const SIGNING_TIMEOUT_MS = 15_000;
const PREPARATION_TIMEOUT_MS = 90_000;
const pins = new Map<string, number>();
const recentUse = new Map<string, number>();
const graceUntil = new Map<string, number>();
const activePartials = new Set<string>();
let downloads = 0;
let mutationQueue: Promise<unknown> = Promise.resolve();

export type MoveKitPreparationPhase = 'account' | 'connecting' | 'downloading' | 'checking';
export interface MoveKitDownloadProgress { slug: string; downloadedBytes: number; totalBytes: number | null; phase?: MoveKitPreparationPhase }
export interface MoveKitVideoOptions {
  signal?: AbortSignal;
  onProgress?: (progress: MoveKitDownloadProgress) => void;
  /** Retry a failed native decode without discarding another active player's clip. */
  forceRefresh?: boolean;
}
export interface MoveKitPreparationProgress {
  status: 'preparing' | 'ready' | 'error' | 'cancelled';
  total: number;
  completed: number;
  failed: number;
  unmatched: number;
  currentName?: string;
  downloadedBytes: number;
  totalBytes: number | null;
  error?: string;
  phase?: MoveKitPreparationPhase;
}
export interface MoveKitPreparationOptions {
  signal?: AbortSignal;
  onProgress?: (progress: MoveKitPreparationProgress) => void;
}

function cancelled(): Error { const error = new Error('Video preparation was cancelled.'); error.name = 'AbortError'; return error; }
function checkSignal(signal?: AbortSignal) { if (signal?.aborted) throw cancelled(); }
function timeoutError(message: string): Error { const error = new Error(message); error.name = 'TimeoutError'; return error; }
/** Bound read-only SDK/native waits too: aborting a controller alone cannot break an awaited SDK auth lock. */
function within<T>(promise: PromiseLike<T>, milliseconds: number, message: string, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: unknown, value?: T) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(value as T);
    };
    const abort = () => finish(cancelled());
    const timer = setTimeout(() => finish(timeoutError(message)), milliseconds);
    // Attach to the underlying operation even when already cancelled, consuming its eventual rejection.
    Promise.resolve(promise).then(value => finish(undefined, value), error => finish(error));
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}
function cacheRoot(): string {
  if (!FileSystem.cacheDirectory) throw new Error('Video storage is unavailable on this device.');
  return `${FileSystem.cacheDirectory}movekit-video-${CACHE_REVISION}/`;
}

/** Validated against Metro's installed /assets/<project-relative-path> handler.
 * This branch is never used by production, and does not bundle the raw videos.
 */
function developmentVideoUrl(record: MoveKitExercise): string | null {
  // Hosted media is the default in development too. Opt in only when testing
  // local licensed files without hosting: EXPO_PUBLIC_MOVEKIT_DEV_LOCAL_VIDEOS=true.
  // Never put a service-role key or signed URL in an EXPO_PUBLIC variable.
  if (!__DEV__ || process.env.EXPO_PUBLIC_MOVEKIT_DEV_LOCAL_VIDEOS !== 'true') return null;
  const sourceCode = NativeModules.SourceCode;
  const scriptURL = sourceCode?.getConstants?.()?.scriptURL ?? sourceCode?.scriptURL;
  if (typeof scriptURL !== 'string') return null;
  try {
    const bundle = new URL(scriptURL);
    if (!['http:', 'https:'].includes(bundle.protocol) || !bundle.hostname || bundle.username || bundle.password) return null;
    if (!/^[-a-z0-9]+\.mp4$/.test(record.videoFile) || record.videoFile !== `${record.slug}.mp4`) return null;
    const url = new URL(`/assets/assets/videos/${encodeURIComponent(record.videoFile)}`, bundle.origin);
    url.searchParams.set('platform', Platform.OS);
    return url.href;
  } catch { return null; }
}

async function scopeFor(development: boolean, signal?: AbortSignal): Promise<string> {
  checkSignal(signal);
  const { data, error } = await within(supabase.auth.getSession(), AUTH_TIMEOUT_MS,
    'Checking your account took too long. Retry video preparation when your connection is ready.', signal);
  if (error) throw new Error('Could not confirm your account. Reopen the workout and try again.');
  const owner = data.session?.user.id ?? (development ? 'development-guest' : null);
  if (!owner) throw new Error('Sign in to download workout videos. The exercise posters are still available.');
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(owner)) throw new Error('Could not prepare video storage for this account.');
  return owner;
}
async function assertScope(owner: string, development: boolean, signal?: AbortSignal) {
  checkSignal(signal);
  if (await scopeFor(development, signal) !== owner) throw cancelled();
  checkSignal(signal);
}

async function signedVideoUrl(record: MoveKitExercise, owner: string, signal: AbortSignal): Promise<string> {
  const { data, error } = await within(supabase.auth.getSession(), AUTH_TIMEOUT_MS,
    'Checking your account took too long. Please retry the video.', signal);
  if (error || !data.session || data.session.user.id !== owner) throw new Error('Please sign in again before downloading workout videos.');
  const accessToken = data.session.access_token;
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) request.abort();
  try {
    // The installed Storage SDK uses this endpoint, but does not expose a request
    // AbortSignal for createSignedUrl. This request can actually stop on timeout.
    const base = `${SUPABASE_URL.replace(/\/$/, '')}/storage/v1`;
    return await within((async () => {
      const response = await fetch(`${base}/object/sign/${BUCKET}/${encodeURIComponent(record.videoFile)}`, {
        method: 'POST', signal: request.signal,
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: 900 }),
      });
      if (!response.ok) throw new Error('Could not connect to the workout video library. Please retry when your connection is ready.');
      const payload = await response.json();
      if (typeof payload.signedURL !== 'string' || !payload.signedURL.startsWith(`/object/sign/${BUCKET}/`)) throw new Error('The workout video link was unavailable. Please retry.');
      const url = new URL(`${base}${payload.signedURL}`);
      if (url.origin !== new URL(SUPABASE_URL).origin || !url.searchParams.get('token')) throw new Error('The workout video link was unavailable. Please retry.');
      return url.href;
    })(), SIGNING_TIMEOUT_MS, 'Connecting to workout videos took too long. Check your connection and retry.', signal);
  } finally {
    request.abort(); signal.removeEventListener('abort', abort);
  }
}
function cachePath(owner: string, development: boolean, slug: string) {
  return `${cacheRoot()}${development ? 'dev' : 'production'}-${owner}/${slug}.mp4`;
}

/** Hold while a player uses its local source. Preparation also protects its batch. */
export function retainMoveKitVideoSource(uri: string): () => void {
  if (!uri.startsWith(cacheRoot()) || !uri.endsWith('.mp4')) return () => {};
  pins.set(uri, (pins.get(uri) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = (pins.get(uri) ?? 1) - 1;
    if (count > 0) pins.set(uri, count); else pins.delete(uri);
    recentUse.set(uri, Date.now());
  };
}

function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(operation, operation);
  mutationQueue = result.catch(() => {});
  return result;
}
async function makeRoom(incomingBytes: number, protectedUri: string) {
  const root = cacheRoot();
  const files: { uri: string; size: number; used: number }[] = [];
  const owners = await FileSystem.readDirectoryAsync(root);
  for (const owner of owners) {
    if (!/^(dev|production)-[a-zA-Z0-9_-]{1,128}$/.test(owner)) continue;
    const directory = `${root}${owner}/`;
    const names = await FileSystem.readDirectoryAsync(directory);
    for (const name of names) {
      if (/^[-a-z0-9]+\.mp4\.part-[0-9]+-[a-z0-9]+$/.test(name)) {
        const partialUri = `${directory}${name}`;
        if (!activePartials.has(partialUri)) {
          const partial = await FileSystem.getInfoAsync(partialUri);
          if (partial.exists && !partial.isDirectory && partial.modificationTime * 1000 < Date.now() - DOWNLOAD_TIMEOUT_MS * 2) {
            await FileSystem.deleteAsync(partialUri, { idempotent: true });
          }
        }
        continue;
      }
      if (!/^[-a-z0-9]+\.mp4$/.test(name)) continue;
      const uri = `${directory}${name}`;
      const info = await FileSystem.getInfoAsync(uri);
      if (info.exists && !info.isDirectory) files.push({ uri, size: info.size, used: recentUse.get(uri) ?? info.modificationTime * 1000 });
    }
  }
  let bytes = files.reduce((sum, file) => sum + file.size, 0);
  const now = Date.now();
  for (const file of files.sort((left, right) => left.used - right.used)) {
    if (bytes + incomingBytes <= CACHE_LIMIT) break;
    if (file.uri === protectedUri || pins.has(file.uri) || (graceUntil.get(file.uri) ?? 0) > now) continue;
    await FileSystem.deleteAsync(file.uri, { idempotent: true });
    bytes -= file.size; recentUse.delete(file.uri); graceUntil.delete(file.uri);
  }
  if (bytes + incomingBytes > CACHE_LIMIT) throw new Error('The video cache is full of clips currently in use. Prepare a smaller workout or try again after closing other previews.');
}

type WaitingSlot = { begin: () => void; abort: () => void };
const waiting: WaitingSlot[] = [];
function acquireSlot(signal: AbortSignal): Promise<() => void> {
  return new Promise((resolve, reject) => {
    const slot: WaitingSlot = {
      begin: () => {
        signal.removeEventListener('abort', slot.abort);
        if (signal.aborted) { reject(cancelled()); return; }
        downloads += 1;
        let released = false;
        resolve(() => {
          if (released) return;
          released = true; downloads -= 1;
          while (downloads < 2 && waiting.length) waiting.shift()!.begin();
        });
      },
      abort: () => {
        const index = waiting.indexOf(slot); if (index >= 0) waiting.splice(index, 1);
        signal.removeEventListener('abort', slot.abort); reject(cancelled());
      },
    };
    if (signal.aborted) { reject(cancelled()); return; }
    if (downloads < 2) slot.begin();
    else { waiting.push(slot); signal.addEventListener('abort', slot.abort, { once: true }); }
  });
}

interface SharedDownload {
  owner: string;
  development: boolean;
  controller: AbortController;
  consumers: Set<symbol>;
  listeners: Map<symbol, MoveKitVideoOptions['onProgress']>;
  promise: Promise<{ uri: string }>;
  timeoutFailure?: Error;
}
const inFlight = new Map<string, SharedDownload>();
// Never call another Supabase API from inside its auth callback.
supabase.auth.onAuthStateChange((_event, session) => {
  for (const task of inFlight.values()) {
    const nextOwner = session?.user.id ?? (task.development ? 'development-guest' : null);
    if (nextOwner !== task.owner) task.controller.abort();
  }
});

async function runDownload(record: MoveKitExercise, owner: string, developmentUrl: string | null,
  task: SharedDownload): Promise<{ uri: string }> {
  const development = developmentUrl !== null;
  const signal = task.controller.signal;
  const destination = cachePath(owner, development, record.slug);
  const releasePin = retainMoveKitVideoSource(destination);
  let releaseSlot: (() => void) | undefined;
  let temporary: string | undefined;
  let transfer: FileSystem.DownloadResumable | undefined;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    task.timeoutFailure = timeoutError('Preparing this exercise video took too long. Your workout and posters are still available; retry the video when your connection is ready.');
    task.controller.abort();
  }, DOWNLOAD_TIMEOUT_MS);
  const stopTransfer = () => { void transfer?.cancelAsync().catch(() => {}); };
  const phase = (value: MoveKitPreparationPhase) => {
    for (const listener of task.listeners.values()) listener?.({ slug: record.slug, downloadedBytes: 0, totalBytes: null, phase: value });
  };
  try {
    await assertScope(owner, development, signal);
    phase('checking');
    const cacheHit = await exclusive(async () => {
      await assertScope(owner, development, signal);
      const cached = await FileSystem.getInfoAsync(destination);
      if (cached.exists && !cached.isDirectory && cached.size >= 512 && cached.size <= MAX_CLIP_BYTES) {
        await assertScope(owner, development, signal);
        recentUse.set(destination, Date.now()); graceUntil.set(destination, Date.now() + 10_000);
        return true;
      }
      if (cached.exists) {
        if ((pins.get(destination) ?? 0) > 1) throw new Error('Close the other preview before downloading this video again.');
        await FileSystem.deleteAsync(destination, { idempotent: true });
      }
      return false;
    });
    if (cacheHit) return { uri: destination };
    releaseSlot = await acquireSlot(signal);
    await FileSystem.makeDirectoryAsync(destination.slice(0, destination.lastIndexOf('/') + 1), { intermediates: true });
    let remote = developmentUrl;
    if (!remote) {
      phase('connecting');
      await assertScope(owner, false, signal);
      remote = await signedVideoUrl(record, owner, signal);
    }
    await assertScope(owner, development, signal);
    temporary = `${destination}.part-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    activePartials.add(temporary);
    phase('downloading');
    transfer = FileSystem.createDownloadResumable(remote, temporary, {
      sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
    }, event => {
      if (event.totalBytesWritten > MAX_CLIP_BYTES || event.totalBytesExpectedToWrite > MAX_CLIP_BYTES) {
        task.controller.abort(); return;
      }
      for (const listener of task.listeners.values()) listener?.({ slug: record.slug,
        downloadedBytes: event.totalBytesWritten, totalBytes: event.totalBytesExpectedToWrite > 0 ? event.totalBytesExpectedToWrite : null, phase: 'downloading' });
    });
    signal.addEventListener('abort', stopTransfer, { once: true });
    const result = await within(transfer.downloadAsync(), DOWNLOAD_TIMEOUT_MS,
      'The video download took too long. Please retry when your connection is ready.', signal);
    await assertScope(owner, development, signal);
    if (!result || result.status !== 200) throw new Error('The video download did not finish. Check your connection and try again.');
    phase('checking');
    const info = await FileSystem.getInfoAsync(temporary);
    const contentLengthHeader = Object.entries(result.headers ?? {}).find(([key]) => key.toLowerCase() === 'content-length')?.[1];
    const expectedBytes = contentLengthHeader ? Number(contentLengthHeader) : null;
    if (!info.exists || info.isDirectory || info.size < 512 || info.size > MAX_CLIP_BYTES
      || (expectedBytes !== null && Number.isFinite(expectedBytes) && expectedBytes > 0 && info.size !== expectedBytes)) {
      throw new Error('The downloaded video was incomplete. Please try again.');
    }
    // Purchased MP4s start with an ftyp atom. Reject HTML/error responses before Ready.
    const signature = await FileSystem.readAsStringAsync(temporary, { encoding: FileSystem.EncodingType.Base64, position: 4, length: 4 });
    if (signature !== 'ZnR5cA==') throw new Error('The server did not return a valid exercise video. Please try again later.');
    await exclusive(async () => {
      await assertScope(owner, development, signal);
      await makeRoom(info.size, destination);
      await assertScope(owner, development, signal);
      await FileSystem.moveAsync({ from: temporary!, to: destination });
      // A cancelled/account-changed transfer is never advertised as a ready source.
      try { await assertScope(owner, development, signal); }
      catch (error) { await FileSystem.deleteAsync(destination, { idempotent: true }).catch(() => {}); throw error; }
      recentUse.set(destination, Date.now()); graceUntil.set(destination, Date.now() + 10_000);
    });
    return { uri: destination };
  } catch (error) {
    if (timedOut) throw task.timeoutFailure!;
    if (signal.aborted) throw cancelled();
    throw error instanceof Error ? error : new Error('Could not download the exercise video. Please try again.');
  } finally {
    if (timer) clearTimeout(timer);
    signal.removeEventListener('abort', stopTransfer);
    if (temporary) {
      await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
      activePartials.delete(temporary);
    }
    releasePin(); releaseSlot?.();
  }
}

/** One complete, account-scoped cached file; no signed token is written to disk. */
export async function getMoveKitVideoSource(slug: string, options: MoveKitVideoOptions = {}): Promise<AVPlaybackSource> {
  checkSignal(options.signal);
  const record = getMoveKitExercise(slug);
  if (!record || !/^[-a-z0-9]+$/.test(record.slug) || record.videoFile !== `${record.slug}.mp4`) throw new Error('This exercise has no matching MoveKit video.');
  const developmentUrl = developmentVideoUrl(record);
  options.onProgress?.({ slug: record.slug, downloadedBytes: 0, totalBytes: null, phase: 'account' });
  const owner = await scopeFor(developmentUrl !== null, options.signal);
  checkSignal(options.signal);
  const key = `${developmentUrl ? 'dev' : 'production'}:${owner}:${record.slug}`;
  let task = inFlight.get(key);
  // Let a cancelled writer settle before another request can reuse its filename.
  if (task?.controller.signal.aborted) {
    await within(task.promise.catch(() => {}), AUTH_TIMEOUT_MS,
      'The previous video request is still closing. Please retry in a moment.', options.signal);
    checkSignal(options.signal);
    task = inFlight.get(key);
  }
  if (options.forceRefresh && !task) {
    const uri = cachePath(owner, developmentUrl !== null, record.slug);
    await exclusive(async () => {
      await assertScope(owner, developmentUrl !== null, options.signal);
      if (pins.has(uri)) throw new Error('Close the other preview of this exercise before retrying its download.');
      await FileSystem.deleteAsync(uri, { idempotent: true });
      recentUse.delete(uri); graceUntil.delete(uri);
    });
    checkSignal(options.signal);
    task = inFlight.get(key);
  }
  checkSignal(options.signal);
  if (!task || task.controller.signal.aborted) {
    task = { owner, development: developmentUrl !== null, controller: new AbortController(), consumers: new Set(), listeners: new Map(), promise: undefined as unknown as Promise<{ uri: string }> };
    const currentTask = task;
    task.promise = runDownload(record, owner, developmentUrl, task).finally(() => { if (inFlight.get(key) === currentTask) inFlight.delete(key); });
    inFlight.set(key, task);
  }
  const currentTask = task;
  const consumer = Symbol(record.slug);
  currentTask.consumers.add(consumer); currentTask.listeners.set(consumer, options.onProgress);
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (error?: unknown, source?: { uri: string }) => {
      if (finished) return;
      finished = true; options.signal?.removeEventListener('abort', abort);
      currentTask.controller.signal.removeEventListener('abort', taskAbort);
      currentTask.consumers.delete(consumer); currentTask.listeners.delete(consumer);
      if (!currentTask.consumers.size) currentTask.controller.abort();
      if (error) reject(error); else resolve(source!);
    };
    const abort = () => finish(cancelled());
    const taskAbort = () => finish(currentTask.timeoutFailure ?? cancelled());
    // Attach handlers even if this caller was cancelled while entering the shared
    // request. Its underlying writer can still reject while cancellation settles.
    currentTask.promise.then(async source => {
      try {
        await assertScope(owner, developmentUrl !== null, options.signal);
        checkSignal(currentTask.controller.signal);
        finish(undefined, source);
      } catch (error) { finish(error); }
    }, error => finish(error));
    options.signal?.addEventListener('abort', abort, { once: true });
    currentTask.controller.signal.addEventListener('abort', taskAbort, { once: true });
    if (options.signal?.aborted) abort();
    else if (currentTask.controller.signal.aborted) taskAbort();
  });
}

/** Prepare only matching, distinct selected exercises. No percentage is simulated. */
export async function prepareMoveKitWorkoutVideos(exercises: readonly WorkoutExercise[], options: MoveKitPreparationOptions = {}): Promise<MoveKitPreparationProgress> {
  const batch = new AbortController();
  let batchTimedOut = false;
  const batchTimer = setTimeout(() => { batchTimedOut = true; batch.abort(); }, PREPARATION_TIMEOUT_MS);
  const stopBatch = () => batch.abort();
  options.signal?.addEventListener('abort', stopBatch, { once: true });
  if (options.signal?.aborted) batch.abort();
  const signal = batch.signal;
  const records = new Map<string, MoveKitExercise>();
  let unmatched = 0;
  for (const exercise of exercises) {
    const record = resolveMoveKitExercise(exercise);
    if (record) records.set(record.slug, record);
    else if (!exercise.video) unmatched += 1;
  }
  const progress: MoveKitPreparationProgress = { status: 'preparing', total: records.size, completed: 0, failed: 0,
    unmatched, downloadedBytes: 0, totalBytes: null, phase: 'account' };
  let lastReportedAt = 0;
  let settled = false;
  const report = (force = true) => {
    if (settled) return;
    const now = Date.now();
    if (!force && now - lastReportedAt < 250) return;
    lastReportedAt = now;
    options.onProgress?.({ ...progress });
  };
  const releases: (() => void)[] = [];
  const seenBytes = new Map<string, number>();
  let batchOwner: string | undefined;
  let batchDevelopment = false;
  let firstFailure: Error | undefined;
  report();
  try {
    checkSignal(signal);
    const sample = records.values().next().value as MoveKitExercise | undefined;
    if (sample) {
      batchDevelopment = developmentVideoUrl(sample) !== null;
      batchOwner = await scopeFor(batchDevelopment, signal);
      for (const record of records.values()) releases.push(retainMoveKitVideoSource(cachePath(batchOwner, batchDevelopment, record.slug)));
    }
    const queue = [...records.values()];
    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length) {
        checkSignal(signal);
        if (batchOwner) await assertScope(batchOwner, batchDevelopment, signal);
        const record = queue[cursor++];
        progress.currentName = record.name; report();
        try {
          await getMoveKitVideoSource(record.slug, { signal, onProgress: part => {
            progress.phase = part.phase ?? 'downloading';
            progress.currentName = record.name;
            if (!part.phase || part.phase === 'downloading') seenBytes.set(record.slug, Math.max(seenBytes.get(record.slug) ?? 0, part.downloadedBytes));
            progress.downloadedBytes = [...seenBytes.values()].reduce((sum, bytes) => sum + bytes, 0);
            // Native transfer callbacks can be much more frequent than UI frames
            // need. Keep all byte counts, but publish at most four times/second.
            report(part.phase !== undefined && part.phase !== 'downloading');
          } });
          if (batchOwner) await assertScope(batchOwner, batchDevelopment, signal);
          progress.completed += 1;
        } catch (error) {
          if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) { batch.abort(); throw cancelled(); }
          progress.failed += 1;
          firstFailure = error instanceof Error ? error : new Error('Some videos could not be downloaded.');
          progress.error = firstFailure.message;
          // A failed connection/signing/cache request should not trigger another
          // long attempt for every remaining clip. Retry reuses completed files.
          batch.abort();
          throw firstFailure;
        }
        report();
      }
    };
    await Promise.all([worker(), worker()]);
    checkSignal(signal);
    if (batchOwner) await assertScope(batchOwner, batchDevelopment, signal);
    progress.status = progress.failed || unmatched ? 'error' : 'ready';
    if (unmatched && !progress.error) progress.error = `${unmatched} ${unmatched === 1 ? 'exercise has' : 'exercises have'} no verified MoveKit demonstration. Your saved workout is still available.`;
  } catch (error) {
    const userCancelled = options.signal?.aborted || (error instanceof Error && error.name === 'AbortError');
    progress.status = batchTimedOut || firstFailure ? 'error' : userCancelled ? 'cancelled' : 'error';
    progress.error = batchTimedOut ? 'Video preparation took too long. Your workout and posters are still available. Retry to continue the remaining downloads.'
      : progress.status === 'cancelled' ? undefined : firstFailure?.message ?? (error instanceof Error ? error.message : 'Could not prepare workout videos.');
    batch.abort();
  } finally {
    clearTimeout(batchTimer);
    releases.forEach(release => release());
    options.signal?.removeEventListener('abort', stopBatch);
    progress.currentName = undefined; progress.phase = undefined; report();
    settled = true;
  }
  return { ...progress };
}
