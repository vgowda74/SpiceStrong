import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Typography } from '@/src/theme/typography';
import { useAppTheme } from '@/src/theme/AppTheme';
import { GYM_EQUIPMENT_GROUPS, HOME_EQUIPMENT_GROUPS, type EquipmentOption } from '@/src/workouts/equipmentCatalog';
import { WorkoutEquipmentImage } from './WorkoutEquipmentImage';

type EquipmentFilter = 'gym' | 'home' | 'bodyweight';

const searchKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const groupLabel = (value: string) => value.toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());

export function WorkoutEquipmentSelector({ selected, onApply, onClose, locationTabsOnly = false, initialLocation, filterHeader, onClearFilters,
  embedded = false, alwaysIncludeBodyweight = false }: {
  selected: readonly string[];
  onApply: (values: string[], location?: 'home' | 'gym') => void;
  onClose: () => void;
  locationTabsOnly?: boolean;
  initialLocation?: 'home' | 'gym';
  filterHeader?: React.ReactNode;
  onClearFilters?: () => void;
  /** Parent owns presentation and closes the embedded step after Apply. */
  embedded?: boolean;
  alwaysIncludeBodyweight?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = light
    ? { outer: '#E3E8EE', bg: '#F3F5F7', group: '#FFFFFF', pill: '#E4EAF0', text: '#18212C', muted: '#5D6977', border: '#BCC7D2', accent: '#7D5900', offTrack: '#CAD2DA' }
    : { outer: '#080A0D', bg: '#263341', group: '#18212C', pill: '#1C2834', text: '#FFFFFF', muted: '#C1CBD6', border: '#526171', accent: '#FFD334', offTrack: '#586575' };
  const [filter, setFilter] = useState<EquipmentFilter>(initialLocation ?? 'gym');
  const [locationSelection, setLocationSelection] = useState<'home' | 'gym' | undefined>(initialLocation);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<string[]>(() => [...new Set([...selected, ...(alwaysIncludeBodyweight ? ['Bodyweight'] : [])])]);
  const options = useMemo(() => [...new Map([...GYM_EQUIPMENT_GROUPS, ...HOME_EQUIPMENT_GROUPS]
    .flatMap(group => group.items).filter(item => item.supported).map(item => [item.id, item])).values()], []);
  const supportedIds = useMemo(() => new Set(options.map(item => item.id)), [options]);
  const effectiveDraft = alwaysIncludeBodyweight ? [...new Set([...draft, 'Bodyweight'])] : draft;
  const selectedCount = new Set(effectiveDraft.filter(id => supportedIds.has(id))).size;
  const normalizedQuery = searchKey(query);
  const groups = (filter === 'home' ? HOME_EQUIPMENT_GROUPS : GYM_EQUIPMENT_GROUPS)
    .map(group => ({ ...group, items: group.items.filter(item => item.supported
      && (filter !== 'bodyweight' || item.id === 'Bodyweight')
      && (!normalizedQuery || searchKey(item.label).includes(normalizedQuery) || searchKey(item.id).includes(normalizedQuery))) }))
    .filter(group => group.items.length > 0);
  const visibleCount = groups.reduce((count, group) => count + group.items.length, 0);
  const filters: { id: EquipmentFilter; label: string }[] = [
    { id: 'gym', label: locationTabsOnly ? 'Gym' : 'Commercial Gym' }, { id: 'home', label: locationTabsOnly ? 'Home' : 'Home Gym' },
    ...(!locationTabsOnly && supportedIds.has('Bodyweight') ? [{ id: 'bodyweight' as const, label: 'Bodyweight' }] : []),
  ];
  const allSelected = (items: readonly EquipmentOption[]) => items.length > 0 && items.every(item => effectiveDraft.includes(item.id));
  const setItem = (item: EquipmentOption, checked: boolean) => {
    if (!item.supported || alwaysIncludeBodyweight && item.id === 'Bodyweight') return;
    setDraft(current => checked ? [...new Set([...current, item.id])] : current.filter(value => value !== item.id));
  };
  const toggleGroup = (items: readonly EquipmentOption[]) => {
    // Groups already contain only supported items in the current filter/search.
    // Preserve selected equipment that is outside those visible search results.
    const visibleIds = new Set(items.filter(item => item.supported && (!alwaysIncludeBodyweight || item.id !== 'Bodyweight')).map(item => item.id));
    if (!visibleIds.size) return;
    setDraft(current => [...visibleIds].every(id => current.includes(id))
      ? current.filter(id => !visibleIds.has(id))
      : [...new Set([...current, ...visibleIds])]);
  };
  const finish = () => {
    onApply([...new Set([...draft.filter(id => supportedIds.has(id)), ...(alwaysIncludeBodyweight ? ['Bodyweight'] : [])])], locationTabsOnly ? locationSelection : undefined);
    if (!embedded) onClose();
  };

  const content = <View style={[s.outer, { backgroundColor: c.outer, paddingTop: embedded ? 0 : insets.top }]}>
      <View style={[s.screen, { backgroundColor: c.bg }]}>
        <View style={s.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={locationTabsOnly ? 'Cancel filter changes' : 'Cancel equipment changes'} onPress={onClose}
            style={[s.headerButton, { backgroundColor: light ? '#E0E6EC' : '#3D4B5A', borderColor: c.border }]}>
            <Ionicons name="close" size={28} color={c.text} />
          </TouchableOpacity>
          <Text accessibilityRole="header" accessibilityLabel={`${locationTabsOnly ? 'Filters' : 'Equipment'}, ${selectedCount} of ${options.length} equipment selected`}
            numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.headerTitle, { color: c.text }]}>{locationTabsOnly ? 'FILTERS' : `EQUIPMENT (${selectedCount})`}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={locationTabsOnly ? 'Apply package filters' : `Apply ${selectedCount} selected equipment choices`} onPress={finish}
            style={[s.headerButton, { backgroundColor: light ? '#E0E6EC' : '#3D4B5A', borderColor: c.border }]}>
            <Ionicons name="checkmark" size={29} color={c.text} />
          </TouchableOpacity>
        </View>

        {filterHeader}
        {onClearFilters && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear all package filters"
          onPress={() => { setDraft(alwaysIncludeBodyweight ? ['Bodyweight'] : []); setLocationSelection(undefined); setFilter('gym'); setQuery(''); onClearFilters(); }} style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: 'center' }}>
          <Text style={[s.groupActionText, { color: c.accent }]}>Clear filters</Text>
        </TouchableOpacity>}

        <View style={[s.search, { backgroundColor: c.group }]}>
          <Ionicons name="search-outline" size={24} color={c.text} />
          <TextInput accessibilityLabel="Search equipment" placeholder="Search for equipment" placeholderTextColor={c.muted}
            value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
            keyboardAppearance={light ? 'light' : 'dark'} style={[s.searchInput, { color: c.text }]} />
          {!!query.length && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear equipment search" onPress={() => setQuery('')} style={s.clearSearch}>
            <Ionicons name="close-circle" size={22} color={c.muted} />
          </TouchableOpacity>}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filters}
          contentContainerStyle={s.filterContent} keyboardShouldPersistTaps="handled" accessibilityRole="tablist">
          {filters.map(item => {
            const checked = locationTabsOnly ? locationSelection === item.id : filter === item.id;
            return <TouchableOpacity key={item.id} accessibilityRole="tab" accessibilityLabel={item.label}
            accessibilityState={{ selected: checked }} onPress={() => {
              setFilter(item.id);
              if (locationTabsOnly && item.id !== 'bodyweight') {
                const nextLocation = item.id === 'home' ? 'home' : 'gym';
                setLocationSelection(previous => previous === nextLocation ? undefined : nextLocation);
              }
            }}
            style={[s.filter, { backgroundColor: checked ? c.group : c.pill, borderColor: checked ? c.border : 'transparent' }]}>
            <Text style={[s.filterText, { color: c.text }]}>{item.label}</Text>
          </TouchableOpacity>; })}
        </ScrollView>

        <ScrollView style={s.scroll} contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 20 }]}
          showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {groups.map(group => {
            const label = groupLabel(group.title);
            const groupSelected = allSelected(group.items);
            const groupCount = group.items.filter(item => effectiveDraft.includes(item.id)).length;
            return <View key={group.title} style={[s.group, { backgroundColor: c.group }]}>
              <View style={s.groupHeader}>
                <Text accessibilityRole="header" style={[s.groupTitle, { color: c.text }]}>{label}</Text>
                {group.items.some(item => !alwaysIncludeBodyweight || item.id !== 'Bodyweight') && <TouchableOpacity accessibilityRole="button"
                  accessibilityLabel={`${groupSelected ? 'Deselect' : 'Select'} all ${normalizedQuery ? 'matching ' : ''}${label.toLowerCase()}`}
                  accessibilityHint={`${groupCount} of ${group.items.length} selected.${normalizedQuery ? ' Only the visible search results in this group will change.' : ''}`}
                  onPress={() => toggleGroup(group.items)} style={s.groupAction}>
                  <Text style={[s.groupActionText, { color: c.accent }]}>{groupSelected ? 'Deselect All' : 'Select All'}</Text>
                </TouchableOpacity>}
              </View>
              {group.items.map(item => {
                const checked = effectiveDraft.includes(item.id);
                const locked = alwaysIncludeBodyweight && item.id === 'Bodyweight';
                return <View key={item.id} style={s.equipmentRow}>
                  <TouchableOpacity accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                    onPress={() => setItem(item, !checked)} disabled={locked} activeOpacity={0.85} style={s.equipmentContent}>
                    <View style={s.thumb}><WorkoutEquipmentImage equipment={item.id} size={72} /></View>
                    <Text style={[s.itemLabel, { color: c.text }]}>{item.label}{locked ? ' · Always included' : ''}</Text>
                  </TouchableOpacity>
                  <Switch accessibilityLabel={locked ? `${item.label}, always included` : item.label} disabled={locked} value={checked} onValueChange={value => setItem(item, value)}
                    trackColor={{ false: c.offTrack, true: '#FFD334' }} thumbColor="#263341"
                    ios_backgroundColor={c.offTrack} hitSlop={8} style={s.switch} />
                </View>;
              })}
            </View>;
          })}
          {!visibleCount && <View style={s.empty}>
            <Text accessibilityRole="header" style={[s.emptyTitle, { color: c.text }]}>No equipment found</Text>
            <Text style={[s.emptyHint, { color: c.muted }]}>Try another search or equipment filter.</Text>
            {!!query.length && <TouchableOpacity accessibilityRole="button" style={s.emptyAction} onPress={() => setQuery('')}>
              <Text style={[s.groupActionText, { color: c.accent }]}>Clear search</Text>
            </TouchableOpacity>}
          </View>}
        </ScrollView>
      </View>
    </View>;
  return embedded ? content : <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onClose}>{content}</Modal>;
}

const s = StyleSheet.create({
  outer: { flex: 1 },
  screen: { flex: 1, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' },
  header: { minHeight: 74, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerButton: { width: 48, height: 48, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  search: { minHeight: 46, marginHorizontal: 10, paddingLeft: 14, paddingRight: 4, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, minHeight: 46, paddingVertical: 10, fontFamily: Typography.fontFamily, fontSize: 17 },
  clearSearch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  filters: { flexGrow: 0, flexShrink: 0, marginTop: 12 },
  filterContent: { paddingHorizontal: 10, paddingBottom: 10, gap: 6 },
  filter: { minHeight: 44, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  filterText: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '700' },
  scroll: { flex: 1 },
  list: { paddingHorizontal: 10, paddingTop: 10 },
  group: { marginBottom: 12, borderRadius: 28, paddingHorizontal: 14, paddingBottom: 8, overflow: 'hidden' },
  groupHeader: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 8 },
  groupTitle: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  groupAction: { minHeight: 44, minWidth: 88, alignItems: 'flex-end', justifyContent: 'center' },
  groupActionText: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700' },
  equipmentRow: { minHeight: 94, flexDirection: 'row', alignItems: 'center', gap: 8 },
  equipmentContent: { flex: 1, minHeight: 94, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  thumb: { width: 72, height: 72, flexShrink: 0, borderRadius: 11, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  itemLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 17, lineHeight: 23, fontWeight: '600' },
  switch: { flexShrink: 0, alignSelf: 'center' },
  empty: { paddingHorizontal: 20, paddingVertical: 40, alignItems: 'center', gap: 10 },
  emptyTitle: { fontFamily: Typography.fontFamily, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  emptyHint: { fontFamily: Typography.fontFamily, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  emptyAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
});
