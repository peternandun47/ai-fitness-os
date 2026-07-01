import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { CoachMessage } from './coach/CoachMessage';
import { CoachComposer } from './coach/CoachComposer';
import { TypingIndicator } from './coach/TypingIndicator';

interface Msg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isNew?: boolean;
  streaming?: boolean;
}

export function ProfileChatPanel({ onMemoryUpdate }: { onMemoryUpdate?: () => void }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  useEffect(() => {
    api
      .getProfileChatHistory()
      .then((res) => {
        const loaded = res.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
        }));
        if (!loaded.length) {
          loaded.push({
            id: 'welcome',
            role: 'assistant',
            content:
              'Tell me your goals, strength targets, or schedule. I will help translate them into profile fields. Save the form when we agree on numbers.',
          });
        }
        setMessages(loaded);
      })
      .catch(() => {
        setMessages([
          {
            id: 'welcome',
            role: 'assistant',
            content: 'Share your goals and I will help shape your profile.',
          },
        ]);
      })
      .finally(() => setBootLoading(false));
  }, []);

  const updateAssistant = useCallback((id: string, patch: Partial<Msg>) => {
    setMessages((m) => m.map((msg) => (msg.id === id ? { ...msg, ...patch } : msg)));
  }, []);

  const send = async (text: string) => {
    if (!text.trim() || loading || streamingId) return;

    const userMsg: Msg = { id: Date.now().toString(), role: 'user', content: text.trim(), isNew: true };
    const assistantId = (Date.now() + 1).toString();

    setMessages((m) => [
      ...m,
      userMsg,
      { id: assistantId, role: 'assistant', content: '', streaming: true, isNew: true },
    ]);
    setInput('');
    setLoading(true);
    setStreamingId(assistantId);
    scrollToBottom();

    try {
      await api.profileChatStream(text.trim(), {
        onToken: (token) => {
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId ? { ...msg, content: msg.content + token } : msg
            )
          );
          scrollToBottom('auto');
        },
        onError: (err) => {
          updateAssistant(assistantId, { content: err, streaming: false });
        },
        onDone: (res) => {
          updateAssistant(assistantId, { streaming: false });
          setStreamingId(null);
          if (res.memoryApplied?.length) onMemoryUpdate?.();
        },
      });
    } catch (e) {
      updateAssistant(assistantId, { content: `Error: ${e}`, streaming: false });
      setStreamingId(null);
    } finally {
      setLoading(false);
    }
  };

  const composerBusy = loading || streamingId != null;

  if (bootLoading) {
    return (
      <div className="profile-coach-panel profile-coach-loading">
        <p>Loading coach…</p>
      </div>
    );
  }

  return (
    <div className="profile-coach-panel coach-panel">
      <div className="profile-coach-head">
        <p className="ui-eyebrow">Coach</p>
        <h2 className="profile-coach-title">Profile coach</h2>
        <p className="profile-coach-sub">Discuss goals and plans. Durable context saves to memory when we agree.</p>
      </div>

      <div className="coach-messages profile-coach-messages">
        {messages.map((m) => (
          <CoachMessage
            key={m.id}
            role={m.role}
            content={m.content}
            isNew={m.isNew}
            animateAssistant={false}
            isStreaming={m.streaming}
          />
        ))}
        {loading && !streamingId && (
          <div className="coach-msg coach-msg-assistant coach-msg-enter">
            <div className="coach-avatar" aria-hidden>
              <img src="/branding/apex-icon.png" alt="" width={34} height={34} />
            </div>
            <div className="coach-msg-body">
              <div className="coach-msg-label sr-only">Coach</div>
              <TypingIndicator />
            </div>
          </div>
        )}
        <div ref={bottomRef} className="coach-messages-anchor" />
      </div>

      <div className="coach-footer profile-coach-footer">
        <CoachComposer
          value={input}
          onChange={setInput}
          onSend={send}
          disabled={composerBusy}
          busy={composerBusy}
        />
      </div>
    </div>
  );
}
