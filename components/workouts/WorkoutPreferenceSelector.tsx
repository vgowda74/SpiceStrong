import { Typography } from '@/src/theme/typography';
import React, { useMemo, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/theme/AppTheme';
import { MovementAvoidanceGraphic } from './MovementAvoidanceGraphic';

export type WorkoutPreferenceOption = {
  id: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

export type WorkoutPreferenceSelectorProps = {
  title: string;
  options: readonly WorkoutPreferenceOption[];
  selected: readonly string[];
  minimumSelected?: number;
  onApply: (ids: string[]) => void;
  onClose: () => void;
  description?: string;
};

/** Mount only while open. Done applies once; the parent applies and dismisses.
 * Back/native dismissal calls onClose and never applies the local draft. */
export function WorkoutPreferenceSelector({ title, options, selected, minimumSelected = 0, onApply, onClose, description }: WorkoutPreferenceSelectorProps) {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const colors = light
    ? { background: '#FFFFFF', text: '#172334', muted: '#65758A', border: '#E0E7EF', accent: '#1664D9', selected: '#F0F5FD' }
    : { background: '#0F0F0F', text: '#F8F1E8', muted: '#C5B5A5', border: '#49382D', accent: '#E8A87C', selected: '#231D18' };
  const choices = useMemo(() => {
    const seen = new Set<string>();
    return options.filter(option => { if (seen.has(option.id)) return false; seen.add(option.id); return true; });
  }, [options]);
  const [draft, setDraft] = useState<string[]>(() => choices.filter(option => selected.includes(option.id)).map(option => option.id));
  const submitted = useRef(false);
  // Count only real choices; unknown/stale IDs never inflate the selection count
  // or get passed back to the parent when Done is pressed.
  const actualSelected = choices.filter(option => draft.includes(option.id)).map(option => option.id);
  const minimum = Number.isFinite(minimumSelected) ? Math.max(0, Math.floor(minimumSelected)) : 0;
  const canApply = actualSelected.length >= minimum;
  const toggle = (option: WorkoutPreferenceOption) => {
    if (option.disabled) return;
    setDraft(current => {
      const known = choices.filter(choice => current.includes(choice.id)).map(choice => choice.id);
      if (known.includes(option.id)) return known.length <= minimum ? known : known.filter(id => id !== option.id);
      return [...known, option.id];
    });
  };
  const apply = () => {
    if (!canApply || submitted.current) return;
    submitted.current = true;
    try { onApply([...actualSelected]); }
    catch (error) { submitted.current = false; throw error; }
  };

  return <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onClose}>
    <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[s.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[s.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Back from ${title}; discard changes`} onPress={onClose} style={s.back}>
          <Ionicons name="arrow-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text accessibilityRole="header" style={[s.title, { color: colors.text }]}>{title}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Done; apply ${actualSelected.length} selected choices`}
          accessibilityState={{ disabled: !canApply }} disabled={!canApply} onPress={apply} style={[s.done, !canApply && s.disabled]}>
          <Text style={[s.doneText, { color: colors.accent }]}>Done</Text>
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
        {!!description && <Text style={[s.description, { color: colors.muted }]}>{description}</Text>}
        <Text accessibilityLiveRegion="polite" style={[s.summary, { color: colors.muted }]}>
          {actualSelected.length} of {choices.length} selected{minimum > 0 ? ` · Choose at least ${minimum}` : ''}
        </Text>
        {choices.map(option => {
          const checked = actualSelected.includes(option.id);
          const minimumLocked = checked && actualSelected.length <= minimum;
          const disabled = !!option.disabled || minimumLocked;
          return <TouchableOpacity key={option.id} accessible accessibilityRole="checkbox"
            accessibilityLabel={`${option.label}${option.description ? `. ${option.description}` : ''}`}
            accessibilityHint={option.disabled ? 'Not available.' : minimumLocked ? 'Select another choice before removing this selection.' : undefined}
            accessibilityState={{ checked, disabled }} disabled={disabled} onPress={() => toggle(option)} activeOpacity={0.7}
            style={[s.option, { borderBottomColor: colors.border, backgroundColor: checked ? colors.selected : colors.background }, option.disabled && s.disabled]}>
            <MovementAvoidanceGraphic id={option.id} color={colors.accent} background={colors.selected} />
            <View style={s.optionText}>
              <Text style={[s.label, { color: colors.text }]}>{option.label}</Text>
              {!!option.description && <Text style={[s.optionDescription, { color: colors.muted }]}>{option.description}</Text>}
            </View>
            <Ionicons accessible={false} name={checked ? 'checkbox' : 'square-outline'} size={27} color={checked ? colors.accent : colors.muted} />
          </TouchableOpacity>;
        })}
        {!choices.length && <Text style={[s.description, { color: colors.muted }]}>No choices are available yet.</Text>}
        {!canApply && <Text accessibilityLiveRegion="polite" style={[s.requirement, { color: colors.accent }]}>Select at least {minimum} {minimum === 1 ? 'choice' : 'choices'} to continue.</Text>}
      </ScrollView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Typography.fontFamily, flex: 1, minWidth: 0, fontSize: 21, lineHeight: 28, fontWeight: '700' },
  done: { minWidth: 60, minHeight: 44, paddingHorizontal: 8, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 23, fontWeight: '700' },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 12, paddingTop: 20 },
  description: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 23, marginBottom: 16 },
  summary: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 20, marginBottom: 12 },
  option: { minHeight: 64, paddingHorizontal: 12, paddingVertical: 16, flexDirection: 'row', gap: 16, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  optionText: { flex: 1, minWidth: 0, gap: 5 },
  label: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 24, fontWeight: '600' },
  optionDescription: { fontFamily: Typography.fontFamily, fontSize: 13, lineHeight: 20 },
  disabled: { opacity: 0.45 },
  requirement: { fontFamily: Typography.fontFamily, marginTop: 18, fontSize: 13, lineHeight: 20 },
});
