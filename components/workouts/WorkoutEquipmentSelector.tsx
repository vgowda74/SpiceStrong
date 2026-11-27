import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Typography } from '@/src/theme/typography';
import { useAppTheme } from '@/src/theme/AppTheme';
import { GYM_EQUIPMENT_GROUPS, HOME_EQUIPMENT_GROUPS, type EquipmentGroup, type EquipmentOption } from '@/src/workouts/equipmentCatalog';
import { MOVEKIT_VIDEO_BACKGROUND } from '@/src/workouts/moveKitMedia';
import { WorkoutEquipmentIllustration } from './WorkoutEquipmentIllustration';

type Level = 'summary' | 'home' | 'gym';

export function WorkoutEquipmentSelector({ selected, onApply, onClose }: {
  selected: readonly string[];
  onApply: (values: string[]) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const c = light
    ? { bg: '#FFFFFF', text: '#131923', muted: '#6B7280', border: '#D8DCE4', row: '#F1F2F5', selected: '#050505', accent: '#159956', thumb: '#E4E8EF', disabled: '#9AA1AB' }
    : { bg: '#0F0F0F', text: '#F8F1E8', muted: '#C5B5A5', border: '#49382D', row: '#231D18', selected: '#050505', accent: '#67C98F', thumb: '#332C25', disabled: '#746C65' };
  const [level, setLevel] = useState<Level>('summary');
  const [draft, setDraft] = useState<string[]>(() => [...selected]);
  const groups: readonly EquipmentGroup[] = level === 'home' ? HOME_EQUIPMENT_GROUPS : GYM_EQUIPMENT_GROUPS;
  const title = level === 'home' ? 'Home Equipment' : 'Gym Equipment';
  const options = useMemo(() => [...HOME_EQUIPMENT_GROUPS, ...GYM_EQUIPMENT_GROUPS].flatMap(group => group.items), []);
  const selectableCount = groups.flatMap(group => group.items).filter(item => item.supported).length;
  const count = (items: readonly EquipmentOption[]) => items.reduce((total, item) => total + (item.supported && draft.includes(item.id) ? 1 : 0), 0);
  const homeItems = HOME_EQUIPMENT_GROUPS.flatMap(group => group.items);
  const gymItems = GYM_EQUIPMENT_GROUPS.flatMap(group => group.items);

  const toggle = (item: EquipmentOption) => {
    if (!item.supported) return;
    setDraft(current => current.includes(item.id) ? current.filter(value => value !== item.id) : [...current, item.id]);
  };
  const selectAll = () => {
    const enabled = groups.flatMap(group => group.items).filter(item => item.supported).map(item => item.id);
    const allSelected = enabled.length > 0 && enabled.every(id => draft.includes(id));
    setDraft(current => allSelected
      ? current.filter(id => !enabled.includes(id))
      : [...new Set([...current, ...enabled])]);
  };
  const finish = () => {
    // Persist only equipment represented by the purchased exercise catalog.
    const supported = new Set(options.filter(item => item.supported).map(item => item.id));
    onApply([...new Set(draft.filter(id => supported.has(id)))]);
  };
  const back = () => level === 'summary' ? onClose() : setLevel('summary');

  return <>
  <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={back}>
    <View style={[s.screen, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      {level === 'summary' ? <>
        <View style={s.summaryHeader}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close equipment selector" onPress={onClose} style={[s.back, { backgroundColor: c.row }]}>
            <Ionicons name="arrow-back" size={26} color={c.text} />
          </TouchableOpacity>
          <Text accessibilityRole="header" style={[s.summaryTitle, { color: c.text }]}>Equipment</Text>
        </View>
        <View style={s.summaryRows}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Home Equipment, ${count(homeItems)} of ${homeItems.length} selected`} onPress={() => setLevel('home')} style={[s.summaryRow, { borderBottomColor: c.border }]}>
            <Text style={[s.summaryLabel, { color: c.text }]}>Home Equipment</Text>
            <Text style={[s.count, { color: c.text }]}>{count(homeItems)} of {homeItems.length}</Text>
            <Ionicons name="chevron-forward" size={20} color={c.text} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Gym Equipment, ${count(gymItems)} of ${gymItems.length} selected`} onPress={() => setLevel('gym')} style={[s.summaryRow, { borderBottomColor: c.border }]}>
            <Text style={[s.summaryLabel, { color: c.text }]}>Gym Equipment</Text>
            <Text style={[s.count, { color: c.text }]}>{count(gymItems)} of {gymItems.length}</Text>
            <Ionicons name="chevron-forward" size={20} color={c.text} />
          </TouchableOpacity>
        </View>
        <Text style={[s.summaryHint, { color: c.muted }]}>Choose the equipment available to you. Every option is used by the MoveKit exercise library.</Text>
        <View style={[s.footer, { paddingBottom: insets.bottom + 12, backgroundColor: c.bg }]}>
          <TouchableOpacity accessibilityRole="button" onPress={finish} style={[s.doneButton, { backgroundColor: c.selected }]}>
            <Text style={s.doneText}>Done</Text>
          </TouchableOpacity>
        </View>
      </> : <>
        <View style={s.detailHeader}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to equipment" onPress={back} style={[s.back, { backgroundColor: c.row }]}>
            <Ionicons name="arrow-back" size={26} color={c.text} />
          </TouchableOpacity>
          <Text accessibilityRole="header" numberOfLines={1} style={[s.detailTitle, { color: c.text }]}>{title}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Select all supported equipment" accessibilityState={{ disabled: !selectableCount }} disabled={!selectableCount} onPress={selectAll} style={[s.selectAll, !selectableCount && s.unavailable]}>
            <Text style={[s.selectAllText, { color: c.accent }]}>Select All</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 96 }]}>
          {groups.map(group => <View key={group.title} style={s.group}>
            <Text style={[s.groupTitle, { color: c.muted }]}>{group.title}</Text>
            {group.items.map(item => {
              const checked = item.supported && draft.includes(item.id);
              return <TouchableOpacity key={item.id} accessibilityRole="checkbox" accessibilityLabel={`${item.label}${item.supported ? '' : ', coming later'}`}
                accessibilityState={{ checked, disabled: !item.supported }} disabled={!item.supported} onPress={() => toggle(item)} activeOpacity={0.85}
                style={[s.equipmentRow, { backgroundColor: checked ? c.selected : c.row, borderColor: checked ? c.selected : c.row }, !item.supported && s.unavailable]}>
                <View style={[s.thumb, { backgroundColor: MOVEKIT_VIDEO_BACKGROUND }]}>
                  <WorkoutEquipmentIllustration equipment={item.id} size={62} />
                  {!item.supported && <View style={s.photoDimmer} />}
                </View>
                <Text numberOfLines={2} style={[s.itemLabel, { color: checked ? '#FFFFFF' : item.supported ? c.text : c.disabled }]}>{item.label}</Text>
                {!item.supported && <Text style={[s.later, { color: c.disabled }]}>Coming later</Text>}
                {checked && <View style={s.checkedCircle}><Ionicons name="checkmark" size={17} color="#111111" /></View>}
              </TouchableOpacity>;
            })}
          </View>)}
        </ScrollView>
        <View style={[s.footer, { paddingBottom: insets.bottom + 12, backgroundColor: c.bg }]}>
          <TouchableOpacity accessibilityRole="button" onPress={() => setLevel('summary')} style={[s.doneButton, { backgroundColor: c.selected }]}>
            <Text style={s.doneText}>Back to Equipment</Text>
          </TouchableOpacity>
        </View>
      </>}
    </View>
  </Modal>
  </>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  summaryHeader: { minHeight: 142, paddingHorizontal: 22, paddingTop: 12, justifyContent: 'flex-start' },
  back: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: '#F2F3F6' },
  summaryTitle: { fontFamily: Typography.fontFamily, fontSize: 34, lineHeight: 42, fontWeight: '800', marginTop: 28 },
  summaryRows: { marginHorizontal: 22 },
  summaryRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  summaryLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '700' },
  count: { fontFamily: Typography.fontFamily, fontSize: 16 },
  summaryHint: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, marginHorizontal: 24, marginTop: 18 },
  detailHeader: { minHeight: 62, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  detailTitle: { flex: 1, textAlign: 'center', fontFamily: Typography.fontFamily, fontSize: 19, fontWeight: '700' },
  selectAll: { minWidth: 92, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  selectAllText: { fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '700' },
  list: { paddingHorizontal: 18, paddingTop: 26 },
  group: { marginBottom: 30 },
  groupTitle: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, marginBottom: 13, textTransform: 'uppercase' },
  equipmentRow: { minHeight: 78, borderRadius: 19, borderWidth: 1, padding: 6, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 15 },
  thumb: { width: 62, height: 62, borderRadius: 15, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photoDimmer: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(230,233,238,0.42)' },
  itemLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  later: { fontFamily: Typography.fontFamily, fontSize: 11, marginRight: 5 },
  unavailable: { opacity: 0.72 },
  checkedCircle: { width: 27, height: 27, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16, paddingTop: 10, backgroundColor: 'rgba(255,255,255,0.96)' },
  doneButton: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  doneText: { color: '#FFFFFF', fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '800' },
});
