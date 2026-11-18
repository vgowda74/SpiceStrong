import { accountId, readRecord, saveRecords } from './accountData';

export interface TrackerSupplement {
  id: string;
  name: string;
  dose?: string;
}

export interface TrackerSupplementLog {
  checkedIds: string[];
}

export async function getTrackerSupplements(owner?: string): Promise<TrackerSupplement[]> {
  const account = owner ?? await accountId();
  return (await readRecord<TrackerSupplement[]>(account, 'tracker_supplements', 'list')) ?? [];
}

export async function saveTrackerSupplements(supplements: TrackerSupplement[], owner?: string) {
  const account = owner ?? await accountId();
  await saveRecords(account, [{ kind: 'tracker_supplements', id: 'list', value: supplements }]);
}

export async function getTrackerSupplementLog(date: string, owner?: string): Promise<TrackerSupplementLog> {
  const account = owner ?? await accountId();
  return (await readRecord<TrackerSupplementLog>(account, 'tracker_supplement_log', date)) ?? { checkedIds: [] };
}

export async function saveTrackerSupplementLog(date: string, checkedIds: string[], owner?: string) {
  const account = owner ?? await accountId();
  await saveRecords(account, [{ kind: 'tracker_supplement_log', id: date, day: date, value: { checkedIds } }]);
}
