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
  const changesPreferences = rows.some(row => row.kind === 'preference');
  if (changesPreferences) invalidatePreferenceReads(owner);
  try {
    const { error } = await supabase.from('account_records').upsert(
      rows.map(row => ({ ...row, user_id: owner })), { onConflict: 'user_id,kind,id', ignoreDuplicates: importMissing },
    );
    if (error) throw new Error(error.message);
  } finally {
    // Also invalidate reads started while the write was pending, even on failure.
    if (changesPreferences) invalidatePreferenceReads(owner);
  }
}

export async function listRecords<T>(owner: string, kind: string, filters: { from?: string; through?: string; proteinId?: string } = {}) {
  const rows: AccountRecord<T>[] = [];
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
  await assertAccount(owner);
  return rows;
}

export async function readRecord<T>(owner: string, kind: string, id: string): Promise<T | null> {
  const { data, error } = await supabase.from('account_records').select('value')
    .eq('user_id', owner).eq('kind', kind).eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  await assertAccount(owner);
  return data?.value ?? null;
}

export async function latestRecord<T>(owner: string, kind: string): Promise<T | null> {
  const { data, error } = await supabase.from('account_records').select('value')
    .eq('user_id', owner).eq('kind', kind).order('id', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  await assertAccount(owner);
  return data?.value ?? null;
}

export async function deleteRecord(owner: string, kind: string, id: string) {
  const changesPreferences = kind === 'preference';
  if (changesPreferences) {
    await assertAccount(owner);
    invalidatePreferenceReads(owner);
  }
  try {
    const { error } = await supabase.from('account_records').delete().eq('user_id', owner).eq('kind', kind).eq('id', id);
    if (error) throw new Error(error.message);
  } finally {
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
