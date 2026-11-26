import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

interface Props {
  values: readonly number[];
  value: number;
  onChange: (value: number) => void;
  label: string;
  suffix?: string;
  accent?: string;
}

function nearestIndex(values: readonly number[], value: number): number {
  if (!values.length || !Number.isFinite(value)) return 0;
  let low = 0, high = values.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (values[mid] < value) low = mid + 1;
    else high = mid;
  }
  return low > 0 && Math.abs(values[low - 1] - value) <= Math.abs(values[low] - value) ? low - 1 : low;
}

const formatValue = (value: number) => Number.isFinite(value)
  ? Number(value.toFixed(2)).toLocaleString(undefined, { maximumFractionDigits: 2, useGrouping: false }) : '—';

/** A small native scroll wheel; only nearby rows are mounted, even for long ranges. */
export function OnboardingNumberWheel({ values, value, onChange, label, suffix, accent }: Props) {
  const { theme } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const light = theme === 'performance';
  const selectedColor = accent ?? (light ? '#1664D9' : '#FFC09C');
  const rowHeight = Math.max(44, Math.ceil(44 * Math.max(1, fontScale)));
  const visibleRows = fontScale > 1.3 ? 3 : 5;
  const centerPadding = Math.floor(visibleRows / 2) * rowHeight;
  const normalized = useMemo(() => [...new Set(values.filter(Number.isFinite))].sort((a, b) => a - b), [values]);
  // Parent renders may recreate an equal array while this wheel is coasting.
  const dataRef = useRef(normalized);
  if (dataRef.current !== normalized && (dataRef.current.length !== normalized.length || dataRef.current.some((item, index) => item !== normalized[index]))) dataRef.current = normalized;
  const data = dataRef.current;
  const appliedData = useRef(data);
  const appliedRowHeight = useRef(rowHeight);
  const valueRef = useRef(value); valueRef.current = value;
  const changeRef = useRef(onChange); changeRef.current = onChange;
  const rowHeightRef = useRef(rowHeight); rowHeightRef.current = rowHeight;
  const scroll = useRef<ScrollView>(null);
  const initialIndex = useRef(nearestIndex(data, value));
  const initialOffset = useRef({ x: 0, y: initialIndex.current * rowHeight });
  const [centerIndex, setCenterIndex] = useState(initialIndex.current);
  const centerRef = useRef(initialIndex.current);
  const offset = useRef(initialOffset.current.y);
  const moving = useRef(false);
  const dragging = useRef(false);
  const userSelection = useRef(false);
  const pendingSync = useRef(false);
  const laidOut = useRef(false);
  const contentReady = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);

  const updateCenter = useCallback((index: number) => {
    centerRef.current = index;
    setCenterIndex(previous => previous === index ? previous : index);
  }, []);
  const clearSettle = useCallback(() => {
    if (settleTimer.current !== undefined) clearTimeout(settleTimer.current);
    settleTimer.current = undefined;
  }, []);
  const alignControlled = useCallback(() => {
    if (moving.current) { pendingSync.current = true; return; }
    const index = nearestIndex(dataRef.current, valueRef.current);
    updateCenter(index);
    if (!laidOut.current || !contentReady.current) return;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      if (moving.current) { pendingSync.current = true; return; }
      offset.current = index * rowHeightRef.current;
      scroll.current?.scrollTo({ y: offset.current, animated: false });
    });
  }, [updateCenter]);

  const finishSelection = useCallback(() => {
    if (dragging.current) return;
    clearSettle();
    moving.current = false;
    if (pendingSync.current) {
      pendingSync.current = false;
      userSelection.current = false;
      alignControlled();
      return;
    }
    const current = dataRef.current;
    const index = Math.max(0, Math.min(current.length - 1, Math.round(offset.current / rowHeightRef.current)));
    const wasUserSelection = userSelection.current;
    userSelection.current = false;
    updateCenter(index);
    offset.current = index * rowHeightRef.current;
    scroll.current?.scrollTo({ y: offset.current, animated: false });
    const next = current[index];
    if (wasUserSelection && next !== undefined && next !== valueRef.current) changeRef.current(next);
  }, [alignControlled, clearSettle, updateCenter]);
  const armSettle = useCallback(() => {
    clearSettle();
    settleTimer.current = setTimeout(finishSelection, 120);
  }, [clearSettle, finishSelection]);

  useEffect(() => {
    if (appliedData.current !== data || appliedRowHeight.current !== rowHeight) {
      // Changing units/ranges must stop an old wheel's momentum immediately.
      appliedData.current = data; appliedRowHeight.current = rowHeight;
      clearSettle(); moving.current = false; dragging.current = false;
      userSelection.current = false; pendingSync.current = false;
      alignControlled();
    } else if (moving.current) pendingSync.current = true;
    else alignControlled();
  }, [data, value, rowHeight, alignControlled, clearSettle]);
  useEffect(() => () => {
    clearSettle();
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
  }, [clearSettle]);

  const captureOffset = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
    const index = Math.max(0, Math.min(dataRef.current.length - 1, Math.round(offset.current / rowHeightRef.current)));
    const changed = centerRef.current !== index;
    updateCenter(index);
    // Keep the form's value equal to the visible row even if Continue is tapped
    // before momentum/settling ends and this wheel is unmounted.
    const next = dataRef.current[index];
    if (changed && moving.current && userSelection.current && next !== undefined && next !== valueRef.current) changeRef.current(next);
  };
  const pickIndex = (index: number, animated: boolean) => {
    if (!data.length) return;
    const next = Math.max(0, Math.min(data.length - 1, index));
    clearSettle();
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    moving.current = true; dragging.current = false; userSelection.current = true; pendingSync.current = false;
    offset.current = next * rowHeight;
    updateCenter(next);
    scroll.current?.scrollTo({ y: offset.current, animated });
    if (animated) armSettle();
    else finishSelection();
  };

  const selectedIndex = Math.max(0, Math.min(data.length - 1, centerIndex));
  const start = Math.max(0, selectedIndex - 6);
  const end = Math.min(data.length, selectedIndex + 7);
  const selectedText = data.length ? `${formatValue(data[selectedIndex])}${suffix ? ` ${suffix}` : ''}` : 'No values available';
  return <View style={styles.container}>
    <Text style={[styles.label, { color: light ? '#46566B' : '#D8C8B8' }]}>{label}</Text>
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
      accessibilityValue={{ min: data[0], max: data[data.length - 1], now: data[selectedIndex], text: selectedText }}
      accessibilityHint="Swipe up or down to change the selected number."
      accessibilityActions={data.length ? [{ name: 'increment', label: 'Increase' }, { name: 'decrement', label: 'Decrease' }] : []}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'increment') pickIndex(centerRef.current + 1, false);
        if (event.nativeEvent.actionName === 'decrement') pickIndex(centerRef.current - 1, false);
      }}
      style={[styles.wheel, { height: visibleRows * rowHeight, backgroundColor: light ? '#F3F6FB' : '#1B242D', borderColor: light ? '#D8E2F0' : '#405363' }]}>
      <View pointerEvents="none" style={[styles.selection, { top: centerPadding, height: rowHeight, borderColor: selectedColor, backgroundColor: light ? '#FFFFFF' : '#263746' }]} />
      {data.length ? <ScrollView ref={scroll} accessible={false} importantForAccessibility="no-hide-descendants"
        nestedScrollEnabled showsVerticalScrollIndicator={false} bounces={false} overScrollMode="never"
        contentOffset={initialOffset.current} snapToInterval={rowHeight} snapToAlignment="start" decelerationRate="fast"
        scrollEventThrottle={16}
        onLayout={() => { laidOut.current = true; alignControlled(); }}
        onContentSizeChange={() => { contentReady.current = true; if (!moving.current) alignControlled(); }}
        onScrollBeginDrag={() => {
          clearSettle();
          if (frame.current !== undefined) cancelAnimationFrame(frame.current);
          frame.current = undefined;
          moving.current = true; dragging.current = true; userSelection.current = true;
        }}
        onScroll={event => { captureOffset(event); if (moving.current && !dragging.current) armSettle(); }}
        onScrollEndDrag={event => { captureOffset(event); dragging.current = false; armSettle(); }}
        onMomentumScrollBegin={() => { clearSettle(); }}
        onMomentumScrollEnd={event => { captureOffset(event); finishSelection(); }}>
        <View style={{ height: centerPadding + start * rowHeight }} />
        {data.slice(start, end).map((item, localIndex) => {
          const index = start + localIndex;
          const selected = index === selectedIndex;
          const distance = Math.abs(index - selectedIndex);
          return <TouchableOpacity key={item} accessible={false} activeOpacity={0.8} onPress={() => pickIndex(index, false)}
            style={[styles.row, { height: rowHeight }]}>
            <Text style={[styles.number, { color: selected ? selectedColor : light ? '#52677E' : '#C2D0DD', fontSize: selected ? 24 : 20, fontWeight: selected ? '700' : '500', opacity: selected ? 1 : distance === 1 ? 0.85 : 0.6 }]}>
              {formatValue(item)}{suffix && selected ? ` ${suffix}` : ''}
            </Text>
          </TouchableOpacity>;
        })}
        <View style={{ height: centerPadding + (data.length - end) * rowHeight }} />
      </ScrollView> : <View style={styles.empty}><Text style={[styles.number, { color: light ? '#52677E' : '#C2D0DD' }]}>—</Text></View>}
    </View>
    <Text style={[styles.hint, { color: light ? '#52677E' : '#C2D0DD' }]}>Swipe to adjust</Text>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, minWidth: 0, gap: 8 },
  label: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  wheel: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  selection: { position: 'absolute', left: 5, right: 5, borderRadius: 12, borderWidth: 2 },
  row: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  number: { fontFamily: Typography.fontFamily, fontSize: 22, lineHeight: 30, textAlign: 'center', fontVariant: ['tabular-nums'] },
  hint: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
