import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Typography } from '@/src/theme/typography';
import { useAppTheme } from '@/src/theme/AppTheme';
import { GYM_EQUIPMENT_GROUPS, HOME_EQUIPMENT_GROUPS, type EquipmentGroup, type EquipmentOption } from '@/src/workouts/equipmentCatalog';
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
    ? { bg: '#F3F5F7', group: '#FFFFFF', text: '#18212C', muted: '#5D6977', border: '#D9DFE5', accent: '#7D5900', offTrack: '#CAD2DA', disabled: '#8C98A4' }
    : { bg: '#263341', group: '#18212C', text: '#FFFFFF', muted: '#C1CBD6', border: '#354351', accent: '#FFD334', offTrack: '#586575', disabled: '#83909E' };
  const [level, setLevel] = useState<Level>('summary');
  const [draft, setDraft] = useState<string[]>(() => [...selected]);
  const groups: readonly EquipmentGroup[] = level === 'home' ? HOME_EQUIPMENT_GROUPS : GYM_EQUIPMENT_GROUPS;
  const title = level === 'home' ? 'Home Equipment' : 'Gym Equipment';
  const options = useMemo(() => [...HOME_EQUIPMENT_GROUPS, ...GYM_EQUIPMENT_GROUPS].flatMap(group => group.items), []);
  const selectableCount = groups.flatMap(group => group.items).filter(item => item.supported).length;
  const count = (items: readonly EquipmentOption[]) => items.reduce((total, item) => total + (item.supported && draft.includes(item.id) ? 1 : 0), 0);
  const allSelected = (items: readonly EquipmentOption[]) => {
    const supported = items.filter(item => item.supported);
    return supported.length > 0 && supported.every(item => draft.includes(item.id));
  };
  const homeItems = HOME_EQUIPMENT_GROUPS.flatMap(group => group.items);
  const gymItems = GYM_EQUIPMENT_GROUPS.flatMap(group => group.items);
  const visibleItems = groups.flatMap(group => group.items);

  const setItem = (item: EquipmentOption, checked: boolean) => {
    if (!item.supported) return;
    setDraft(current => checked ? [...new Set([...current, item.id])] : current.filter(value => value !== item.id));
  };
  const toggleGroup = (items: readonly EquipmentOption[]) => {
    const enabled = [...new Set(items.filter(item => item.supported).map(item => item.id))];
    if (!enabled.length) return;
    setDraft(current => enabled.every(id => current.includes(id))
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
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close equipment selector" onPress={onClose} style={[s.back, { backgroundColor: c.group }]}>
            <Ionicons name="arrow-back" size={26} color={c.text} />
          </TouchableOpacity>
          <Text accessibilityRole="header" style={[s.summaryTitle, { color: c.text }]}>Equipment</Text>
        </View>
        <View style={[s.summaryRows, { backgroundColor: c.group }]}>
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
          <TouchableOpacity accessibilityRole="button" onPress={finish} style={s.doneButton}>
            <Text style={s.doneText}>Done</Text>
          </TouchableOpacity>
        </View>
      </> : <>
        <View style={s.detailHeader}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to equipment" onPress={back} style={[s.back, { backgroundColor: c.group }]}>
            <Ionicons name="arrow-back" size={26} color={c.text} />
          </TouchableOpacity>
          <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.detailTitle, { color: c.text }]}>{title}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${allSelected(visibleItems) ? 'Deselect' : 'Select'} all ${title.toLowerCase()}`}
            accessibilityState={{ disabled: !selectableCount }} disabled={!selectableCount} onPress={() => toggleGroup(visibleItems)} style={[s.selectAll, !selectableCount && s.unavailable]}>
            <Text style={[s.selectAllText, { color: c.accent }]}>{allSelected(visibleItems) ? 'Deselect All' : 'Select All'}</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 96 }]}>
          {groups.map(group => {
            const supportedCount = group.items.filter(item => item.supported).length;
            const groupSelected = allSelected(group.items);
            return <View key={group.title} style={[s.group, { backgroundColor: c.group }]}>
            <View style={s.groupHeader}>
              <Text accessibilityRole="header" style={[s.groupTitle, { color: c.muted }]}>{group.title}</Text>
              <TouchableOpacity accessibilityRole="button" disabled={!supportedCount}
                accessibilityLabel={`${groupSelected ? 'Deselect' : 'Select'} all ${group.title.toLowerCase()}`}
                accessibilityHint={`${count(group.items)} of ${supportedCount} selected`}
                accessibilityState={{ disabled: !supportedCount }} onPress={() => toggleGroup(group.items)}
                style={[s.groupAction, !supportedCount && s.unavailable]}>
                <Text style={[s.groupActionText, { color: c.accent }]}>{groupSelected ? 'Deselect All' : 'Select All'}</Text>
              </TouchableOpacity>
            </View>
            {group.items.map((item, index) => {
              const checked = item.supported && draft.includes(item.id);
              return <View key={item.id} style={[s.equipmentRow,
                { borderBottomColor: c.border, borderBottomWidth: index === group.items.length - 1 ? 0 : StyleSheet.hairlineWidth },
                !item.supported && s.unavailable]}>
                <TouchableOpacity accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                  disabled={!item.supported} onPress={() => setItem(item, !checked)} activeOpacity={0.85} style={s.equipmentContent}>
                  <View style={s.thumb}><WorkoutEquipmentIllustration equipment={item.id} size={72} /></View>
                  <Text style={[s.itemLabel, { color: item.supported ? c.text : c.disabled }]}>{item.label}</Text>
                </TouchableOpacity>
                <Switch accessibilityLabel={item.label} value={checked} disabled={!item.supported}
                  onValueChange={value => setItem(item, value)} trackColor={{ false: c.offTrack, true: '#FFD334' }}
                  thumbColor="#263341" ios_backgroundColor={c.offTrack} hitSlop={8} style={s.switch} />
              </View>;
            })}
          </View>;
          })}
        </ScrollView>
        <View style={[s.footer, { paddingBottom: insets.bottom + 12, backgroundColor: c.bg }]}>
          <TouchableOpacity accessibilityRole="button" onPress={() => setLevel('summary')} style={s.doneButton}>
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
  summaryRows: { marginHorizontal: 22, paddingHorizontal: 16, borderRadius: 20, overflow: 'hidden' },
  summaryRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  summaryLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 17, fontWeight: '700' },
  count: { fontFamily: Typography.fontFamily, fontSize: 16 },
  summaryHint: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 19, marginHorizontal: 24, marginTop: 18 },
  detailHeader: { minHeight: 68, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailTitle: { flex: 1, textAlign: 'center', fontFamily: Typography.fontFamily, fontSize: 19, fontWeight: '700' },
  selectAll: { minWidth: 100, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  selectAllText: { fontFamily: Typography.fontFamily, fontSize: 14, fontWeight: '700' },
  list: { paddingHorizontal: 16, paddingTop: 18 },
  group: { marginBottom: 18, borderRadius: 20, paddingHorizontal: 12, paddingBottom: 2, overflow: 'hidden' },
  groupHeader: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10 },
  groupTitle: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, fontWeight: '700', textTransform: 'uppercase' },
  groupAction: { minHeight: 44, minWidth: 90, alignItems: 'flex-end', justifyContent: 'center' },
  groupActionText: { fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '700' },
  equipmentRow: { minHeight: 96, flexDirection: 'row', alignItems: 'center', gap: 10 },
  equipmentContent: { flex: 1, minHeight: 96, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  thumb: { width: 76, height: 76, flexShrink: 0, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  itemLabel: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  switch: { flexShrink: 0 },
  unavailable: { opacity: 0.72 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16, paddingTop: 10, backgroundColor: 'rgba(255,255,255,0.96)' },
  doneButton: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFD334' },
  doneText: { color: '#18212C', fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '800' },
});
