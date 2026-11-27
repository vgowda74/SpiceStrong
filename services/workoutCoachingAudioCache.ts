import type { AVPlaybackSource } from 'expo-av';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';

export interface WorkoutCoachingAudioEntry {
  id: string;
  text: string;
  file: string;
  bytes: number;
  sha256: string;
}

const BUCKET = 'workout-coaching';
const CACHE_BYTES = 64 * 1024 * 1024;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const AUTH_TIMEOUT = 10_000;
const SIGN_TIMEOUT = 10_000;
const DOWNLOAD_TIMEOUT = 30_000;
const OWNER = /^[a-zA-Z0-9_-]{1,128}$/;
const REVISION = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID = /^[a-f0-9]{32}$/;
let observedOwner: string | null | undefined;
let authEpoch = 0;
let activeDownloads = 0;
let mutationQueue: Promise<unknown> = Promise.resolve();
const pins = new Map<string, number>();
const recentUse = new Map<string, number>();
const graceUntil = new Map<string, number>();
const activePartials = new Set<string>();
const reservations = new Map<string, number>();
const verified = new Map<string, { size: number; modified: number; digest: string }>();
const issuedSources = new WeakMap<object, { owner: string; epoch: number; uri: string }>();

interface DownloadJob {
  owner: string;
  epoch: number;
  controller: AbortController;
  consumers: Set<symbol>;
  promise: Promise<string>;
}
const jobs = new Map<string, DownloadJob>();

function aborted(): Error { const error = new Error('Coaching audio was cancelled.'); error.name = 'AbortError'; return error; }
function checkSignal(signal?: AbortSignal) { if (signal?.aborted) throw aborted(); }
function within<T>(promise: PromiseLike<T>, timeout: number, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: unknown, value?: T) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(value as T);
    };
    const abort = () => finish(aborted());
    const timer = setTimeout(() => finish(new Error('Coaching audio took too long.')), timeout);
    Promise.resolve(promise).then(value => finish(undefined, value), error => finish(error));
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}

function cacheRoot(): string {
  if (!FileSystem.documentDirectory) throw new Error('Coaching audio storage is unavailable.');
  return `${FileSystem.documentDirectory}workout-coaching-v1/`;
}
function validEntry(entry: WorkoutCoachingAudioEntry, revision: string): boolean {
  return REVISION.test(revision) && revision.length <= 64 && ID.test(entry.id)
    && entry.file === `${revision}/${entry.id}.mp3`
    && Number.isInteger(entry.bytes) && entry.bytes >= 1024 && entry.bytes <= MAX_AUDIO_BYTES
    && /^[a-f0-9]{64}$/.test(entry.sha256);
}
function assertScope(owner: string, epoch: number, signal?: AbortSignal) {
  checkSignal(signal);
  if (observedOwner !== owner || authEpoch !== epoch) throw aborted();
}

// The callback updates only local state. Calling auth APIs here can deadlock
// Supabase's auth lock; signed requests happen outside this callback instead.
supabase.auth.onAuthStateChange((_event, session) => {
  const nextOwner = session?.user.id ?? null;
  if (observedOwner !== nextOwner) {
    authEpoch += 1;
    observedOwner = nextOwner;
    for (const job of jobs.values()) job.controller.abort();
  }
});

async function scopeFor(signal?: AbortSignal): Promise<{ owner: string; epoch: number } | undefined> {
  checkSignal(signal);
  if (observedOwner === undefined) {
    const { data, error } = await within(supabase.auth.getSession(), AUTH_TIMEOUT, signal);
    if (error) return undefined;
    if (observedOwner === undefined) { observedOwner = data.session?.user.id ?? null; authEpoch += 1; }
  }
  checkSignal(signal);
  // Guests never infer an account from an existing cache directory.
  return observedOwner && OWNER.test(observedOwner) ? { owner: observedOwner, epoch: authEpoch } : undefined;
}

function headerIsMp3(header: string): boolean {
  if (header.startsWith('SUQz')) return true; // ID3
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const a = alphabet.indexOf(header[0] ?? '');
  const b = alphabet.indexOf(header[1] ?? '');
  const c = alphabet.indexOf(header[2] ?? '');
  return a >= 0 && b >= 0 && c >= 0 && ((a << 2) | (b >> 4)) === 0xff
    && ((((b & 15) << 4) | (c >> 2)) & 0xe0) === 0xe0;
}

async function verifiedAudio(uri: string, entry: WorkoutCoachingAudioEntry, signal?: AbortSignal): Promise<boolean> {
  checkSignal(signal);
  const info = await FileSystem.getInfoAsync(uri);
  checkSignal(signal);
  if (!info.exists || info.isDirectory || info.size !== entry.bytes) { verified.delete(uri); return false; }
  const known = verified.get(uri);
  if (known?.size === info.size && known.modified === info.modificationTime && known.digest === entry.sha256) return true;
  const header = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64, position: 0, length: 3 });
  checkSignal(signal);
  if (!headerIsMp3(header)) { verified.delete(uri); return false; }
  verified.set(uri, { size: info.size, modified: info.modificationTime, digest: entry.sha256 });
  return true;
}

function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(operation, operation);
  mutationQueue = result.catch(() => {});
  return result;
}

/** All callers reserve capacity before a transfer; playback leases are never evicted. */
async function makeRoom(incoming: number, destination: string) {
  const root = cacheRoot();
  await FileSystem.makeDirectoryAsync(root, { intermediates: true });
  const files: { uri: string; size: number; used: number }[] = [];
  for (const owner of await FileSystem.readDirectoryAsync(root)) {
    if (!OWNER.test(owner)) continue;
    const ownerRoot = `${root}${owner}/`;
    const ownerInfo = await FileSystem.getInfoAsync(ownerRoot);
    if (!ownerInfo.exists || !ownerInfo.isDirectory) continue;
    for (const revision of await FileSystem.readDirectoryAsync(ownerRoot)) {
      if (!REVISION.test(revision) || revision.length > 64) continue;
      const folder = `${ownerRoot}${revision}/`;
      const folderInfo = await FileSystem.getInfoAsync(folder);
      if (!folderInfo.exists || !folderInfo.isDirectory) continue;
      for (const name of await FileSystem.readDirectoryAsync(folder)) {
        const uri = `${folder}${name}`;
        if (/^[a-f0-9]{32}\.mp3\.part-[0-9]+-[a-z0-9]+$/.test(name)) {
          if (!activePartials.has(uri)) await FileSystem.deleteAsync(uri, { idempotent: true });
          continue;
        }
        if (!/^[a-f0-9]{32}\.mp3$/.test(name)) continue;
        const info = await FileSystem.getInfoAsync(uri);
        if (info.exists && !info.isDirectory) files.push({ uri, size: info.size, used: recentUse.get(uri) ?? info.modificationTime * 1000 });
      }
    }
  }
  const reserved = [...reservations.entries()].reduce((sum, [uri, bytes]) => sum + (uri === destination ? 0 : bytes), 0);
  let bytes = files.reduce((sum, file) => sum + file.size, 0);
  const now = Date.now();
  for (const file of files.sort((a, b) => a.used - b.used)) {
    if (bytes + reserved + incoming <= CACHE_BYTES) break;
    if (file.uri === destination || pins.has(file.uri) || (graceUntil.get(file.uri) ?? 0) > now) continue;
    await FileSystem.deleteAsync(file.uri, { idempotent: true });
    bytes -= file.size; verified.delete(file.uri); recentUse.delete(file.uri); graceUntil.delete(file.uri);
  }
  if (bytes + reserved + incoming > CACHE_BYTES) throw new Error('Coaching audio cache is busy.');
  reservations.set(destination, incoming);
}

type WaitingSlot = { begin: () => void; abort: () => void };
const waiting: WaitingSlot[] = [];
function acquireSlot(signal: AbortSignal): Promise<() => void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slot: WaitingSlot = {
      begin: () => {
        if (timer) clearTimeout(timer);
        signal.removeEventListener('abort', slot.abort);
        if (signal.aborted) { reject(aborted()); return; }
        activeDownloads += 1;
        let released = false;
        resolve(() => {
          if (released) return;
          released = true; activeDownloads -= 1;
          while (activeDownloads < 2 && waiting.length) waiting.shift()!.begin();
        });
      },
      abort: () => {
        if (timer) clearTimeout(timer);
        const index = waiting.indexOf(slot); if (index >= 0) waiting.splice(index, 1);
        signal.removeEventListener('abort', slot.abort); reject(aborted());
      },
    };
    if (signal.aborted) { reject(aborted()); return; }
    if (activeDownloads < 2) slot.begin();
    else {
      waiting.push(slot); signal.addEventListener('abort', slot.abort, { once: true });
      timer = setTimeout(slot.abort, AUTH_TIMEOUT);
    }
  });
}

async function signedUrl(entry: WorkoutCoachingAudioEntry, job: DownloadJob): Promise<string> {
  const signal = job.controller.signal;
  const { data, error } = await within(supabase.auth.getSession(), AUTH_TIMEOUT, signal);
  assertScope(job.owner, job.epoch, signal);
  if (error || !data.session || data.session.user.id !== job.owner) throw new Error('Coaching audio requires sign-in.');
  const project = new URL(SUPABASE_URL);
  if (project.protocol !== 'https:' || project.username || project.password || !/^[a-z0-9]+\.supabase\.co$/.test(project.hostname)) throw new Error('Unexpected audio host.');
  const base = `${project.origin}/storage/v1`;
  const path = entry.file.split('/').map(encodeURIComponent).join('/');
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) request.abort();
  try {
    return await within((async () => {
      const response = await fetch(`${base}/object/sign/${BUCKET}/${path}`, {
        method: 'POST', signal: request.signal,
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${data.session!.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: 300 }),
      });
      if (!response.ok) throw new Error('Could not sign coaching audio.');
      const payload = await response.json();
      if (typeof payload.signedURL !== 'string') throw new Error('Missing coaching audio link.');
      const url = new URL(`${base}${payload.signedURL}`);
      const expectedPath = `/storage/v1/object/sign/${BUCKET}/${entry.file}`;
      if (url.origin !== project.origin || decodeURIComponent(url.pathname) !== expectedPath || !url.searchParams.get('token')) throw new Error('Unexpected coaching audio link.');
      assertScope(job.owner, job.epoch, signal);
      return url.href;
    })(), SIGN_TIMEOUT, signal);
  } finally { request.abort(); signal.removeEventListener('abort', abort); }
}

async function download(entry: WorkoutCoachingAudioEntry, destination: string, job: DownloadJob): Promise<string> {
  const signal = job.controller.signal;
  let releaseSlot: (() => void) | undefined;
  let partial: string | undefined;
  let transfer: FileSystem.DownloadResumable | undefined;
  let transferTask: Promise<FileSystem.FileSystemDownloadResult | undefined> | undefined;
  let transferSettled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancelTransfer = () => { void transfer?.cancelAsync().catch(() => {}); };
  try {
    assertScope(job.owner, job.epoch, signal);
    const cached = await exclusive(async () => {
      assertScope(job.owner, job.epoch, signal);
      if (!await verifiedAudio(destination, entry, signal)) return false;
      recentUse.set(destination, Date.now()); graceUntil.set(destination, Date.now() + 10_000);
      return true;
    });
    if (cached) return destination;
    releaseSlot = await acquireSlot(signal);
    assertScope(job.owner, job.epoch, signal);
    await FileSystem.makeDirectoryAsync(destination.slice(0, destination.lastIndexOf('/') + 1), { intermediates: true });
    await exclusive(async () => {
      assertScope(job.owner, job.epoch, signal);
      const invalid = await FileSystem.getInfoAsync(destination);
      if (invalid.exists) {
        if (pins.has(destination)) throw new Error('Coaching audio is still playing.');
        await FileSystem.deleteAsync(destination, { idempotent: true }); verified.delete(destination);
      }
      await makeRoom(entry.bytes, destination);
    });
    const url = await signedUrl(entry, job);
    assertScope(job.owner, job.epoch, signal);
    partial = `${destination}.part-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    activePartials.add(partial);
    transfer = FileSystem.createDownloadResumable(url, partial, { sessionType: FileSystem.FileSystemSessionType.FOREGROUND }, progress => {
      if (progress.totalBytesWritten > entry.bytes) job.controller.abort();
    });
    signal.addEventListener('abort', cancelTransfer, { once: true });
    checkSignal(signal);
    timer = setTimeout(() => job.controller.abort(), DOWNLOAD_TIMEOUT);
    transferTask = transfer.downloadAsync();
    void transferTask.then(() => { transferSettled = true; }, () => { transferSettled = true; });
    const result = await within(transferTask, DOWNLOAD_TIMEOUT, signal);
    assertScope(job.owner, job.epoch, signal);
    if (!result || result.status !== 200 || !await verifiedAudio(partial, entry, signal)) throw new Error('Incomplete coaching audio.');
    await exclusive(async () => {
      assertScope(job.owner, job.epoch, signal);
      await FileSystem.moveAsync({ from: partial!, to: destination });
      verified.delete(partial!);
      recentUse.set(destination, Date.now()); graceUntil.set(destination, Date.now() + 10_000);
    });
    assertScope(job.owner, job.epoch, signal);
    return destination;
  } finally {
    if (timer) clearTimeout(timer);
    signal.removeEventListener('abort', cancelTransfer);
    if (transfer && !transferSettled) await within(transfer.cancelAsync(), 1000).catch(() => {});
    if (partial) {
      const uri = partial;
      const cleanup = () => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      activePartials.delete(uri); verified.delete(uri); await cleanup();
      // A native task may settle after its bounded cancellation. Remove any
      // partial it recreates as well; it can never become a playback source.
      if (transferTask && !transferSettled) void transferTask.then(cleanup, cleanup);
    }
    reservations.delete(destination);
    releaseSlot?.();
  }
}

function joinJob(job: DownloadJob, signal?: AbortSignal): Promise<string> {
  const consumer = Symbol('coaching-audio-consumer');
  job.consumers.add(consumer);
  return within(job.promise, AUTH_TIMEOUT * 3 + DOWNLOAD_TIMEOUT, signal).finally(() => {
    job.consumers.delete(consumer);
    if (!job.consumers.size) job.controller.abort();
  });
}

/** Private cache lookup comes before token refresh, preserving offline playback. */
async function resolveAudio(entry: WorkoutCoachingAudioEntry, revision: string, signal: AbortSignal): Promise<AVPlaybackSource | undefined> {
  let expectedScope: { owner: string; epoch: number } | undefined;
  try {
    if (!validEntry(entry, revision)) return undefined;
    const scope = await scopeFor(signal);
    if (!scope) return undefined;
    expectedScope = scope;
    const destination = `${cacheRoot()}${scope.owner}/${entry.file}`;
    const source = () => {
      assertScope(scope.owner, scope.epoch, signal);
      recentUse.set(destination, Date.now()); graceUntil.set(destination, Date.now() + 10_000);
      const value = { uri: destination };
      issuedSources.set(value, { ...scope, uri: destination });
      return value;
    };
    const cached = await exclusive(async () => {
      assertScope(scope.owner, scope.epoch, signal);
      return await verifiedAudio(destination, entry, signal) ? source() : undefined;
    });
    if (cached) return cached;
    assertScope(scope.owner, scope.epoch, signal);
    let job = jobs.get(destination);
    // Let an aborted job finish its partial-file/reservation cleanup before a
    // replacement can reserve the same destination or rename another partial.
    if (job?.controller.signal.aborted) {
      await within(job.promise.catch(() => {}), AUTH_TIMEOUT, signal);
      job = jobs.get(destination);
    }
    if (!job || job.controller.signal.aborted) {
      const task: DownloadJob = { ...scope, controller: new AbortController(), consumers: new Set(), promise: Promise.resolve('') };
      jobs.set(destination, task);
      task.promise = download(entry, destination, task).finally(() => { if (jobs.get(destination) === task) jobs.delete(destination); });
      job = task;
    }
    await joinJob(job, signal);
    return source();
  } catch (error) {
    if (signal?.aborted || expectedScope && (observedOwner !== expectedScope.owner || authEpoch !== expectedScope.epoch)) throw aborted();
    // Missing storage, unavailable auth/network, or an invalid clip uses the device voice.
    return undefined;
  }
}

/** A native file operation cannot leave the narration request pending forever. */
export async function resolveWorkoutCoachingAudio(entry: WorkoutCoachingAudioEntry, revision: string, signal?: AbortSignal): Promise<AVPlaybackSource | undefined> {
  const request = new AbortController();
  let timedOut = false;
  const abort = () => request.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) request.abort();
  const timer = setTimeout(() => { timedOut = true; request.abort(); }, AUTH_TIMEOUT * 3 + DOWNLOAD_TIMEOUT);
  try {
    return await within(resolveAudio(entry, revision, request.signal), AUTH_TIMEOUT * 3 + DOWNLOAD_TIMEOUT, request.signal);
  } catch (error) {
    if (signal?.aborted || !timedOut && error instanceof Error && error.name === 'AbortError') throw aborted();
    return undefined;
  } finally { clearTimeout(timer); request.abort(); signal?.removeEventListener('abort', abort); }
}

/** Called before Sound.loadAsync; release only after that Sound has unloaded. */
export function retainWorkoutCoachingAudioSource(source: AVPlaybackSource): () => void {
  const issued = typeof source === 'object' && source ? issuedSources.get(source) : undefined;
  if (!issued) return () => {};
  const uri = issued.uri;
  pins.set(uri, (pins.get(uri) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = (pins.get(uri) ?? 1) - 1;
    if (count) pins.set(uri, count); else pins.delete(uri);
    recentUse.set(uri, Date.now());
  };
}

export function isWorkoutCoachingAudioSourceCurrent(source: AVPlaybackSource): boolean {
  const issued = typeof source === 'object' && source ? issuedSources.get(source) : undefined;
  return !issued || observedOwner === issued.owner && authEpoch === issued.epoch;
}
