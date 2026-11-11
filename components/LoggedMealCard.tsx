import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';

export function LoggedMealCard({ name, image, emoji, calories, proteinG, carbsG, fatG, portion, generating, pending, onOpen, onEdit, onRemove, illustrated }: {
  illustrated?: boolean;
  name: string; image?: ImageSource | number; emoji: string; calories: number; proteinG: number; carbsG: number; fatG: number;
  portion: string; generating: boolean; pending: boolean; onOpen: () => void; onEdit: () => void; onRemove: () => void;
}) {
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const ink = light ? '#19191D' : '#F8F1E8';
  const secondary = light ? '#626873' : '#D8C8B8';
  const accent = light ? '#1664D9' : '#E8A87C';
  return <View style={[styles.card, { backgroundColor: light ? '#FFFFFF' : '#1D1814', borderColor: light ? '#E4E6EB' : '#44352B' }]}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${name}`} onPress={onOpen} disabled={generating} activeOpacity={0.85} style={styles.photo}>
      {image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[styles.fallback, { backgroundColor: light ? '#EEF1F5' : '#352C25' }]}><Text style={{ fontSize: 42 }}>{emoji || '🍽️'}</Text></View>}
      {illustrated && image && <Text style={{ position: 'absolute', bottom: 8, left: 6, right: 6, textAlign: 'center', color: '#FFFFFF', backgroundColor: '#172334CC', borderRadius: 6, paddingVertical: 4, fontSize: 10 }}>AI illustration</Text>}
    </TouchableOpacity>
    <View style={styles.details}>
      <View style={styles.heading}>
        <TouchableOpacity accessibilityRole="button" onPress={onOpen} disabled={generating} style={{ flex: 1 }}>
          <Text style={[styles.title, { color: ink }]} numberOfLines={3}>{name}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${name}`} onPress={onRemove} style={styles.iconButton}>
          <Ionicons name="close" size={18} color={secondary} />
        </TouchableOpacity>
      </View>
      <Text style={{ color: secondary, fontSize: 12, lineHeight: 17 }}>{portion}</Text>
      <Text style={{ color: ink, fontSize: 22, fontWeight: '800' }}>{Math.round(calories).toLocaleString()} <Text style={{ color: secondary, fontSize: 12, fontWeight: '500' }}>kcal</Text></Text>
      <View style={styles.macros}>
        {[['P', proteinG, '#C94D66'], ['C', carbsG, '#B07934'], ['F', fatG, '#477DC0']].map(([label, amount, color]) => <Text key={String(label)} style={{ color: secondary, fontSize: 12 }}><Text style={{ color: String(color), fontWeight: '800' }}>{label}</Text> {Math.round(Number(amount))}g</Text>)}
      </View>
      <View style={styles.actions}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit nutrition for ${name}`} onPress={onEdit} style={styles.edit}>
          <Ionicons name="create-outline" size={16} color={accent} /><Text style={{ color: accent, fontSize: 13, fontWeight: '700' }}>Edit</Text>
        </TouchableOpacity>
        {generating ? <ActivityIndicator color={accent} size="small" accessibilityLabel="Generating recipe" /> : pending ? <Text style={{ color: secondary, fontSize: 11, flex: 1 }}>Tap to generate</Text> : null}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { width: '100%', flexDirection: 'row', borderRadius: 20, borderWidth: 1, overflow: 'hidden', marginBottom: 14, minHeight: 190 },
  photo: { width: '40%', alignSelf: 'stretch' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  details: { flex: 1, minWidth: 0, padding: 12, gap: 7 },
  heading: { flexDirection: 'row', alignItems: 'flex-start' },
  title: { fontSize: 16, lineHeight: 21, fontWeight: '800' },
  iconButton: { width: 44, height: 44, marginTop: -10, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  edit: { minHeight: 44, flexDirection: 'row', gap: 5, alignItems: 'center', paddingRight: 8 },
});
