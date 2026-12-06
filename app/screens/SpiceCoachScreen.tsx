import { LIGHT_SCREEN_BACKGROUND } from '@/src/theme/screenBackground';
import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { SPICE_COACH_ENABLED } from '@/src/config/releaseFeatures';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/src/auth/AuthProvider';
import { useAppTheme } from '@/src/theme/AppTheme';
import { takeMealNote, type VoicePhase } from '@/services/mealVoiceSession';
import { assertAccount } from '@/services/accountData';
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

function mergeConversations(saved: SpiceCoachConversation[], local: SpiceCoachConversation[]) {
  const merged = new Map(saved.map(item => [item.id, item]));
  for (const item of local) {
    const fetched = merged.get(item.id);
    if (!fetched || item.updatedAt >= fetched.updatedAt || item.messages.length > fetched.messages.length) merged.set(item.id, item);
  }
  return [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export default function SpiceCoachScreen() {
  const owner = useAuth().session?.user.id;
  if (!SPICE_COACH_ENABLED) return <Redirect href="/screens/HomeHubScreen" />;
  return owner ? <SpiceCoachContent key={owner} owner={owner} /> : null;
}

function SpiceCoachContent({ owner }: { owner: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const palette = {
    background: light ? LIGHT_SCREEN_BACKGROUND : '#0F0F0F',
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
  const [contextLoading, setContextLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [contextError, setContextError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [sending, setSending] = useState(false);
  const [voicePhase, setVoicePhase] = useState<VoicePhase | null>(null);
  const [error, setError] = useState('');
  const [failedQuestion, setFailedQuestion] = useState<{ conversationId: string; messageId: string; shouldSpeakReply: boolean } | null>(null);
  const voiceSession = useRef<{ session: AbortController; stop: AbortController } | null>(null);
  const sendingRef = useRef(false);
  const focusedRef = useRef(false);
  const loadGeneration = useRef(0);
  const sendGeneration = useRef(0);
  const conversationRef = useRef<SpiceCoachConversation | null>(null);
  const snapshotRef = useRef<SpiceCoachSnapshot | null>(null);
  const snapshotRequest = useRef<{ generation: number; promise: Promise<SpiceCoachSnapshot> } | null>(null);
  const activeSendConversation = useRef<string | null>(null);
  const chatScroll = useRef<ScrollView>(null);

  const loadSnapshot = useCallback((generation: number) => {
    const existing = snapshotRequest.current;
    if (existing?.generation === generation) return existing.promise;
    setContextLoading(true);
    setContextError('');
    const promise = getSpiceCoachSnapshot(owner);
    const request = { generation, promise };
    snapshotRequest.current = request;
    const current = () => focusedRef.current && loadGeneration.current === generation;
    void promise.then(next => {
      if (!current()) return;
      snapshotRef.current = next;
      setSnapshot(next);
    }).catch(() => {
      if (current()) setContextError('Saved records could not load. Retry before asking about your activity.');
    }).finally(() => {
      if (snapshotRequest.current === request) snapshotRequest.current = null;
      if (current()) setContextLoading(false);
    });
    return promise;
  }, [owner]);

  const loadConversations = useCallback((generation: number) => {
    setHistoryLoading(true);
    setHistoryError('');
    const current = () => focusedRef.current && loadGeneration.current === generation;
    void getSpiceCoachConversations(owner).then(next => {
      if (current()) setConversations(local => mergeConversations(next, local));
    }).catch(() => {
      if (current()) setHistoryError('Saved conversations could not load. Your open chat is still here.');
    }).finally(() => { if (current()) setHistoryLoading(false); });
  }, [owner]);

  const stopVoice = useCallback(() => {
    const recording = voiceSession.current;
    voiceSession.current = null;
    recording?.session.abort();
    recording?.stop.abort();
    setVoicePhase(null);
    Speech.stop();
  }, []);

  useFocusEffect(useCallback(() => {
    const generation = ++loadGeneration.current;
    focusedRef.current = true;
    snapshotRef.current = null;
    snapshotRequest.current = null;
    setSnapshot(null);
    void loadSnapshot(generation);
    loadConversations(generation);
    return () => {
      focusedRef.current = false;
      loadGeneration.current += 1;
      sendGeneration.current += 1;
      snapshotRequest.current = null;
      sendingRef.current = false;
      activeSendConversation.current = null;
      setSending(false);
      stopVoice();
    };
  }, [loadSnapshot, loadConversations, stopVoice]));

  useEffect(() => {
    if (!conversation?.messages.length) return;
    const timer = setTimeout(() => chatScroll.current?.scrollToEnd({ animated: true }), 40);
    return () => clearTimeout(timer);
  }, [conversation?.messages.length, sending]);

  const openConversation = (item: SpiceCoachConversation) => {
    stopVoice();
    conversationRef.current = item;
    setConversation(item);
    setError('');
    setFailedQuestion(null);
  };
  const startNewConversation = () => {
    stopVoice();
    conversationRef.current = null;
    setConversation(null);
    setInput('');
    setError('');
    setFailedQuestion(null);
  };

  const sendMessage = async (rawText: string, shouldSpeakReply = false, retryTarget?: { conversationId: string; messageId: string }) => {
    const text = rawText.trim();
    if (!text || sendingRef.current || !focusedRef.current) return;
    const open = conversationRef.current;
    const latest = open?.messages[open.messages.length - 1];
    if (retryTarget && (open?.id !== retryTarget.conversationId || latest?.id !== retryTarget.messageId || latest.role !== 'user' || latest.text.trim() !== text)) return;
    stopVoice();
    const generation = ++sendGeneration.current;
    const focus = loadGeneration.current;
    const currentSend = () => focusedRef.current && loadGeneration.current === focus && sendGeneration.current === generation;
    sendingRef.current = true;
    setSending(true);
    setError('');
    setFailedQuestion(null);
    const now = Date.now();
    const current = conversationRef.current ?? { id: id(), title: text.slice(0, 56), updatedAt: now, messages: [] };
    const existingQuestion = latest?.role === 'user' && latest.text.trim() === text ? latest : null;
    const userMessage: SpiceCoachMessage = existingQuestion ?? { id: id(), role: 'user', text, createdAt: now };
    const pending: SpiceCoachConversation = {
      ...current,
      title: current.messages.length ? current.title : text.slice(0, 56),
      updatedAt: now,
      messages: existingQuestion ? current.messages : [...current.messages, userMessage],
    };
    activeSendConversation.current = pending.id;
    conversationRef.current = pending;
    setConversation(pending);
    if (retryTarget) setInput(value => value.trim() === text ? '' : value);
    else setInput('');
    setConversations(items => [pending, ...items.filter(item => item.id !== pending.id)]);
    try {
      await saveSpiceCoachConversation(owner, pending);
      if (!currentSend()) return;
      // Reuse the focus load rather than starting another six-source request.
      const currentSnapshot = snapshotRef.current ?? await loadSnapshot(focus);
      if (!currentSend()) return;
      await assertAccount(owner);
      if (!currentSend()) return;
      const answer = await replyFromSpiceCoach(currentSnapshot, pending.messages, { owner, isCurrent: currentSend });
      if (!currentSend()) return;
      if (!answer) throw new Error('The coach did not return an answer. Please try again.');
      const reply: SpiceCoachMessage = { id: id(), role: 'assistant', text: answer, createdAt: Date.now() };
      const completed = { ...pending, updatedAt: reply.createdAt, messages: [...pending.messages, reply] };
      if (conversationRef.current?.id === pending.id) {
        conversationRef.current = completed;
        setConversation(completed);
      }
      setConversations(items => [completed, ...items.filter(item => item.id !== completed.id)]);
      await saveSpiceCoachConversation(owner, completed);
      if (currentSend() && shouldSpeakReply && conversationRef.current?.id === completed.id) Speech.speak(answer, { language: 'en-US', rate: 0.94 });
    } catch (failure) {
      if (currentSend() && conversationRef.current?.id === pending.id) {
        setError(failure instanceof Error ? failure.message : 'The coach could not answer right now. Try again.');
        const unanswered = conversationRef.current.messages[conversationRef.current.messages.length - 1];
        if (unanswered?.role === 'user' && unanswered.id === userMessage.id) setFailedQuestion({ conversationId: pending.id, messageId: userMessage.id, shouldSpeakReply });
      }
    } finally {
      if (sendGeneration.current === generation) {
        sendingRef.current = false;
        activeSendConversation.current = null;
        if (focusedRef.current) setSending(false);
      }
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
    const focus = loadGeneration.current;
    const currentVoice = () => focusedRef.current && loadGeneration.current === focus && voiceSession.current?.session === session;
    setVoicePhase('starting');
    void takeMealNote('', session.signal, stop.signal,
      phase => { if (currentVoice()) setVoicePhase(phase); },
      text => { if (currentVoice()) setInput(text); }, 'meal')
      .then(transcript => {
        if (!currentVoice()) return;
        voiceSession.current = null;
        setVoicePhase(null);
        if (transcript.trim()) void sendMessage(transcript, true);
      })
      .catch(failure => {
        if (!currentVoice()) return;
        voiceSession.current = null;
        setVoicePhase(null);
        if (!session.signal.aborted) Alert.alert('Voice input unavailable', failure instanceof Error ? failure.message : 'You can type your question instead.');
      });
  };

  const readAloud = (text: string) => {
    Speech.stop();
    Speech.speak(text, { language: 'en-US', rate: 0.94 });
  };

  const cardStyle = { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 6 } as const;
  const latestMessage = conversation?.messages[conversation.messages.length - 1];
  const retryableQuestion = error && failedQuestion?.conversationId === conversation?.id && latestMessage?.role === 'user' && failedQuestion?.messageId === latestMessage.id ? latestMessage : null;
  const renderMessage = (message: SpiceCoachMessage) => <View key={message.id} style={{ alignSelf: message.role === 'user' ? 'flex-end' : 'stretch', maxWidth: message.role === 'user' ? '88%' : '100%', marginBottom: 12 }}>
    <View style={{ backgroundColor: message.role === 'user' ? palette.userBubble : palette.surface, borderColor: palette.border, borderWidth: message.role === 'assistant' ? 1 : 0, borderRadius: 6, paddingHorizontal: 14, paddingVertical: 12 }}>
      <Text selectable style={{ color: palette.text, fontSize: 15, lineHeight: 22 }}>{message.text}</Text>
      {message.role === 'assistant' && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Read coach reply aloud" onPress={() => readAloud(message.text)} style={{ alignSelf: 'flex-start', minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <Ionicons name="volume-medium-outline" size={17} color={palette.accent} /><Text style={{ color: palette.accent, fontWeight: '700', fontSize: 12 }}>Listen</Text>
      </TouchableOpacity>}
    </View>
  </View>;

  return <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top', 'left', 'right']}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top}>
      <HeaderFrame style={{ height: 58, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: palette.border, gap: 12 }}>
        <BackButton accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }} />
        <View style={{ flex: 1 }}><Text style={{ color: palette.text, fontFamily: Typography.fontFamily, fontWeight: '800', fontSize: 19 }}>Spice Coach</Text><Text style={{ color: palette.muted, fontSize: 11 }}>Your data, your goals, one conversation</Text></View>
        {conversation && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Start a new conversation" onPress={startNewConversation} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add-circle-outline" size={27} color={palette.accent} /></TouchableOpacity>}
      </HeaderFrame>

      <View style={{ minHeight: 36, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {contextLoading ? <ActivityIndicator size="small" color={palette.accent} /> : <Ionicons name={contextError ? 'cloud-offline-outline' : 'checkmark-circle-outline'} size={16} color={palette.muted} />}
        <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: palette.muted, fontSize: 12 }}>
          {contextLoading ? 'Loading your saved records. You can write your question now.' : contextError || (snapshot ? `Saved records ready · ${shortDate(snapshot.asOf)}` : 'Your saved records are not loaded.')}
        </Text>
        {!!contextError && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry loading saved records" onPress={() => { if (focusedRef.current) void loadSnapshot(loadGeneration.current); }} style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 6 }}><Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>Retry</Text></TouchableOpacity>}
      </View>
      {conversation ? <>
        <ScrollView ref={chatScroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 18 }}>
          <Text style={{ color: palette.muted, fontSize: 12, lineHeight: 18, marginBottom: 14 }}>Your question and relevant SpiceStrong records are sent to the AI service to answer. Replies are general wellness guidance, not medical advice.</Text>
          {conversation.messages.map(renderMessage)}
          {sending && activeSendConversation.current === conversation.id && <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 }}><ActivityIndicator size="small" color={palette.accent} /><Text style={{ color: palette.muted }}>Spice Coach is checking your records…</Text></View>}
          {!!error && <View style={{ marginTop: 8, gap: 4 }}>
            <Text accessibilityRole="alert" style={{ color: '#D85A48' }}>{error}</Text>
            {retryableQuestion && failedQuestion && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry the unanswered question" disabled={sending} onPress={() => void sendMessage(retryableQuestion.text, failedQuestion.shouldSpeakReply, failedQuestion)} style={{ alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 8, justifyContent: 'center', opacity: sending ? 0.5 : 1 }}>
              <Text style={{ color: palette.accent, fontWeight: '700', fontSize: 13 }}>Retry</Text>
            </TouchableOpacity>}
          </View>}
        </ScrollView>
      </> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 24), gap: 16 }}>
        {error ? <Text accessibilityRole="alert" style={{ color: '#D85A48' }}>{error}</Text> : null}
        <View style={{ gap: 9 }}>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 16 }}>Ask Spice Coach</Text>
          {QUESTIONS.map((question, index) => <TouchableOpacity key={question} accessibilityRole="button" accessibilityLabel={`Fill question: ${question}`} onPress={() => setInput(question)} style={[cardStyle, { minHeight: 52, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <Ionicons name={(['nutrition-outline', 'barbell-outline', 'body-outline', 'trending-up-outline'] as const)[index]} size={19} color={['#F08C58', '#72A9F4', '#B17BDF', '#61BC91'][index]} />
            <Text style={{ flex: 1, color: palette.text, fontSize: 13, lineHeight: 18 }}>{question}</Text>
            <Ionicons name="arrow-down" size={16} color={palette.muted} />
          </TouchableOpacity>)}
        </View>

        {historyLoading && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><ActivityIndicator size="small" color={palette.accent} /><Text style={{ color: palette.muted, fontSize: 12 }}>Loading saved conversations…</Text></View>}
        {!!historyError && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: palette.muted, fontSize: 12 }}>{historyError}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry loading saved conversations" onPress={() => { if (focusedRef.current) loadConversations(loadGeneration.current); }} style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 6 }}><Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>Retry</Text></TouchableOpacity>
        </View>}
        {!!conversations.length && <View style={{ gap: 9 }}>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 16 }}>Recent conversations</Text>
          {conversations.slice(0, 8).map(item => <TouchableOpacity key={item.id} accessibilityRole="button" onPress={() => openConversation(item)} style={[cardStyle, { paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <Ionicons name="chatbubble-ellipses-outline" size={19} color={palette.accent} />
            <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: palette.text, fontWeight: '700' }}>{item.title}</Text><Text style={{ color: palette.muted, fontSize: 11, marginTop: 3 }}>{shortDate(new Date(item.updatedAt).toISOString())} · {item.messages.length} messages</Text></View>
            <Ionicons name="chevron-forward" size={17} color={palette.muted} />
          </TouchableOpacity>)}
        </View>}
      </ScrollView>}
      <View style={{ padding: 12, paddingBottom: Math.max(insets.bottom, 12), borderTopWidth: 1, borderTopColor: palette.border, backgroundColor: palette.background }}>
        {sending && activeSendConversation.current !== conversation?.id && <Text style={{ color: palette.muted, fontSize: 12, marginBottom: 6 }}>Finishing the previous question. You can keep drafting here.</Text>}
        {voicePhase && <Text style={{ color: palette.accent, fontSize: 12, marginBottom: 6 }}>{voicePhase === 'listening' ? 'Listening… tap the mic when you’re done' : voicePhase === 'starting' ? 'Starting microphone…' : 'Finishing voice input…'}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <TextInput value={input} onChangeText={setInput} placeholder="Ask about your food, workouts, or profile" placeholderTextColor={palette.muted} multiline maxLength={1200} returnKeyType="default" style={{ flex: 1, maxHeight: 110, minHeight: 46, backgroundColor: palette.surface, color: palette.text, borderColor: palette.border, borderWidth: 1, borderRadius: 6, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, fontSize: 15 }} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={voicePhase ? 'Stop voice question' : 'Ask by voice'} disabled={sending} onPress={toggleVoice} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: voicePhase ? '#C74236' : palette.surface, borderColor: palette.border, borderWidth: 1, alignItems: 'center', justifyContent: 'center', opacity: sending ? 0.5 : 1 }}>
            <Ionicons name={voicePhase ? 'stop' : 'mic-outline'} size={21} color={voicePhase ? '#FFFFFF' : palette.accent} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send question" disabled={sending || !input.trim()} onPress={() => void sendMessage(input)} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', opacity: sending || !input.trim() ? 0.5 : 1 }}>
            <Ionicons name="arrow-up" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
