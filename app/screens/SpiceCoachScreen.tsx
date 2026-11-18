import { Typography } from '@/src/theme/typography';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';
import {
  getSpiceCoachConversations,
  getSpiceCoachSnapshot,
  replyFromSpiceCoach,
  saveSpiceCoachConversation,
  type SpiceCoachConversation,
  type SpiceCoachMessage,
  type SpiceCoachSnapshot,
} from '@/services/spiceCoachService';

const QUESTIONS = [
  'How many calories and how much protein have I logged today?',
  'When was my last workout, and what did I do?',
  'What is my latest body-fat percentage?',
  'How have my weight and workouts changed recently?',
];

function shortDate(value?: string) {
  if (!value) return 'No recent entry';
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : value;
}

function id() { return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`; }

export default function SpiceCoachScreen() {
  const owner = useAuth().session?.user.id;
  return owner ? <SpiceCoachContent key={owner} owner={owner} /> : null;
}

function SpiceCoachContent({ owner }: { owner: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const palette = {
    background: light ? '#F6F8FC' : '#0F0F0F',
    surface: light ? '#FFFFFF' : '#1A1A1A',
    text: light ? '#172334' : '#F8F1E8',
    muted: light ? '#65758A' : '#A99D91',
    border: light ? '#D7E0EC' : '#39332F',
    accent: light ? '#1664D9' : '#8F3A1F',
    userBubble: light ? '#EAF1FF' : '#29211D',
  };
  const [snapshot, setSnapshot] = useState<SpiceCoachSnapshot | null>(null);
  const [conversations, setConversations] = useState<SpiceCoachConversation[]>([]);
  const [conversation, setConversation] = useState<SpiceCoachConversation | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [voicePhase, setVoicePhase] = useState<VoicePhase | null>(null);
  const [error, setError] = useState('');
  const voiceSession = useRef<{ session: AbortController; stop: AbortController } | null>(null);
  const sendingRef = useRef(false);
  const chatScroll = useRef<ScrollView>(null);

  useFocusEffect(useCallback(() => {
    let alive = true;
    setLoading(true);
    Promise.all([getSpiceCoachSnapshot(owner), getSpiceCoachConversations(owner)])
      .then(([nextSnapshot, nextConversations]) => {
        if (!alive) return;
        setSnapshot(nextSnapshot);
        setConversations(nextConversations);
        setError('');
      })
      .catch(() => { if (alive) setError('Could not load your saved profile and activity. Please try again.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => {
      alive = false;
      voiceSession.current?.session.abort();
      voiceSession.current?.stop.abort();
      voiceSession.current = null;
      setVoicePhase(null);
      Speech.stop();
    };
  }, [owner]));

  useEffect(() => {
    if (conversation?.messages.length) setTimeout(() => chatScroll.current?.scrollToEnd({ animated: true }), 40);
  }, [conversation?.messages.length, sending]);

  const latestBody = snapshot?.bodyMeasurements[0];
  const todayMeals = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.meals.filter(meal => meal.date === snapshot.asOf && meal.status === 'consumed');
  }, [snapshot]);
  const totals = useMemo(() => todayMeals.reduce((sum, meal) => {
    const nutrition = meal.nutrition as Record<string, number> | null;
    return {
      calories: sum.calories + (Number(nutrition?.calories) || 0),
      protein: sum.protein + (Number(nutrition?.proteinG) || 0),
    };
  }, { calories: 0, protein: 0 }), [todayMeals]);

  const openConversation = (item: SpiceCoachConversation) => { setConversation(item); setError(''); };
  const startNewConversation = () => { setConversation(null); setInput(''); setError(''); };

  const sendMessage = async (rawText: string, shouldSpeakReply = false) => {
    const text = rawText.trim();
    if (!text || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError('');
    const now = Date.now();
    const current = conversation ?? { id: id(), title: text.slice(0, 56), updatedAt: now, messages: [] };
    const userMessage: SpiceCoachMessage = { id: id(), role: 'user', text, createdAt: now };
    const pending: SpiceCoachConversation = {
      ...current,
      title: current.messages.length ? current.title : text.slice(0, 56),
      updatedAt: now,
      messages: [...current.messages, userMessage],
    };
    setConversation(pending);
    setInput('');
    setConversations(items => [pending, ...items.filter(item => item.id !== pending.id)]);
    try {
      await saveSpiceCoachConversation(owner, pending);
      const currentSnapshot = snapshot ?? await getSpiceCoachSnapshot(owner);
      setSnapshot(currentSnapshot);
      const answer = await replyFromSpiceCoach(currentSnapshot, pending.messages);
      if (!answer) throw new Error('The coach did not return an answer. Please try again.');
      const reply: SpiceCoachMessage = { id: id(), role: 'assistant', text: answer, createdAt: Date.now() };
      const completed = { ...pending, updatedAt: reply.createdAt, messages: [...pending.messages, reply] };
      setConversation(completed);
      setConversations(items => [completed, ...items.filter(item => item.id !== completed.id)]);
      await saveSpiceCoachConversation(owner, completed);
      if (shouldSpeakReply) Speech.speak(answer, { language: 'en-US', rate: 0.94 });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The coach could not answer right now. Try again.');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const toggleVoice = () => {
    if (voiceSession.current) {
      voiceSession.current.stop.abort();
      return;
    }
    Speech.stop();
    const session = new AbortController();
    const stop = new AbortController();
    voiceSession.current = { session, stop };
    setVoicePhase('starting');
    void takeMealNote('', session.signal, stop.signal, setVoicePhase, setInput, 'meal')
      .then(transcript => {
        voiceSession.current = null;
        setVoicePhase(null);
        if (transcript.trim()) void sendMessage(transcript, true);
      })
      .catch(failure => {
        voiceSession.current = null;
        setVoicePhase(null);
        if (!session.signal.aborted) Alert.alert('Voice input unavailable', failure instanceof Error ? failure.message : 'You can type your question instead.');
      });
  };

  const readAloud = (text: string) => {
    Speech.stop();
    Speech.speak(text, { language: 'en-US', rate: 0.94 });
  };

  const cardStyle = { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 20 } as const;
  const renderMessage = (message: SpiceCoachMessage) => <View key={message.id} style={{ alignSelf: message.role === 'user' ? 'flex-end' : 'stretch', maxWidth: message.role === 'user' ? '88%' : '100%', marginBottom: 12 }}>
    <View style={{ backgroundColor: message.role === 'user' ? palette.userBubble : palette.surface, borderColor: palette.border, borderWidth: message.role === 'assistant' ? 1 : 0, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 }}>
      <Text selectable style={{ color: palette.text, fontSize: 15, lineHeight: 22 }}>{message.text}</Text>
      {message.role === 'assistant' && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Read coach reply aloud" onPress={() => readAloud(message.text)} style={{ alignSelf: 'flex-start', minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <Ionicons name="volume-medium-outline" size={17} color={palette.accent} /><Text style={{ color: palette.accent, fontWeight: '700', fontSize: 12 }}>Listen</Text>
      </TouchableOpacity>}
    </View>
  </View>;

  return <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top', 'left', 'right']}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top}>
      <View style={{ height: 58, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: palette.border, gap: 12 }}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={27} color={palette.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}><Text style={{ color: palette.text, fontFamily: Typography.fontFamily, fontWeight: '800', fontSize: 19 }}>Spice Coach</Text><Text style={{ color: palette.muted, fontSize: 11 }}>Your data, your goals, one conversation</Text></View>
        {conversation && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Start a new conversation" onPress={startNewConversation} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add-circle-outline" size={27} color={palette.accent} /></TouchableOpacity>}
      </View>

      {loading ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={palette.accent} /><Text style={{ color: palette.muted, marginTop: 10 }}>Gathering your SpiceStrong data…</Text></View> : conversation ? <>
        <ScrollView ref={chatScroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 18 }}>
          <Text style={{ color: palette.muted, fontSize: 12, lineHeight: 18, marginBottom: 14 }}>Your question and relevant SpiceStrong records are sent to the AI service to answer. Replies are general wellness guidance, not medical advice.</Text>
          {conversation.messages.map(renderMessage)}
          {sending && <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 }}><ActivityIndicator size="small" color={palette.accent} /><Text style={{ color: palette.muted }}>Spice Coach is checking your records…</Text></View>}
          {!!error && <Text accessibilityRole="alert" style={{ color: '#D85A48', marginTop: 8 }}>{error}</Text>}
        </ScrollView>
        <View style={{ padding: 12, paddingBottom: Math.max(insets.bottom, 12), borderTopWidth: 1, borderTopColor: palette.border, backgroundColor: palette.background }}>
          {voicePhase && <Text style={{ color: palette.accent, fontSize: 12, marginBottom: 6 }}>{voicePhase === 'listening' ? 'Listening… tap the mic when you’re done' : voicePhase === 'starting' ? 'Starting microphone…' : 'Finishing voice input…'}</Text>}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <TextInput value={input} onChangeText={setInput} placeholder="Ask about your food, workouts, or profile" placeholderTextColor={palette.muted} multiline maxLength={1200} returnKeyType="default" style={{ flex: 1, maxHeight: 110, minHeight: 46, backgroundColor: palette.surface, color: palette.text, borderColor: palette.border, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, fontSize: 15 }} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={voicePhase ? 'Stop voice question' : 'Ask by voice'} disabled={sending} onPress={toggleVoice} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: voicePhase ? '#C74236' : palette.surface, borderColor: palette.border, borderWidth: 1, alignItems: 'center', justifyContent: 'center', opacity: sending ? 0.5 : 1 }}>
              <Ionicons name={voicePhase ? 'stop' : 'mic-outline'} size={21} color={voicePhase ? '#FFFFFF' : palette.accent} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send question" disabled={sending || !input.trim()} onPress={() => void sendMessage(input)} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', opacity: sending || !input.trim() ? 0.5 : 1 }}>
              <Ionicons name="arrow-up" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 24), gap: 16 }}>
        {error ? <Text accessibilityRole="alert" style={{ color: '#D85A48' }}>{error}</Text> : null}
        <View style={[cardStyle, { padding: 16, gap: 10 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><Ionicons name="sparkles" size={20} color="#A65BEE" /><Text style={{ color: palette.text, fontWeight: '800', fontSize: 16 }}>Your latest snapshot</Text></View>
          <Text style={{ color: palette.muted, fontSize: 12 }}>Today · {shortDate(snapshot?.asOf)}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ flex: 1, minWidth: 128, borderRadius: 14, backgroundColor: palette.background, padding: 11 }}><Text style={{ color: palette.muted, fontSize: 12 }}>Calories logged</Text><Text style={{ color: palette.text, fontSize: 19, fontWeight: '800', marginTop: 4 }}>{todayMeals.length ? Math.round(totals.calories).toLocaleString() : '—'}</Text></View>
            <View style={{ flex: 1, minWidth: 128, borderRadius: 14, backgroundColor: palette.background, padding: 11 }}><Text style={{ color: palette.muted, fontSize: 12 }}>Protein logged</Text><Text style={{ color: palette.text, fontSize: 19, fontWeight: '800', marginTop: 4 }}>{todayMeals.length ? `${Math.round(totals.protein)} g` : '—'}</Text></View>
          </View>
          <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>
            {latestBody?.bodyFatPercent != null ? `Latest body fat: ${latestBody.bodyFatPercent}% · ${shortDate(String(latestBody.date))}` : 'Body fat: no measurement recorded'}
          </Text>
          <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>
            {snapshot?.workouts[0] ? `Last workout: ${String(snapshot.workouts[0].name)} · ${shortDate(String(snapshot.workouts[0].date))}` : 'No completed workouts recorded yet'}
          </Text>
        </View>

        <View style={{ gap: 9 }}>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 16 }}>Ask Spice Coach</Text>
          {QUESTIONS.map((question, index) => <TouchableOpacity key={question} accessibilityRole="button" onPress={() => void sendMessage(question)} style={[cardStyle, { minHeight: 52, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <Ionicons name={(['nutrition-outline', 'barbell-outline', 'body-outline', 'trending-up-outline'] as const)[index]} size={19} color={['#F08C58', '#72A9F4', '#B17BDF', '#61BC91'][index]} />
            <Text style={{ flex: 1, color: palette.text, fontSize: 13, lineHeight: 18 }}>{question}</Text>
            <Ionicons name="arrow-forward" size={16} color={palette.muted} />
          </TouchableOpacity>)}
        </View>

        {!!conversations.length && <View style={{ gap: 9 }}>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 16 }}>Recent conversations</Text>
          {conversations.slice(0, 8).map(item => <TouchableOpacity key={item.id} accessibilityRole="button" onPress={() => openConversation(item)} style={[cardStyle, { paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <Ionicons name="chatbubble-ellipses-outline" size={19} color={palette.accent} />
            <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: palette.text, fontWeight: '700' }}>{item.title}</Text><Text style={{ color: palette.muted, fontSize: 11, marginTop: 3 }}>{shortDate(new Date(item.updatedAt).toISOString())} · {item.messages.length} messages</Text></View>
            <Ionicons name="chevron-forward" size={17} color={palette.muted} />
          </TouchableOpacity>)}
        </View>}
      </ScrollView>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
