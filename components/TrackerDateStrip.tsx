import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '@/src/theme/AppTheme';
import { Typography } from '@/src/theme/typography';
import { trackerDateKey } from '@/services/mealPlanService';

const shift = (key: string, days: number) => {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + days);
  return trackerDateKey(date);
};

export function TrackerDateStrip({ selected, onSelect }: { selected: string; onSelect: (date: string) => void }) {
  const light = useAppTheme().theme === 'performance';
  const accent = light ? '#1664D9' : '#8F3A1F';
  const ink = light ? '#172334' : '#F8F1E8';
  const [width, setWidth] = useState(0);
  const [range, setRange] = useState(() => ({ start: shift(selected, -180), end: shift(selected, 180) }));
  const list = useRef<FlatList<string>>(null);
  const count = Math.min(7, Math.max(1, Math.floor(width / 44)));
  const cell = width / count;
  const dates = useMemo(() => {
    const result: string[] = [];
    for (let key = range.start; key <= range.end; key = shift(key, 1)) result.push(key);
    return result;
  }, [range]);
  useEffect(() => {
    // Calendar jumps rebuild the window; ordinary taps keep the strip in place.
    if (selected < range.start || selected > range.end) setRange({ start: shift(selected, -180), end: shift(selected, 180) });
  }, [selected, range.start, range.end]);
  useEffect(() => {
    const index = dates.indexOf(selected);
    if (width <= 0 || index < 0) return;
    const frame = requestAnimationFrame(() => list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }));
    return () => cancelAnimationFrame(frame);
    // Range extensions preserve scroll position; only selection or sizing recenters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, width]);
  const selectedIndex = dates.indexOf(selected);
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ width: '100%', height: 62 }}>
    {width > 0 && <FlatList ref={list} key={`${range.start > selected || range.end < selected ? selected : 'dates'}-${cell}`} horizontal data={dates}
      extraData={selected} keyExtractor={key => key} showsHorizontalScrollIndicator={false}
      initialScrollIndex={Math.max(0, selectedIndex - Math.floor(count / 2))}
      getItemLayout={(_, index) => ({ length: cell, offset: cell * index, index })}
      snapToInterval={cell} decelerationRate="fast" bounces={false}
      initialNumToRender={10} windowSize={5} maxToRenderPerBatch={14}
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      onStartReached={() => setRange(previous => ({ ...previous, start: shift(previous.start, -90) }))}
      onStartReachedThreshold={0.3}
      onEndReached={() => setRange(previous => ({ ...previous, end: shift(previous.end, 90) }))}
      onEndReachedThreshold={0.3}
      accessibilityLabel="Scrollable Cal Tracker dates"
      renderItem={({ item }) => {
        const date = new Date(`${item}T12:00:00`), active = item === selected;
        return <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={date.toLocaleDateString(undefined, { dateStyle: 'full' })}
          onPress={() => onSelect(item)} style={{ width: cell, minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Text style={{ fontFamily: Typography.fontFamily, fontSize: 10, fontWeight: active ? '800' : '500', color: active ? accent : ink }}>{date.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
          <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: active ? accent : light ? '#D7E0EC' : '#58402C', backgroundColor: active ? accent : light ? '#F3F6FA' : '#201811', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: Typography.fontFamily, fontSize: 12, fontWeight: '700', color: active ? '#FFFFFF' : ink }}>{date.getDate()}</Text>
          </View>
        </TouchableOpacity>;
      }} />}
  </View>;
}
