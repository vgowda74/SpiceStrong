import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';

export function LoggedMealCard({ name, image, emoji, calories, proteinG, carbsG, fatG, portion, generating, pending, onOpen, onEdit, onRemove, illustrated, consumed, onToggleConsumed, onCopy, copied }: {
  onCopy: () => void; copied: boolean;
  illustrated?: boolean; consumed: boolean; onToggleConsumed: () => void;
  name: string; image?: ImageSource | number; emoji: string; calories: number; proteinG: number; carbsG: number; fatG: number;
  portion: string; generating: boolean; pending: boolean; onOpen: () => void; onEdit: () => void; onRemove: () => void;
}) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#19191D' : '#F8F1E8';
  const secondary = light ? '#626873' : '#D8C8B8';
  const accent = light ? '#1664D9' : '#E8A87C';
  return <View style={[styles.card, { backgroundColor: light ? '#FFFFFF' : '#1D1814', borderColor: light ? '#E4E6EB' : '#44352B' }]}>
    <View style={styles.photo}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${name}`} onPress={onOpen} disabled={generating} activeOpacity={0.85} style={StyleSheet.absoluteFill}>
      {image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[styles.fallback, { backgroundColor: light ? '#EEF1F5' : '#352C25' }]}><Text style={{ fontSize: 42 }}>{emoji || '🍽️'}</Text></View>}
      {illustrated && image && <Text style={{ position: 'absolute', bottom: 56, left: 6, right: 6, textAlign: 'center', color: '#FFFFFF', backgroundColor: '#172334CC', borderRadius: 6, paddingVertical: 4, fontSize: 10 }}>AI illustration</Text>}
    </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit nutrition for ${name}`} onPress={onEdit} style={[styles.photoAction, { top: 8, backgroundColor: light ? '#1664D9' : '#9E3B22' }]}>
        <Ionicons name="create-outline" size={18} color="#FFFFFF" /><Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>Edit</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Copy ${name}`} onPress={onCopy}
        style={[styles.photoAction, { bottom: 8, backgroundColor: light ? '#1664D9' : '#9E3B22' }]}>
        <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color="#FFF" />
        <Text style={{ color: '#FFF', fontSize: 13, fontWeight: '800' }}>{copied ? 'Copied' : 'Copy'}</Text>
      </TouchableOpacity>
    </View>
    <View style={styles.details}>
      <View style={styles.heading}>
        <TouchableOpacity accessibilityRole="button" onPress={onOpen} disabled={generating} style={{ flex: 1 }}>
          <Text style={[styles.title, { color: ink }]} numberOfLines={2}>{name}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${name}`} onPress={onRemove} style={styles.iconButton}>
          <Ionicons name="close" size={18} color={secondary} />
        </TouchableOpacity>
      </View>
      <Text style={{ color: secondary, fontSize: 12, lineHeight: 17 }}>{portion}</Text>
      <Text style={{ color: ink, fontSize: 20, fontWeight: '800' }}>{Math.round(calories).toLocaleString()} <Text style={{ color: secondary, fontSize: 12, fontWeight: '500' }}>kcal</Text></Text>
      <View style={styles.macros}>
        {[
          { label: 'P', name: 'Protein', value: proteinG, color: light ? '#A93250' : '#FF9AAF', background: light ? '#FCECF0' : '#45232D' },
          { label: 'C', name: 'Carbs', value: carbsG, color: light ? '#866014' : '#F1C676', background: light ? '#FBF2DE' : '#3D311C' },
          { label: 'F', name: 'Fat', value: fatG, color: light ? '#285E9B' : '#9FC8FF', background: light ? '#EAF2FC' : '#20344D' },
        ].map(macro => <Text key={macro.label} accessibilityLabel={`${macro.name}: ${Math.round(macro.value)} grams`}
          style={{ color: macro.color, backgroundColor: macro.background, fontSize: 14, fontWeight: '800', lineHeight: 20, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 7, overflow: 'hidden' }}>{Math.round(macro.value)}g {macro.label}</Text>)}
      </View>
      <View style={styles.actions}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${name}: ${consumed ? 'Consumed. Mark planned' : 'Planned. Mark consumed'}`} accessibilityState={{ selected: consumed }} onPress={onToggleConsumed} style={[styles.status, { backgroundColor: consumed ? '#256B43' : light ? '#1664D9' : '#9E3B22' }]}>
          <Ionicons name={consumed ? 'checkmark-circle' : 'ellipse-outline'} size={16} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>{consumed ? 'Consumed' : 'Planned'}</Text>
        </TouchableOpacity>
        {generating ? <ActivityIndicator color={accent} size="small" accessibilityLabel="Generating recipe" /> : pending ? <Text style={{ color: secondary, fontSize: 11, flex: 1 }}>Tap to generate</Text> : null}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { width: '100%', flexDirection: 'row', borderRadius: 20, borderWidth: 1, overflow: 'hidden', marginBottom: 14, minHeight: 160 },
  photo: { width: '40%', alignSelf: 'stretch' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  details: { flex: 1, minWidth: 0, padding: 10, gap: 4 },
  heading: { flexDirection: 'row', alignItems: 'flex-start' },
  title: { fontSize: 16, lineHeight: 21, fontWeight: '800' },
  iconButton: { width: 44, height: 44, marginTop: -10, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  photoAction: { position: 'absolute', left: 8, minHeight: 44, borderRadius: 22, paddingHorizontal: 12, flexDirection: 'row', gap: 5, alignItems: 'center' },
  status: { minHeight: 44, borderRadius: 22, paddingHorizontal: 10, flexDirection: 'row', gap: 5, alignItems: 'center' },
});
