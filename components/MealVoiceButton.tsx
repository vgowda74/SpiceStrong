import React, { useCallback, useRef, useState } from 'react';
import { AppState, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';

const phaseLabels: Record<VoicePhase, string> = {
  connecting: 'Connecting…', listening: 'Recording your meal…', thinking: 'Processing your note…',
  question: 'Asking about your portion…', answer: 'Recording your answer…',
};

export function MealVoiceButton({ disabled, onNote, onBusy }: {
  disabled: boolean; onNote: (note: string) => void; onBusy: (busy: boolean) => void;
}) {
  const { theme } = useAppTheme();
  const [phase, setPhase] = useState<VoicePhase | null>(null);
  const [message, setMessage] = useState('');
  const current = useRef<AbortController | null>(null);
  const notifyBusy = useRef(onBusy);
  notifyBusy.current = onBusy;
  const stop = useCallback(() => {
    const session = current.current;
    current.current = null;
    setPhase(null);
    setMessage('');
    if (session) notifyBusy.current(false);
    session?.abort();
  }, []);
  useFocusEffect(useCallback(() => {
    const listener = AppState.addEventListener('change', state => { if (state === 'background') stop(); });
    return () => { listener.remove(); stop(); };
  }, [stop]));
  const start = async () => {
    if (current.current) { stop(); return; }
    if (disabled) return;
    const session = new AbortController();
    current.current = session;
    setPhase('connecting'); setMessage(''); onBusy(true);
    try {
      const note = await takeMealNote(session.signal, (next, question) => {
        if (current.current === session) { setPhase(next); if (question) setMessage(question); }
      });
      if (current.current === session) { stop(); onNote(note); }
    } catch (error) {
      if (current.current === session) { stop(); setMessage(error instanceof Error ? error.message : 'Could not start voice.'); }
    }
  };
  const label = phase ? `${phaseLabels[phase]} · Stop` : 'Describe meal by voice';
  const buttonColor = phase ? '#A51D24' : theme === 'performance' ? '#1664D9' : '#8F3A1F';
  return <View style={{ gap: 5 }}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint={phase ? 'Ends this voice session immediately.' : undefined}
      disabled={!phase && disabled} onPress={start}
      style={{ flexDirection: 'row', gap: 8, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
        backgroundColor: buttonColor, opacity: disabled && !phase ? 0.5 : 1 }}>
      <Ionicons name={phase ? 'stop' : 'mic-outline'} size={22} color="#FFF" />
      <Text style={{ color: '#FFF', fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: theme === 'performance' ? '#46566B' : '#D8C8B8' }}>{message}</Text>}
  </View>;
}
