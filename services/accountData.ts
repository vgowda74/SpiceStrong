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

export async function saveRecords(owner: string, rows: AccountRecord[], importMissing = false) {
  if (!rows.length) return;
  await assertAccount(owner);
  const { error } = await supabase.from('account_records').upsert(
    rows.map(row => ({ ...row, user_id: owner })), { onConflict: 'user_id,kind,id', ignoreDuplicates: importMissing },
  );
  if (error) throw new Error(error.message);
}

export async function listRecords<T>(owner: string, kind: string, from?: string, through?: string) {
  const rows: AccountRecord<T>[] = [];
  let lastId = '';
  for (;;) {
    let query = supabase.from('account_records').select('kind,id,day,value,nutrition,consumption')
      .eq('user_id', owner).eq('kind', kind).order('id').limit(250);
    if (from) query = query.gte('day', from);
    if (through) query = query.lte('day', through);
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
  const { error } = await supabase.from('account_records').delete().eq('user_id', owner).eq('kind', kind).eq('id', id);
  if (error) throw new Error(error.message);
}

// Existing callers serialize these preferences themselves.
export const accountPreferences = {
  async getItem(key: string) { return readRecord<string>(await accountId(), 'preference', key); },
  async removeItem(key: string) { await deleteRecord(await accountId(), 'preference', key); },
  async setItem(key: string, value: string) {
    await saveRecords(await accountId(), [{ kind: 'preference', id: key, value }]);
  },
};
