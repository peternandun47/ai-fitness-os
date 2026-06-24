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
}

export function ProfileChatPanel({ onMemoryUpdate }: { onMemoryUpdate?: () => void }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [typingMessageId, setTypingMessageId] = useState<string | null>(null);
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
              'Tell me your goals, strength targets, or schedule. I will help translate them into profile fields — save the form when we agree on numbers.',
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

  const send = async (text: string) => {
    if (!text.trim() || loading || typingMessageId) return;

    const userMsg: Msg = { id: Date.now().toString(), role: 'user', content: text.trim(), isNew: true };
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setLoading(true);
    scrollToBottom();

    try {
      const res = await api.profileChat(text.trim());
      const assistantId = (Date.now() + 1).toString();
      setMessages((m) => [
        ...m,
        { id: assistantId, role: 'assistant', content: res.response, isNew: true },
      ]);
      setTypingMessageId(assistantId);
      if (res.memoryApplied?.length) onMemoryUpdate?.();
    } catch (e) {
      const errId = (Date.now() + 1).toString();
      setMessages((m) => [
        ...m,
        { id: errId, role: 'assistant', content: `Error: ${e}`, isNew: true },
      ]);
      setTypingMessageId(errId);
    } finally {
      setLoading(false);
    }
  };

  const composerBusy = loading || typingMessageId != null;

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
        <p className="profile-coach-sub">Discuss goals and plans — durable context saves to memory when we agree.</p>
      </div>

      <div className="coach-messages profile-coach-messages">
        {messages.map((m) => (
          <CoachMessage
            key={m.id}
            role={m.role}
            content={m.content}
            isNew={m.isNew}
            animateAssistant={m.role === 'assistant' && m.id === typingMessageId}
            onTypewriterComplete={() => {
              setTypingMessageId((current) => (current === m.id ? null : current));
              scrollToBottom();
            }}
            onTypewriterTick={() => scrollToBottom('auto')}
          />
        ))}
        {loading && (
          <div className="coach-msg coach-msg-assistant coach-msg-enter">
            <div className="coach-avatar" aria-hidden>AF</div>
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
