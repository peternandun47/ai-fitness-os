import { useState, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../lib/api';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
}

const QUICK_PROMPTS = [
  'Can I play pickleball today?',
  'How many calories/protein left today?',
  'How do I rescue this idli-sambar lunch?',
  'Log lunch: 2 roti, rajma, raita',
];

export default function ChatScreen() {
  const [messages, setMessages] = useState<Message[]>([
    { id: '0', role: 'assistant', content: 'Tell me what you ate, how you trained, or ask whether you should train today.' },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const listRef = useRef<FlatList>(null);

  const scrollToEnd = () => {
    setTimeout(() => listRef.current?.scrollToEnd(), 100);
  };

  const send = async (text: string) => {
    if (!text.trim() || loading || streamingId) return;

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: text.trim() };
    const assistantId = (Date.now() + 1).toString();

    setMessages((m) => [
      ...m,
      userMsg,
      { id: assistantId, role: 'assistant', content: '', streaming: true },
    ]);
    setInput('');
    setLoading(true);
    setStreamingId(assistantId);
    scrollToEnd();

    try {
      await api.chatStream(text.trim(), {
        onToken: (token) => {
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId ? { ...msg, content: msg.content + token } : msg
            )
          );
          scrollToEnd();
        },
        onError: (err) => {
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId ? { ...msg, content: err, streaming: false } : msg
            )
          );
        },
        onDone: () => {
          setMessages((m) =>
            m.map((msg) => (msg.id === assistantId ? { ...msg, streaming: false } : msg))
          );
          setStreamingId(null);
        },
      });
    } catch (e) {
      setMessages((m) =>
        m.map((msg) =>
          msg.id === assistantId
            ? { ...msg, content: `Error: ${e}`, streaming: false }
            : msg
        )
      );
      setStreamingId(null);
    } finally {
      setLoading(false);
      scrollToEnd();
    }
  };

  const busy = loading || streamingId != null;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.role === 'user' ? styles.userBubble : styles.assistantBubble]}>
            <Text style={[styles.bubbleText, item.role === 'user' && styles.userText]}>
              {item.content || (item.streaming ? '…' : '')}
            </Text>
          </View>
        )}
      />

      <View style={styles.quickRow}>
        {QUICK_PROMPTS.map((p) => (
          <TouchableOpacity key={p} style={styles.chip} onPress={() => send(p)} disabled={busy}>
            <Text style={styles.chipText} numberOfLines={1}>{p.slice(0, 28)}...</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Log food, workout, or ask coach..."
          multiline
          editable={!busy}
        />
        <TouchableOpacity style={styles.sendBtn} onPress={() => send(input)} disabled={busy}>
          <Ionicons name="send" size={20} color="#fff" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  list: { padding: 16, paddingBottom: 8 },
  bubble: { maxWidth: '85%', padding: 12, borderRadius: 16, marginBottom: 10 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#2563eb' },
  assistantBubble: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb' },
  bubbleText: { fontSize: 15, color: '#111', lineHeight: 22 },
  userText: { color: '#fff' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 6 },
  chip: { backgroundColor: '#e0e7ff', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, marginBottom: 4 },
  chipText: { fontSize: 11, color: '#3730a3' },
  inputRow: { flexDirection: 'row', padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: '#e5e7eb', backgroundColor: '#fff' },
  input: { flex: 1, backgroundColor: '#f3f4f6', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, maxHeight: 100 },
  sendBtn: { backgroundColor: '#2563eb', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
