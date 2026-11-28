import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { accountId, assertAccount, deleteRecord, listRecords, type AccountRecord } from '@/services/accountData';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';

type Props = { owner?: string; refreshKey?: string | number };
type SavedDate = { date: Date | null; hasTime: boolean };
type HistoryRow = SavedDate & { id: string; bodyFat: number };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const validPoint = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 100;

function timestampDate(value: unknown): Date | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < Date.UTC(2000, 0, 1)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function savedDate(record: AccountRecord, value: Record<string, unknown>): SavedDate {
  const scannedAt = timestampDate(value.scannedAt);
  if (scannedAt) return { date: scannedAt, hasTime: true };
  const fromId = /^\d+$/.test(record.id) ? timestampDate(Number(record.id)) : null;
  if (fromId) return { date: fromId, hasTime: true };
  if (typeof record.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(record.day)) return { date: null, hasTime: false };
  // Noon preserves the stored local day for sorting, not a known scan time.
  const date = new Date(`${record.day}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return { date: null, hasTime: false };
  const roundTrip = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { date: roundTrip === record.day ? date : null, hasTime: false };
}

function historyRows(records: AccountRecord[]): HistoryRow[] {
  return records.flatMap(record => {
    if (!object(record.value)) return [];
    const value = record.value;
    const bodyFat = validPoint(value.bodyFat) ? value.bodyFat : validPoint(value.bodyFatPercent) ? value.bodyFatPercent : null;
    return bodyFat === null ? [] : [{ id: record.id, ...savedDate(record, value), bodyFat }];
  }).sort((a, b) => (b.date?.getTime() ?? -Infinity) - (a.date?.getTime() ?? -Infinity) || b.id.localeCompare(a.id));
}

function percentLabel(value: number) {
  const whole = Math.round(value);
  if (whole <= 0) return '<1%';
  if (whole >= 100) return '>99%';
  return `${whole}%`;
}

/** Changing owner discards the previous account's rows before rendering. */
export default function BodyScanHistory({ owner, refreshKey = 0 }: Props) {
  return <HistoryContent key={owner ?? 'signed-out'} owner={owner} refreshKey={refreshKey} />;
}

function HistoryContent({ owner, refreshKey }: Required<Pick<Props, 'refreshKey'>> & Pick<Props, 'owner'>) {
  const s = useThemedStyles(styles); const color = useAppThemeColor(); const { theme } = useAppTheme();
  const accent = theme === 'performance' ? '#1664D9' : '#F2B58F';
  const [rows, setRows] = useState<HistoryRow[]>([]); const [loading, setLoading] = useState(!!owner);
  const [error, setError] = useState(''); const [attempt, setAttempt] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const mounted = useRef(true); const deleting = useRef(false); const confirming = useRef(false);
  const version = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    const request = ++version.current; let alive = true;
    const current = () => alive && version.current === request;
    setRows([]); setError('');
    if (!owner) { setLoading(false); return () => { alive = false; }; }
    setLoading(true);
    void (async () => {
      const before = await accountId();
      if (!current()) return;
      if (before !== owner) throw new Error('account-changed');
      const records = await listRecords(owner, 'body_scan_result');
      const after = await accountId();
      if (!current()) return;
      if (after !== owner) throw new Error('account-changed');
      setRows(historyRows(records));
    })().catch(failure => {
      if (current()) {
        setRows([]);
        setError(failure instanceof Error && failure.message === 'account-changed'
          ? 'Your account changed. Reopen this screen to view its history.' : 'Could not load your scan history. Please try again.');
      }
    }).finally(() => { if (current()) setLoading(false); });
    return () => { alive = false; };
  }, [owner, refreshKey, attempt]);

  const deleteScan = async (id: string) => {
    if (!owner || !mounted.current || deleting.current) return;
    deleting.current = true; setDeletingId(id);
    try {
      await assertAccount(owner);
      if (!mounted.current) return;
      // The shared helper scopes this delete to this owner, kind and ID. Scan
      // result records contain no photo URIs; scan allowance and profile data
      // are separate records and must not be removed with a history entry.
      await deleteRecord(owner, 'body_scan_result', id);
      await assertAccount(owner);
      if (!mounted.current) return;
      // Discard any list response started before deletion, then refresh from
      // the account so a racing read cannot put the deleted row back.
      version.current += 1;
      setRows(previous => previous.filter(row => row.id !== id));
      setAttempt(previous => previous + 1);
    } catch {
      if (mounted.current) Alert.alert('Could not delete scan', 'Please check your connection and signed-in account, then try again.');
    } finally {
      deleting.current = false;
      if (mounted.current) setDeletingId(null);
    }
  };

  const confirmDelete = (row: HistoryRow, date: string, time: string) => {
    if (!owner || !mounted.current || deleting.current || confirming.current) return;
    confirming.current = true;
    Alert.alert('Delete this scan?', `Remove the saved scan from ${date}, ${time}? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel', onPress: () => { confirming.current = false; } },
      { text: 'Delete', style: 'destructive', onPress: () => { confirming.current = false; void deleteScan(row.id); } },
    ], { cancelable: true, onDismiss: () => { confirming.current = false; } });
  };

  return <View style={s.container}>
    <View style={s.header}>
      <Text accessibilityRole="header" style={s.heading}>History</Text>
      {!!error && !loading && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry loading body scan history"
        onPress={() => setAttempt(value => value + 1)} style={s.retry}>
        <Text style={[s.retryLabel, { color: accent }]}>Retry</Text>
      </TouchableOpacity>}
    </View>
    {!owner ? <Text style={s.status}>Sign in to view your saved scans.</Text>
      : loading ? <View style={s.loading}><ActivityIndicator size="small" color={color(Colors.textSecondary)} /><Text style={s.status}>Loading history…</Text></View>
        : error ? <Text accessibilityRole="alert" style={s.status}>{error}</Text>
          : !rows.length ? <Text style={s.status}>No saved body scans yet.</Text>
            : rows.map(row => {
              const date = row.date?.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) ?? 'Date unavailable';
              const time = row.date && row.hasTime ? row.date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'Time unavailable';
              const percent = percentLabel(row.bodyFat);
              return <View key={row.id} style={s.row}>
                <View accessible accessibilityLabel={`${date}. ${time}.`} style={s.timestamp}><Text style={s.date}>{date}</Text><Text style={s.time}>{time}</Text></View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete body scan from ${date}, ${time}`}
                  accessibilityHint="Removes only this saved scan after confirmation."
                  accessibilityState={{ disabled: deletingId !== null, busy: deletingId === row.id }}
                  disabled={deletingId !== null} onPress={() => confirmDelete(row, date, time)}
                  style={[s.deleteButton, deletingId !== null && s.deleteDisabled]}>
                  {deletingId === row.id ? <ActivityIndicator size="small" color={color(Colors.textSecondary)} />
                    : <Ionicons name="trash-outline" size={19} color={color(Colors.textSecondary)} />}
                </TouchableOpacity>
                <Text accessibilityLabel={`Body fat ${percent}`} style={[s.percent, { color: accent }]}>{percent}</Text>
              </View>;
            })}
  </View>;
}

const styles = StyleSheet.create({
  container: { width: '100%', alignSelf: 'stretch', paddingTop: 10, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  header: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heading: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  loading: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 19, paddingVertical: 4 },
  retry: { minHeight: 44, minWidth: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  retryLabel: { fontFamily: Typography.fontFamily, fontSize: 12, fontWeight: '600' },
  row: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, paddingVertical: 7 },
  timestamp: { flex: 1, minWidth: 0 },
  date: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, lineHeight: 19 },
  time: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 12, lineHeight: 18 },
  deleteButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  deleteDisabled: { opacity: 0.5 },
  percent: { minWidth: 46, textAlign: 'right', fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
