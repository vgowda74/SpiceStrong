import { Typography } from '@/src/theme/typography';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image, type ImageProps } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';

type CardDetails = {
  illustrated?: boolean;
  name: string; image?: ImageProps['source']; emoji: string; calories: number; proteinG: number; carbsG: number; fatG: number;
  portion: string;
};
type TrackerActions = {
  generating: boolean; pending: boolean; consumed: boolean; onToggleConsumed: () => void;
  onOpen: () => void; onEdit: () => void; onRemove: () => void; onCopy: () => void;
};
type RecentFoodAction = { onAdd: () => void; adding: boolean; disabled: boolean };

export function LoggedMealCard(props: CardDetails & (TrackerActions | RecentFoodAction)) {
  const { name, image, emoji, illustrated, calories, proteinG, carbsG, fatG, portion } = props;
  const tracker = 'onOpen' in props ? props : null;
  const recent = 'onAdd' in props ? props : null;
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#19191D' : '#F8F1E8';
  const secondary = light ? '#626873' : '#D8C8B8';
  const accent = light ? '#1664D9' : '#E8A87C';
  return <View style={[styles.card, { backgroundColor: light ? '#FFFFFF' : '#1D1814', borderColor: light ? '#E4E6EB' : '#44352B' }]}>
    <View style={styles.photo}>
      {image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[styles.fallback, { backgroundColor: light ? '#EEF1F5' : '#352C25' }]}><Text style={{ fontFamily: Typography.fontFamily, fontSize: 42 }}>{emoji || '🍽️'}</Text></View>}
      {illustrated && image && <Text style={{ fontFamily: Typography.fontFamily, position: 'absolute', bottom: 56, left: 6, right: 6, textAlign: 'center', color: '#FFFFFF', backgroundColor: '#172334CC', borderRadius: 6, paddingVertical: 4, fontSize: 10 }}>AI illustration</Text>}
      {tracker && <>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${name}`} onPress={tracker.onOpen} disabled={tracker.generating} style={StyleSheet.absoluteFill} />
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit nutrition for ${name}`} onPress={tracker.onEdit} style={[styles.photoAction, { top: 8, backgroundColor: light ? '#1664D9' : '#9E3B22' }]}>
          <Ionicons name="create-outline" size={18} color="#FFFFFF" /><Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Copy ${name}`} onPress={tracker.onCopy}
          style={[styles.photoAction, { bottom: 8, backgroundColor: light ? '#1664D9' : '#9E3B22' }]}>
          <Ionicons name="copy-outline" size={18} color="#FFF" />
          <Text style={{ fontFamily: Typography.fontFamily, color: '#FFF', fontSize: 13, fontWeight: '700' }}>Copy</Text>
        </TouchableOpacity>
      </>}
    </View>
    <View style={styles.details}>
      <View style={styles.heading}>
        <Text accessibilityRole={tracker ? 'button' : undefined} onPress={tracker && !tracker.generating ? tracker.onOpen : undefined}
          style={[styles.title, { color: ink, flex: 1 }]} numberOfLines={1}>{name}</Text>
        {tracker && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${name}`} onPress={tracker.onRemove} style={styles.iconButton}>
          <Ionicons name="close" size={18} color={secondary} />
        </TouchableOpacity>}
      </View>
      <View style={styles.portionCalories}>
        <Text numberOfLines={1} style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: Typography.caption, lineHeight: 17, flex: 1 }}>{portion}</Text>
        <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: Typography.body, fontWeight: '700' }}>{Math.round(calories).toLocaleString()} <Text style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: Typography.caption, fontWeight: '500' }}>kcal</Text></Text>
      </View>
      <View style={styles.macros}>
        {[
          { label: 'P', name: 'Protein', value: proteinG, color: light ? '#A93250' : '#FF9AAF', background: light ? '#FCECF0' : '#45232D' },
          { label: 'C', name: 'Carbs', value: carbsG, color: light ? '#866014' : '#F1C676', background: light ? '#FBF2DE' : '#3D311C' },
          { label: 'F', name: 'Fat', value: fatG, color: light ? '#285E9B' : '#9FC8FF', background: light ? '#EAF2FC' : '#20344D' },
        ].map(macro => <Text key={macro.label} accessibilityLabel={`${macro.name}: ${Math.round(macro.value)} grams`}
          style={{ fontFamily: Typography.fontFamily, color: macro.color, backgroundColor: macro.background, fontSize: Typography.label, fontWeight: '700', lineHeight: 18, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7, overflow: 'hidden' }}>{Math.round(macro.value)}g {macro.label}</Text>)}
      </View>
      <View style={styles.actions}>
        {recent && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Add ${name}`} disabled={recent.disabled}
          onPress={recent.onAdd} style={[styles.status, { backgroundColor: light ? '#1664D9' : '#9E3B22', opacity: recent.disabled && !recent.adding ? 0.5 : 1 }]}>
          {recent.adding ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="add" size={18} color="#FFFFFF" />}
          <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, fontWeight: '700' }}>{recent.adding ? 'Adding…' : 'Add'}</Text>
        </TouchableOpacity>}
        {tracker && <>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${name}: ${tracker.consumed ? 'Consumed. Mark planned' : 'Planned. Mark consumed'}`} accessibilityState={{ selected: tracker.consumed }} onPress={tracker.onToggleConsumed} style={[styles.status, { backgroundColor: tracker.consumed ? '#256B43' : light ? '#1664D9' : '#9E3B22' }]}>
            <Ionicons name={tracker.consumed ? 'checkmark-circle' : 'ellipse-outline'} size={16} color="#FFFFFF" />
            <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, fontWeight: '700' }}>{tracker.consumed ? 'Consumed' : 'Planned'}</Text>
          </TouchableOpacity>
          {tracker.generating ? <ActivityIndicator color={accent} size="small" accessibilityLabel="Generating recipe" /> : tracker.pending ? <Text style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: 11, flex: 1 }}>Tap to generate</Text> : null}
        </>}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { width: '100%', flexDirection: 'row', borderRadius: 16, borderWidth: 1, overflow: 'hidden', marginBottom: 8, minHeight: 128 },
  photo: { width: '40%', alignSelf: 'stretch' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  details: { flex: 1, minWidth: 0, padding: 8, gap: 2 },
  heading: { flexDirection: 'row', alignItems: 'center' },
  portionCalories: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 },
  title: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 19, fontWeight: '700' },
  iconButton: { width: 40, height: 40, marginTop: -8, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  photoAction: { position: 'absolute', left: 8, minHeight: 44, borderRadius: 22, paddingHorizontal: 12, flexDirection: 'row', gap: 5, alignItems: 'center' },
  status: { minHeight: 44, borderRadius: 22, paddingHorizontal: 10, flexDirection: 'row', gap: 5, alignItems: 'center' },
});
