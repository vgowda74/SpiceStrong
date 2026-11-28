import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { accountId, listRecords, type AccountRecord } from '@/services/accountData';
import { Colors } from '@/src/theme';
import { Typography } from '@/src/theme/typography';
import { useAppTheme, useAppThemeColor, useThemedStyles } from '@/src/theme/AppTheme';
import { readSavedBodyScanProvenance, type BodyScanAnalysisProvenance } from '@/src/bodyScan/resultValidation';

type Props = { owner?: string; refreshKey?: string | number };
type SavedDate = { date: Date | null; hasTime: boolean };
type HistoryRow = SavedDate & BodyScanAnalysisProvenance & { id: string; bodyFat: number };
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
    return bodyFat === null ? [] : [{ id: record.id, ...savedDate(record, value), ...readSavedBodyScanProvenance(value), bodyFat }];
  }).sort((a, b) => (b.date?.getTime() ?? -Infinity) - (a.date?.getTime() ?? -Infinity) || b.id.localeCompare(a.id));
}

function percentLabel(value: number) {
  const whole = Math.round(value);
  if (whole <= 0) return '<1%';
  if (whole >= 100) return '>99%';
  return `${whole}%`;
}

function analysisMethod(row: HistoryRow): string | null {
  return row.analysisProvider && row.analysisModel && row.analysisVersion
    ? `${row.analysisProvider}:${row.analysisModel}:${row.analysisVersion}` : null;
}

function providerLabel(row: HistoryRow): string {
  if (!analysisMethod(row)) return 'Visual estimate';
  return row.analysisProvider === 'openai' ? 'OpenAI visual estimate' : 'Anthropic visual estimate';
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
  const version = useRef(0);
  const differentMethods = new Set(rows.map(analysisMethod)).size > 1;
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
              const provider = providerLabel(row);
              return <View key={row.id} accessible accessibilityLabel={`${date}. ${time}. ${provider}. Estimated body fat ${percent}.`} style={s.row}>
                <View style={s.timestamp}><Text style={s.date}>{date}</Text><Text style={s.time}>{time}</Text><Text style={s.provider}>{provider}</Text></View>
                <Text style={[s.percent, { color: accent }]}>{percent}</Text>
              </View>;
            })}
    {!loading && !error && differentMethods && <Text style={s.comparisonNote}>Different or unrecorded analysis methods can affect comparisons. Use the same method to track trends.</Text>}
  </View>;
}

const styles = StyleSheet.create({
  container: { paddingTop: 10, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  header: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heading: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  loading: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 19, paddingVertical: 4 },
  retry: { minHeight: 44, minWidth: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  retryLabel: { fontFamily: Typography.fontFamily, fontSize: 12, fontWeight: '600' },
  row: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, paddingVertical: 7 },
  timestamp: { flex: 1 },
  date: { fontFamily: Typography.fontFamily, color: Colors.text, fontSize: 13, lineHeight: 19 },
  time: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 12, lineHeight: 18 },
  provider: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 11, lineHeight: 16 },
  comparisonNote: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 12, lineHeight: 18, paddingTop: 4 },
  percent: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
