import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Chip, LoadState, Notice, palette, ui } from '../../components/Screen';
import { CoachMealReceipt } from '../../components/CoachMealReceipt';
import { api, type ChatMessage } from '../../lib/api';
import { getErrorMessage } from '../../lib/useFocusedData';

const WELCOME: ChatMessage = {
  id: 'welcome', role: 'assistant', content: 'Tell me what you ate, how you trained, or ask about your plan.',
};
const PROMPTS = [
  'Can I play pickleball today?',
  'How many calories/protein left today?',
  'Log lunch: 2 roti, rajma, raita',
];

type Message = ChatMessage & { error?: boolean; newMeal?: boolean };

export default function ChatScreen() {
  const { meal } = useLocalSearchParams<{ meal?: string }>();
  const [mealLogging, setMealLogging] = useState(Boolean(meal));
  const [boot, setBoot] = useState<Awaited<ReturnType<typeof api.getChatBootstrap>> | null>(null);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Message>>(null);
  const composer = useRef<TextInput>(null);
  const inFlight = useRef(false);
  const followLatest = useRef(true);
  const historyRequest = useRef(0);

  useEffect(() => { if (meal) setMealLogging(true); }, [meal]);

  const reload = useCallback(async () => {
    if (inFlight.current) return;
    const request = ++historyRequest.current;
    setError('');
    try {
      const next = await api.getChatBootstrap();
      if (request !== historyRequest.current) return;
      const history = next.messages.filter((message) => message.content.trim());
      if (next.greeting) history.unshift({ ...WELCOME, content: next.greeting });
      setBoot(next);
      setMessages(history.length ? history : [WELCOME]);
    } catch (error) {
      if (request === historyRequest.current) setError(getErrorMessage(error, 'Could not load the conversation.'));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void reload();
    return () => { historyRequest.current++; };
  }, [reload]));

  const send = useCallback(async () => {
    const content = input.trim();
    if (!content || inFlight.current || !boot) return;
    inFlight.current = true;
    historyRequest.current++;
    followLatest.current = true;
    const id = `local-${Date.now()}`;
    setInput('');
    setSending(true);
    setMessages((current) => [...current, { id, role: 'user', content }]);
    try {
      const result = await api.chat(mealLogging ? `Log a meal: ${content}` : content);
      if (!result.response?.trim()) throw new Error('Coach returned an empty reply.');
      const { actions, mealId } = result.metadata;
      const savedMealId = Array.isArray(actions) && actions.includes('log_meal') && typeof mealId === 'string' ? mealId : undefined;
      setMessages((current) => [...current, { id: `${id}-reply`, role: 'assistant', content: result.response, mealId: savedMealId, newMeal: Boolean(savedMealId) }]);
      setMealLogging(false);
    } catch (error) {
      setMessages((current) => [...current, {
        id: `${id}-reply`,
        role: 'assistant',
        content: getErrorMessage(error, 'Could not finish this reply.'),
        error: true,
      }]);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }, [boot, input, mealLogging]);

  if (!boot) {
    return (
      <View style={[ui.screen, ui.screenContent]}>
        <LoadState label={error ? 'Could not open Coach' : 'Opening Coach…'} error={error} onRetry={reload} />
      </View>
    );
  }

  const suggestions = boot.suggestions.length ? [...new Set(boot.suggestions)].slice(0, 3) : PROMPTS;
  const canSend = !sending && Boolean(input.trim());

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}>
      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(message) => message.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) => {
          const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
          followLatest.current = contentSize.height - layoutMeasurement.height - contentOffset.y < 72;
        }}
        onContentSizeChange={() => {
          if (followLatest.current) list.current?.scrollToEnd({ animated: false });
        }}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.role === 'user' ? styles.userBubble : styles.coachBubble, item.error && styles.errorBubble]}>
            <Text style={[styles.speaker, item.role === 'user' && styles.userText]}>{item.role === 'user' ? 'You' : 'Coach'}</Text>
            <Text selectable style={[ui.body, item.role === 'user' && styles.userText, item.error && styles.errorText]}>
              {item.content}
            </Text>
            {item.mealId && <CoachMealReceipt mealId={item.mealId} initiallyOpen={Boolean(item.newMeal)} />}
          </View>
        )}
        ListFooterComponent={sending ? (
          <View style={styles.replying} accessibilityLiveRegion="polite">
            <ActivityIndicator color={palette.primary} />
            <Text style={ui.body}>Coach is replying…</Text>
          </View>
        ) : null}
      />

      <View style={styles.footer}>
        {error && <Notice tone="error">{error}</Notice>}
        {!input && !sending && !mealLogging && (
          <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={ui.wrap}>
            {suggestions.map((suggestion) => (
              <Chip key={suggestion} label={suggestion} onPress={() => {
                setInput(suggestion);
                composer.current?.focus();
              }} />
            ))}
          </ScrollView>
        )}
        <View style={styles.composer}>
          <TextInput
            ref={composer}
            accessibilityLabel="Message"
            placeholder={mealLogging ? 'Describe what you ate and how much' : 'Ask Coach or describe what you did'}
            placeholderTextColor={palette.muted}
            style={[ui.input, styles.input]}
            value={input}
            onChangeText={setInput}
            multiline
            editable={!sending}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            accessibilityState={{ disabled: !canSend }}
            style={[styles.send, !canSend && ui.disabled]}
            disabled={!canSend}
            onPress={send}
          >
            <Ionicons name="arrow-up" size={23} color={palette.surface} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 10 },
  bubble: { padding: 12, gap: 4, maxWidth: '90%', borderRadius: 15 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: palette.primary },
  coachBubble: { alignSelf: 'flex-start', backgroundColor: palette.surface, borderColor: palette.outline, borderWidth: 1 },
  errorBubble: { backgroundColor: palette.errorBg },
  errorText: { color: palette.error },
  userText: { color: palette.heroText },
  speaker: { fontSize: 12, fontWeight: '700', color: palette.primary },
  replying: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 8 },
  footer: { padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: palette.outline, backgroundColor: palette.surface },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, maxHeight: 130 },
  send: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.primary },
});
