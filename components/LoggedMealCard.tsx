import { Typography } from '@/src/theme/typography';
import { cardDepth } from '@/src/theme/cardDepth';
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
  onOpen: () => void; onEdit: () => void; onRemove: () => void;
};
type RecentFoodAction = { onAdd: () => void; onHide?: () => void; onPin?: () => void; pinned?: boolean; adding: boolean; disabled: boolean; compactRecent?: boolean };

export function LoggedMealCard(props: CardDetails & (TrackerActions | RecentFoodAction)) {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const { name, image, emoji, illustrated, calories, proteinG, carbsG, fatG, portion } = props;
  const tracker = 'onOpen' in props ? props : null;
  const recent = 'onAdd' in props ? props : null;
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#19191D' : '#F8F1E8';
  const secondary = light ? '#626873' : '#D8C8B8';
  const accent = light ? '#1664D9' : '#E8A87C';
  const contents = <><View style={styles.photo}>
      {image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[styles.fallback, { backgroundColor: light ? '#EEF1F5' : '#352C25' }]}><Text style={{ fontFamily: Typography.fontFamily, fontSize: 42 }}>{emoji || '🍽️'}</Text></View>}
      {illustrated && image && <Text style={{ fontFamily: Typography.fontFamily, position: 'absolute', top: 8, left: 6, right: 6, textAlign: 'center', color: '#FFFFFF', backgroundColor: '#172334CC', borderRadius: 6, paddingVertical: 4, fontSize: 10 }}>AI illustration</Text>}
      {recent && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Add ${name}`} disabled={recent.disabled}
        onPress={recent.onAdd} style={[styles.photoAdd, { backgroundColor: light ? '#1664D9' : '#9E3B22', opacity: recent.disabled && !recent.adding ? 0.5 : 1 }]}>
        {recent.adding ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="add" size={19} color="#FFFFFF" />}
        <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, fontWeight: '700' }}>{recent.adding ? 'Adding…' : 'Add'}</Text>
      </TouchableOpacity>}
    </View>
    <View style={[styles.details, recent?.compactRecent && styles.compactRecentDetails]}>
      <View style={styles.heading}>
        <Text style={[styles.title, recent?.compactRecent && styles.compactTitle, { color: ink, flex: 1 }, tracker && { paddingRight: 28 }]} numberOfLines={recent?.compactRecent ? 1 : 2}>{name}</Text>
      </View>
      <Text numberOfLines={1} style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: Typography.caption, lineHeight: 16 }}>{portion}</Text>
      <Text style={{ fontFamily: Typography.fontFamily, color: ink, fontSize: recent?.compactRecent ? Typography.body : Typography.sectionTitle, fontWeight: '700' }}>{Math.round(calories).toLocaleString()} <Text style={{ fontFamily: Typography.fontFamily, color: secondary, fontSize: Typography.caption, fontWeight: '500' }}>kcal</Text></Text>
      <View style={styles.macros}>
        {[
          { label: 'P', name: 'Protein', value: proteinG, color: light ? '#A93250' : '#FF9AAF', background: light ? '#FCECF0' : '#45232D' },
          { label: 'C', name: 'Carbs', value: carbsG, color: light ? '#866014' : '#F1C676', background: light ? '#FBF2DE' : '#3D311C' },
          { label: 'F', name: 'Fat', value: fatG, color: light ? '#285E9B' : '#9FC8FF', background: light ? '#EAF2FC' : '#20344D' },
        ].map(macro => <Text key={macro.label} accessibilityLabel={`${macro.name}: ${Math.round(macro.value)} grams`}
          style={{ fontFamily: Typography.fontFamily, color: macro.color, backgroundColor: macro.background, fontSize: Typography.label, fontWeight: '700', lineHeight: 20, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' }}>{Math.round(macro.value)}g {macro.label}</Text>)}
      </View>
      <View style={styles.actions}>
        {recent?.onPin && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${recent.pinned ? 'Unpin' : 'Pin'} ${name} ${recent.pinned ? 'from' : 'to'} usual foods`} accessibilityState={{ selected: !!recent.pinned }} onPress={recent.onPin} style={[styles.pinRecentButton, { backgroundColor: light ? '#F4F6F9' : '#352C25' }]}>
          <Ionicons name={recent.pinned ? 'star' : 'star-outline'} size={17} color={recent.pinned ? '#F2B84B' : secondary} />
          <Text style={{ fontFamily: Typography.fontFamily, color: recent.pinned ? '#F2B84B' : secondary, fontSize: 11, fontWeight: '700' }}>{recent.pinned ? 'Usual' : 'Pin'}</Text>
        </TouchableOpacity>}
        {recent?.onHide && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${name} from Recent Foods`} onPress={recent.onHide} style={[styles.hideRecentButton, { backgroundColor: light ? '#F4F6F9' : '#352C25' }]}>
          <Ionicons name="close" size={19} color={secondary} />
        </TouchableOpacity>}
        {tracker?.generating && <ActivityIndicator color={accent} size="small" accessibilityLabel="Generating recipe" />}
      </View>
    </View>
  </>;
  return <View style={[styles.card, recent?.compactRecent && styles.compactRecentCard, { backgroundColor: light ? '#FFFFFF' : '#1D1814', borderColor: light ? '#E4E6EB' : '#44352B' }, tracker && cardDepth(theme, selectedCardStyle)]}>
    {tracker ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${name}. ${Math.round(calories)} calories. ${portion}`}
      accessibilityHint="Opens this meal’s nutrition editor" activeOpacity={0.86} onPress={tracker.onEdit} style={styles.editSurface}>
      {contents}
    </TouchableOpacity> : contents}
    {tracker && <>
      {/* Sibling controls keep their own touch/accessibility targets rather than
          nesting destructive or status actions inside the card's Edit button. */}
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${name}`} onPress={event => {
        event.stopPropagation(); tracker.onRemove();
      }} style={styles.removeButton}>
        <Ionicons name="close" size={18} color={secondary} />
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${name}: ${tracker.consumed ? 'Consumed. Mark planned' : 'Planned. Mark consumed'}`}
        accessibilityState={{ selected: tracker.consumed }} onPress={event => {
          event.stopPropagation(); tracker.onToggleConsumed();
        }} style={[styles.status, styles.photoStatus, { backgroundColor: tracker.consumed ? '#256B43' : light ? '#1664D9' : '#9E3B22' }]}>
        <Ionicons name={tracker.consumed ? 'checkmark-circle' : 'ellipse-outline'} size={16} color="#FFFFFF" />
        <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.caption, fontWeight: '700' }}>{tracker.consumed ? 'Consumed' : 'Planned'}</Text>
      </TouchableOpacity>
      {tracker.pending && !tracker.generating && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Generate recipe for ${name}`}
        onPress={event => { event.stopPropagation(); tracker.onOpen(); }}
        style={[styles.generateButton, { backgroundColor: light ? '#1664D9' : '#9E3B22' }]}>
        <Text style={{ fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 11, fontWeight: '700', textAlign: 'center' }}>Generate recipe</Text>
      </TouchableOpacity>}
    </>}
  </View>;
}

const styles = StyleSheet.create({
  card: { width: '100%', flexDirection: 'row', borderRadius: 6, borderWidth: 1, overflow: 'hidden', marginBottom: 14, minHeight: 160 },
  compactRecentCard: { minHeight: 132, marginBottom: 10 },
  editSurface: { flex: 1, flexDirection: 'row', minHeight: 160 },
  photo: { width: '40%', alignSelf: 'stretch', borderTopLeftRadius: 5, borderBottomLeftRadius: 5, overflow: 'hidden' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  details: { flex: 1, minWidth: 0, padding: 10, gap: 4 },
  compactRecentDetails: { padding: 8, gap: 3 },
  heading: { flexDirection: 'row', alignItems: 'flex-start' },
  title: { fontFamily: Typography.fontFamily, fontSize: Typography.body, lineHeight: 21, fontWeight: '700' },
  compactTitle: { fontSize: Typography.label, lineHeight: 18 },
  hideRecentButton: { width: 32, height: 32, borderRadius: 16, marginLeft: 'auto', alignItems: 'center', justifyContent: 'center' },
  pinRecentButton: { minWidth: 56, height: 32, borderRadius: 6, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  removeButton: { position: 'absolute', top: 0, right: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  generateButton: { position: 'absolute', top: 8, left: 8, maxWidth: '35%', minHeight: 44, borderRadius: 6, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  photoStatus: { position: 'absolute', bottom: 8, left: 8, paddingHorizontal: 8, gap: 4 },
  photoAdd: { position: 'absolute', right: 8, bottom: 8, minHeight: 40, borderRadius: 6, paddingHorizontal: 10, flexDirection: 'row', gap: 3, alignItems: 'center' },
  status: { minHeight: 44, borderRadius: 6, paddingHorizontal: 10, flexDirection: 'row', gap: 5, alignItems: 'center' },
});
