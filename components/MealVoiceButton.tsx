import { Typography } from '@/src/theme/typography';
import React, { useCallback, useRef, useState } from 'react';
import { AppState, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/src/theme/AppTheme';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';

const phaseLabels: Record<VoicePhase, string> = {
  starting: 'Starting dictation… · Stop', listening: 'Recording · Stop', finishing: 'Finishing dictation…',
};

export function MealVoiceButton({ disabled, transcript, onTranscript, onNote, onBusy, finishRef }: {
  transcript: string; onTranscript: (text: string) => void;
  disabled: boolean; onNote: (note: string, estimate: boolean) => void;
  finishRef: React.MutableRefObject<((estimate: boolean) => void) | null>; onBusy: (busy: boolean) => void;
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
    finishRef.current = null;
    setPhase(null);
    setMessage('');
    if (session) notifyBusy.current(false);
    session?.abort();
  }, [finishRef]);
  useFocusEffect(useCallback(() => {
    const listener = AppState.addEventListener('change', state => { if (state === 'background') stop(); });
    return () => { listener.remove(); stop(); };
  }, [stop]));
  const start = async () => {
    if (current.current) { finishRef.current?.(false); return; }
    if (disabled) return;
    const session = new AbortController();
    const endInput = new AbortController();
    let estimate = false;
    finishRef.current = requested => {
      estimate ||= requested;
      if (!endInput.signal.aborted) endInput.abort();
    };
    current.current = session;
    setPhase('starting'); setMessage(''); onBusy(true);
    try {
      const note = await takeMealNote(transcript, session.signal, endInput.signal, next => {
        if (current.current === session) setPhase(next);
      }, text => {
        if (current.current === session) onTranscript(text);
      });
      if (current.current === session) {
        stop();
        if (note) onNote(note, estimate);
        else if (estimate) setMessage('Describe your meal before estimating calories.');
      }
    } catch (error) {
      if (current.current === session) { stop(); setMessage(error instanceof Error ? error.message : 'Could not start voice.'); }
    }
  };
  const label = phase ? phaseLabels[phase] : 'Describe meal by voice';
  const buttonColor = phase && phase !== 'finishing' ? '#A51D24' : theme === 'performance' ? '#1664D9' : '#8F3A1F';
  return <View style={{ gap: 5 }}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint={phase ? 'Stops dictation.' : 'Starts dictating your meal description.'}
      disabled={phase === 'finishing' || (!phase && disabled)} onPress={start}
      style={{ flexDirection: 'row', gap: 8, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
        backgroundColor: buttonColor, opacity: disabled && !phase ? 0.5 : 1 }}>
      <Ionicons name={phase ? 'stop' : 'mic-outline'} size={22} color="#FFF" />
      <Text style={{ fontFamily: Typography.fontFamily, color: '#FFF', fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: theme === 'performance' ? '#46566B' : '#D8C8B8' }}>{message}</Text>}
  </View>;
}
