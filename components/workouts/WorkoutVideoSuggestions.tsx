import { Typography } from '@/src/theme/typography';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/src/theme';
import { useThemedStyles } from '@/src/theme/AppTheme';
import { EXERCISE_INSTRUCTIONS, EXERCISE_TEMPLATES } from '@/src/workouts/exercises';
import { CARDIO_EXERCISE_TEMPLATES } from '@/src/workouts/preferences';
import { COOLDOWN_EXERCISE_TEMPLATES } from '@/src/workouts/cooldowns';
import type { WorkoutExercise } from '@/src/workouts/types';

export function WorkoutVideoSuggestions({ exercise }: { exercise: WorkoutExercise }) {
  const s = useThemedStyles(styles);
  const [opening, setOpening] = useState(false); const [error, setError] = useState('');
  const mounted = useRef(false); const pending = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const open = async () => {
    if (pending.current || !exercise.name.trim()) return;
    pending.current = true; setOpening(true); setError('');
    const template = EXERCISE_TEMPLATES.find(item => item.id === exercise.libraryId
      || item.name.toLowerCase() === exercise.name.trim().toLowerCase());
    const movement = [...CARDIO_EXERCISE_TEMPLATES, ...COOLDOWN_EXERCISE_TEMPLATES].find(item => item.id === exercise.libraryId);
    // Send exercise context, never the user's private notes or workout history.
    const query = [exercise.name.trim(), exercise.equipment, exercise.muscle,
      template ? EXERCISE_INSTRUCTIONS[template.id] : movement?.description ?? '', `${exercise.stage} exercise proper form tutorial`].filter(Boolean).join(' ');
    try { await Linking.openURL(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`); }
    catch { if (mounted.current) setError('Could not open YouTube. Please try again.'); }
    finally { pending.current = false; if (mounted.current) setOpening(false); }
  };
  return <View style={s.section}>
    <TouchableOpacity accessibilityRole="link" accessibilityLabel="Suggested YouTube videos"
      accessibilityHint="Opens YouTube search for this exercise. Copy a video link and paste it below."
      accessibilityState={{ disabled: opening || !exercise.name.trim(), busy: opening }}
      disabled={opening || !exercise.name.trim()} activeOpacity={0.8} onPress={() => void open()}
      style={[s.button, (opening || !exercise.name.trim()) && s.disabled]}>
      <Ionicons accessible={false} name="play" size={38} color="#FFFFFF" />
      <View style={s.copy}>
        <Text style={s.title}>{opening ? 'Opening YouTube...' : 'Suggested YouTube videos'}</Text>
        <Text style={s.buttonHint}>Find a demonstration for this exercise</Text>
      </View>
    </TouchableOpacity>
    <Text style={s.hint}>Copy your favorite video URL and paste it below.</Text>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  section: { alignSelf: 'stretch', gap: 8 },
  button: { width: '100%', minHeight: 100, flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingHorizontal: 18, paddingVertical: 20, borderRadius: 16, borderWidth: 1,
    borderColor: '#FF0000', backgroundColor: '#FF0000' },
  copy: { flex: 1, gap: 5 },
  title: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: Typography.cardTitle, fontWeight: '700' },
  buttonHint: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 13, lineHeight: 19 },
  hint: { fontFamily: Typography.fontFamily, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  error: { fontFamily: Typography.fontFamily, color: Colors.primaryLight, fontSize: 13, lineHeight: 19 },
  disabled: { opacity: 0.5 },
});
