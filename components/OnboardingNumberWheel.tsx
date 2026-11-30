import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, FlatList, Platform, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';

interface Props {
  values: readonly number[];
  value: number;
  onChange: (value: number) => void;
  /** A cheap preview callback: callers can retain the latest value without rerendering the form. */
  onValuePreview?: (value: number) => void;
  label: string;
  showLabel?: boolean;
  suffix?: string;
  accent?: string;
}
function nearestIndex(values: readonly number[], value: number): number {
  let low = 0, high = values.length - 1;
  if (!values.length || !Number.isFinite(value)) return 0;
  while (low < high) { const mid = Math.floor((low + high) / 2); if (values[mid] < value) low = mid + 1; else high = mid; }
  return low > 0 && Math.abs(values[low - 1] - value) <= Math.abs(values[low] - value) ? low - 1 : low;
}
const formatValue = (value: number) => String(Number(value.toFixed(2)));

/** Native-driven row animation; form state changes only after the wheel settles. */
export function OnboardingNumberWheel({ values, value, onChange, onValuePreview, label, showLabel = true, suffix, accent }: Props) {
  const { theme } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const light = theme === 'performance';
  const color = accent ?? (light ? '#1664D9' : '#FFC09C');
  const rowHeight = Math.max(48, Math.ceil(44 * Math.max(1, fontScale)));
  const visibleRows = fontScale > 1.3 ? 3 : 5;
  const padding = Math.floor(visibleRows / 2) * rowHeight;
  const normalized = useMemo(() => [...new Set(values.filter(Number.isFinite))].sort((a, b) => a - b), [values]);
  const dataRef = useRef(normalized);
  if (normalized.length !== dataRef.current.length || normalized.some((item, index) => item !== dataRef.current[index])) dataRef.current = normalized;
  const data = dataRef.current;
  const initialIndex = useRef(nearestIndex(data, value));
  const y = useRef(new Animated.Value(initialIndex.current * rowHeight)).current;
  const list = useRef<FlatList<number>>(null);
  const offset = useRef(initialIndex.current * rowHeight);
  const active = useRef(false);
  const dragging = useRef(false);
  const currentValue = useRef(value); currentValue.current = value;
  const callbacks = useRef({ onChange, onValuePreview }); callbacks.current = { onChange, onValuePreview };
  const previousPreview = useRef(value);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);
  const indexAtOffset = useCallback(() => Math.max(0, Math.min(data.length - 1, Math.round(offset.current / rowHeight))), [data, rowHeight]);
  const clearTimer = useCallback(() => { if (settle.current !== undefined) clearTimeout(settle.current); settle.current = undefined; }, []);
  const finish = useCallback(() => {
    if (dragging.current) return;
    clearTimer(); active.current = false;
    const index = indexAtOffset(), next = data[index];
    offset.current = index * rowHeight;
    list.current?.scrollToOffset({ offset: offset.current, animated: false });
    if (next !== undefined) {
      previousPreview.current = next;
      callbacks.current.onValuePreview?.(next);
      if (next !== currentValue.current) callbacks.current.onChange(next);
    }
  }, [clearTimer, data, indexAtOffset, rowHeight]);
  const armSettle = useCallback(() => { clearTimer(); settle.current = setTimeout(finish, 150); }, [clearTimer, finish]);
  const capture = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
    if (!active.current) return;
    const next = data[indexAtOffset()];
    if (next !== undefined && previousPreview.current !== next) {
      previousPreview.current = next;
      callbacks.current.onValuePreview?.(next);
    }
    if (!dragging.current) armSettle();
  }, [armSettle, data, indexAtOffset]);
  const scrollEvent = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
    useNativeDriver: Platform.OS !== 'web', listener: capture,
  }), [capture, y]);
  useEffect(() => {
    if (active.current) return;
    clearTimer();
    const index = nearestIndex(data, value);
    offset.current = index * rowHeight;
    previousPreview.current = data[index];
    y.setValue(offset.current);
    frame.current = requestAnimationFrame(() => list.current?.scrollToOffset({ offset: offset.current, animated: false }));
    return () => { if (frame.current !== undefined) cancelAnimationFrame(frame.current); };
  }, [data, value, rowHeight, clearTimer, y]);
  useEffect(() => () => clearTimer(), [clearTimer]);
  const pick = (index: number) => {
    clearTimer(); dragging.current = false; active.current = true;
    offset.current = Math.max(0, Math.min(data.length - 1, index)) * rowHeight;
    finish();
  };
  return <View style={styles.container}>
    {showLabel && <Text style={[styles.label, { color: light ? '#46566B' : '#D8C8B8' }]}>{label}</Text>}
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label}
      accessibilityHint="Swipe up or down to change the selected number."
      accessibilityValue={{ min: data[0], max: data[data.length - 1], now: value, text: `${formatValue(value)} ${suffix ?? ''}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={event => pick(nearestIndex(data, value) + (event.nativeEvent.actionName === 'increment' ? 1 : -1))}
      style={[styles.wheel, { height: visibleRows * rowHeight, backgroundColor: light ? '#F3F6FB' : '#1B242D', borderColor: light ? '#D8E2F0' : '#405363' }]}>
      <View pointerEvents="none" style={[styles.selection, { top: padding, height: rowHeight, borderColor: color }]} />
      <Animated.FlatList ref={list} data={data} keyExtractor={item => String(item)}
        initialScrollIndex={initialIndex.current}
        accessible={false} importantForAccessibility="no-hide-descendants" nestedScrollEnabled
        showsVerticalScrollIndicator={false} bounces={false} overScrollMode="never"
        contentContainerStyle={{ paddingVertical: padding }} contentOffset={{ x: 0, y: initialIndex.current * rowHeight }}
        getItemLayout={(_, index) => ({ length: rowHeight, offset: index * rowHeight, index })}
        initialNumToRender={15} maxToRenderPerBatch={12} windowSize={5} removeClippedSubviews={Platform.OS === 'android'}
        snapToInterval={rowHeight} snapToAlignment="start" decelerationRate="normal" scrollEventThrottle={16}
        onScrollBeginDrag={() => { clearTimer(); active.current = true; dragging.current = true; }}
        onScroll={scrollEvent} onScrollEndDrag={event => { capture(event); dragging.current = false; armSettle(); }}
        onMomentumScrollBegin={clearTimer} onMomentumScrollEnd={event => { capture(event); finish(); }}
        renderItem={({ item, index }) => <TouchableOpacity accessible={false} activeOpacity={0.8} onPress={() => pick(index)} style={[styles.row, { height: rowHeight }]}>
          <Animated.Text style={[styles.number, { color, opacity: y.interpolate({ inputRange: [(index - 2) * rowHeight, index * rowHeight, (index + 2) * rowHeight], outputRange: [0.35, 1, 0.35], extrapolate: 'clamp' }),
            transform: [{ scale: y.interpolate({ inputRange: [(index - 1) * rowHeight, index * rowHeight, (index + 1) * rowHeight], outputRange: [0.8, 1.1, 0.8], extrapolate: 'clamp' }) }] }]}>
            {formatValue(item)}{suffix ? ` ${suffix}` : ''}
          </Animated.Text>
        </TouchableOpacity>} />
    </View>
  </View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, minWidth: 0, gap: 8 }, label: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  wheel: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' }, selection: { position: 'absolute', left: 5, right: 5, borderRadius: 12, borderWidth: 2 },
  row: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 }, number: { fontFamily: Typography.fontFamily, fontSize: 22, lineHeight: 32, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
});
