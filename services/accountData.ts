import { supabase } from './supabase';

export async function accountId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user.id) throw new Error('Sign in to access your saved data.');
  return data.session.user.id;
}

export async function assertAccount(owner: string | undefined) {
  if (await accountId() !== owner) throw new Error('Your account changed. Please reopen this screen.');
}

export interface AccountRecord<T = unknown> {
  kind: string;
  id: string;
  value: T;
  day?: string | null;
  nutrition?: Record<string, unknown> | null;
  consumption?: 'planned' | 'consumed' | null;
}

// Preferences are small serialized strings, often read repeatedly while opening
// one recipe. Share concurrent reads and reuse successes briefly within an account.
// Other records (recipes, meals, images, etc.) keep their existing read behavior.
const PREFERENCE_READ_TTL_MS = 10000;
const PREFERENCE_CACHE_LIMIT = 128;
type PreferenceReads = {
  revision: number;
  cache: Map<string, { value: string | null; until: number }>;
  pending: Map<string, Promise<string | null>>;
};
const preferenceReads = new Map<string, PreferenceReads>();

export type AccountRecordFilters = { from?: string; through?: string; proteinId?: string };

// Display snapshots are optional. Ordinary reads still contact the server so
// workout authorization, active sessions, and check-in requirements stay fresh.
const SNAPSHOT_KINDS = new Set(['workout_plan', 'workout_session', 'measurements',
  'workout_library_video', 'workout_video_hidden', 'workout_video', 'workout_video_completion']);
const SNAPSHOT_TTL_MS = 60000;
const SNAPSHOT_LIMIT = 12;
const SNAPSHOT_MAX_CHARS = 1000000;
const SNAPSHOT_TOTAL_CHARS = 2000000;
type RecordSnapshot = { owner: string; kind: string; revision: string; day: string; until: number; json: string };
type RecordRequest = { owner: string; kind: string; revision: string; promise: Promise<string> };
const recordSnapshots = new Map<string, RecordSnapshot>();
const recordRequests = new Map<string, RecordRequest>();
// Share simultaneous reads only; do not cache active workout authorization.
const singleRecordRequests = new Map<string, { revision: string; promise: Promise<string | null> }>();
const recordRevisions = new Map<string, number>();
let recordMutation = 0;
let recordAuthGeneration = 0;
let recordAuthOwner: string | null | undefined;

const revisionKey = (owner: string, kind: string) => JSON.stringify([owner, kind]);
const recordListKey = (owner: string, kind: string, filters: AccountRecordFilters) =>
  JSON.stringify([owner, kind, filters.from ?? null, filters.through ?? null, filters.proteinId ?? null]);

export function getAccountDataRevision(owner: string, kind: string): string {
  return `${recordAuthGeneration}:${recordRevisions.get(revisionKey(owner, '*')) ?? 0}:${recordRevisions.get(revisionKey(owner, kind)) ?? 0}`;
}

/** Call around direct table writes as well as the shared save/delete helpers. */
export function invalidateRecordLists(owner: string, kinds?: readonly string[]) {
  const selected = kinds ? new Set(kinds) : null;
  for (const kind of selected ?? ['*']) recordRevisions.set(revisionKey(owner, kind), ++recordMutation);
  for (const [key, entry] of recordSnapshots) {
    if (entry.owner === owner && (!selected || selected.has(entry.kind))) recordSnapshots.delete(key);
  }
  for (const [key, entry] of recordRequests) {
    if (entry.owner === owner && (!selected || selected.has(entry.kind))) recordRequests.delete(key);
  }
}

export async function withRecordListInvalidation<T>(owner: string, kind: string, write: () => PromiseLike<T>): Promise<T> {
  invalidateRecordLists(owner, [kind]);
  try { return await write(); }
  finally { invalidateRecordLists(owner, [kind]); }
}

/** A caller may paint this snapshot immediately, then run its usual fresh read. */
export function peekRecordList<T>(owner: string, kind: string, filters: AccountRecordFilters = {}): AccountRecord<T>[] | undefined {
  if (owner !== recordAuthOwner || !SNAPSHOT_KINDS.has(kind)) return undefined;
  const key = recordListKey(owner, kind, filters);
  const entry = recordSnapshots.get(key);
  if (!entry) return undefined;
  if (entry.until <= Date.now() || entry.day !== new Date().toDateString()
    || entry.revision !== getAccountDataRevision(owner, kind)) {
    recordSnapshots.delete(key);
    return undefined;
  }
  // Give each screen its own objects; editing a card must not mutate the cache.
  return JSON.parse(entry.json) as AccountRecord<T>[];
}

function cacheRecordList(key: string, owner: string, kind: string, revision: string, json: string) {
  recordSnapshots.delete(key);
  if (owner !== recordAuthOwner || !SNAPSHOT_KINDS.has(kind) || json.length > SNAPSHOT_MAX_CHARS) return;
  recordSnapshots.set(key, { owner, kind, revision, json, day: new Date().toDateString(), until: Date.now() + SNAPSHOT_TTL_MS });
  let size = [...recordSnapshots.values()].reduce((total, entry) => total + entry.json.length, 0);
  while (recordSnapshots.size > SNAPSHOT_LIMIT || size > SNAPSHOT_TOTAL_CHARS) {
    const first = recordSnapshots.entries().next().value;
    if (!first) break;
    size -= first[1].json.length;
    recordSnapshots.delete(first[0]);
  }
}

// Never keep a previous account's display data through sign-out or account changes.
supabase.auth.onAuthStateChange((_event, session) => {
  const next = session?.user.id ?? null;
  if (recordAuthOwner === next) return;
  recordAuthOwner = next;
  recordAuthGeneration += 1;
  recordSnapshots.clear(); recordRequests.clear(); singleRecordRequests.clear(); recordRevisions.clear();
  for (const reads of preferenceReads.values()) {
    reads.revision += 1; reads.cache.clear(); reads.pending.clear();
  }
  preferenceReads.clear();
});

function preferencesFor(owner: string): PreferenceReads {
  let reads = preferenceReads.get(owner);
  if (!reads) {
    reads = { revision: 0, cache: new Map(), pending: new Map() };
    preferenceReads.set(owner, reads);
  }
  return reads;
}

function invalidatePreferenceReads(owner: string) {
  const reads = preferenceReads.get(owner);
  if (!reads) return;
  reads.revision += 1;
  reads.cache.clear();
  reads.pending.clear();
}

async function readPreference(owner: string, key: string): Promise<string | null> {
  const reads = preferencesFor(owner);
  for (;;) {
    const revision = reads.revision;
    const cached = reads.cache.get(key);
    if (cached && cached.until > Date.now()) {
      await assertAccount(owner);
      if (reads.revision !== revision) continue;
      return cached.value;
    }
    reads.cache.delete(key);

    let request = reads.pending.get(key);
    if (!request) {
      const loading = readRecord<string>(owner, 'preference', key).then(value => {
        if (reads.revision === revision) {
          if (reads.cache.size >= PREFERENCE_CACHE_LIMIT) {
            const oldest = reads.cache.keys().next().value;
            if (oldest !== undefined) reads.cache.delete(oldest);
          }
          reads.cache.set(key, { value, until: Date.now() + PREFERENCE_READ_TTL_MS });
        }
        return value;
      });
      reads.pending.set(key, loading);
      const release = () => { if (reads.pending.get(key) === loading) reads.pending.delete(key); };
      // Clear failed requests as well; a later call must retry the server.
      void loading.then(release, release);
      request = loading;
    }
    const value = await request;
    await assertAccount(owner);
    // A write raced this read. Never return or re-cache its older snapshot.
    if (reads.revision !== revision) continue;
    return value;
  }
}

export async function saveRecords(owner: string, rows: AccountRecord[], importMissing = false) {
  if (!rows.length) return;
  await assertAccount(owner);
  const changedKinds = [...new Set(rows.map(row => row.kind))];
  invalidateRecordLists(owner, changedKinds);
  const changesPreferences = rows.some(row => row.kind === 'preference');
  if (changesPreferences) invalidatePreferenceReads(owner);
  try {
    const { error } = await supabase.from('account_records').upsert(
      rows.map(row => ({ ...row, user_id: owner })), { onConflict: 'user_id,kind,id', ignoreDuplicates: importMissing },
    );
    if (error) throw new Error(error.message);
  } finally {
    invalidateRecordLists(owner, changedKinds);
    // Also invalidate reads started while the write was pending, even on failure.
    if (changesPreferences) invalidatePreferenceReads(owner);
  }
}

async function fetchRecordList(owner: string, kind: string, filters: AccountRecordFilters) {
  const rows: AccountRecord[] = [];
  let lastId = '';
  for (;;) {
    let query = supabase.from('account_records').select('kind,id,day,value,nutrition,consumption')
      .eq('user_id', owner).eq('kind', kind).order('id').limit(250);
    if (filters.from) query = query.gte('day', filters.from);
    if (filters.through) query = query.lte('day', filters.through);
    if (filters.proteinId) query = query.eq('value->>proteinId', filters.proteinId);
    if (lastId) query = query.gt('id', lastId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 250) break;
    lastId = data[data.length - 1].id;
  }
  return rows;
}

export async function listRecords<T>(owner: string, kind: string, filters: AccountRecordFilters = {}): Promise<AccountRecord<T>[]> {
  await assertAccount(owner);
  const key = recordListKey(owner, kind, filters);
  for (;;) {
    const revision = getAccountDataRevision(owner, kind);
    let request = recordRequests.get(key);
    if (!request || request.revision !== revision) {
      const promise = fetchRecordList(owner, kind, filters).then(async rows => {
        await assertAccount(owner);
        const json = JSON.stringify(rows);
        if (getAccountDataRevision(owner, kind) === revision) cacheRecordList(key, owner, kind, revision, json);
        return json;
      });
      const entry: RecordRequest = { owner, kind, revision, promise };
      recordRequests.set(key, entry);
      const release = () => { if (recordRequests.get(key) === entry) recordRequests.delete(key); };
      void promise.then(release, release);
      request = entry;
    }
    const json = await request.promise;
    await assertAccount(owner);
    // A mutation raced the network read. Retry rather than publishing old data.
    if (getAccountDataRevision(owner, kind) !== revision) continue;
    return JSON.parse(json) as AccountRecord<T>[];
  }
}

export async function readRecord<T>(owner: string, kind: string, id: string): Promise<T | null> {
  await assertAccount(owner);
  const key = JSON.stringify([owner, kind, id]);
  for (;;) {
    const revision = getAccountDataRevision(owner, kind);
    let request = singleRecordRequests.get(key);
    if (!request || request.revision !== revision) {
      const promise = (async () => {
        const { data, error } = await supabase.from('account_records').select('value')
          .eq('user_id', owner).eq('kind', kind).eq('id', id).maybeSingle();
        if (error) throw new Error(error.message);
        await assertAccount(owner);
        return data?.value == null ? null : JSON.stringify(data.value);
      })();
      const entry = { revision, promise };
      singleRecordRequests.set(key, entry);
      const release = () => { if (singleRecordRequests.get(key) === entry) singleRecordRequests.delete(key); };
      void promise.then(release, release);
      request = entry;
    }
    const json = await request.promise;
    await assertAccount(owner);
    if (getAccountDataRevision(owner, kind) !== revision) continue;
    return json === null ? null : JSON.parse(json) as T;
  }
}

export async function latestRecord<T>(owner: string, kind: string): Promise<T | null> {
  const { data, error } = await supabase.from('account_records').select('value')
    .eq('user_id', owner).eq('kind', kind).order('id', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  await assertAccount(owner);
  return data?.value ?? null;
}

export async function deleteRecord(owner: string, kind: string, id: string) {
  await assertAccount(owner);
  invalidateRecordLists(owner, [kind]);
  const changesPreferences = kind === 'preference';
  if (changesPreferences) {
    invalidatePreferenceReads(owner);
  }
  try {
    const { error } = await supabase.from('account_records').delete().eq('user_id', owner).eq('kind', kind).eq('id', id);
    if (error) throw new Error(error.message);
  } finally {
    invalidateRecordLists(owner, [kind]);
    if (changesPreferences) invalidatePreferenceReads(owner);
  }
}

// Existing callers serialize these preferences themselves.
export const accountPreferences = {
  async getItem(key: string) { return readPreference(await accountId(), key); },
  async removeItem(key: string) { await deleteRecord(await accountId(), 'preference', key); },
  async setItem(key: string, value: string) {
    await saveRecords(await accountId(), [{ kind: 'preference', id: key, value }]);
  },
};
