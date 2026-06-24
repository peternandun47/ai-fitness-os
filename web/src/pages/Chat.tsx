import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { api, type TodayResponse } from '../lib/api';
import { ChatSkeleton } from '../components/ChatSkeleton';
import { CoachMessage } from '../components/coach/CoachMessage';
import { CoachComposer } from '../components/coach/CoachComposer';
import { TypingIndicator } from '../components/coach/TypingIndicator';
import { ContextBar } from '../components/ui/ContextBar';
import { Alert } from '../components/ui/Alert';

interface Msg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isNew?: boolean;
  actions?: Array<{ type: string; label: string; weekStartDate?: string; calorieChange?: number }>;
}

export default function ChatPage() {
  const location = useLocation();
  const prefill = (location.state as { prefill?: string } | null)?.prefill;

  const [messages, setMessages] = useState<Msg[]>([]);
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [input, setInput] = useState(prefill ?? '');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [error, setError] = useState('');
  const [typingMessageId, setTypingMessageId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  useEffect(() => {
    Promise.all([api.getChatBootstrap(), api.getToday()])
      .then(([boot, todayData]) => {
        const loaded: Msg[] = boot.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
        }));
        if (boot.greeting) {
          loaded.unshift({ id: 'greeting', role: 'assistant', content: boot.greeting });
        }
        setMessages(loaded);
        setToday(todayData);
      })
      .catch((e) => setError(String(e)))
      .finally(() => setBootLoading(false));
  }, []);

  useEffect(() => {
    if (!bootLoading) scrollToBottom('auto');
  }, [bootLoading, scrollToBottom]);

  const send = async (text: string) => {
    if (!text.trim() || loading || typingMessageId) return;

    const userMsg: Msg = {
      id: Date.now().toString(),
      role: 'user',
      content: text.trim(),
      isNew: true,
    };
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setLoading(true);
    scrollToBottom();

    try {
      const res = await api.chat(text.trim());
      const actions = Array.isArray(res.metadata?.actions)
        ? (res.metadata.actions as Msg['actions'])
        : undefined;
      const assistantId = (Date.now() + 1).toString();
      setMessages((m) => [
        ...m,
        {
          id: assistantId,
          role: 'assistant',
          content: res.response,
          actions,
          isNew: true,
        },
      ]);
      setTypingMessageId(assistantId);
      const todayData = await api.getToday();
      setToday(todayData);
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

  if (bootLoading) return <ChatSkeleton />;
  if (error) return <Alert tone="error">{error}</Alert>;

  return (
    <div className="coach-page coach-page-ambient">
      <div className="coach-panel">
        {today && <ContextBar today={today} />}

        <div className="coach-messages" ref={messagesRef}>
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
            >
              {m.role === 'assistant' &&
                m.actions &&
                m.actions.length > 0 &&
                typingMessageId !== m.id && (
                  <div className="coach-msg-actions coach-msg-actions-enter">
                    {m.actions.map((action) => (
                      <button
                        key={action.type}
                        type="button"
                        className="coach-action-btn"
                        onClick={() => send('approve adjustment')}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                )}
            </CoachMessage>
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

        <div className="coach-footer">
          <CoachComposer
            value={input}
            onChange={setInput}
            onSend={send}
            disabled={composerBusy}
            busy={composerBusy}
            autoFocus={Boolean(prefill)}
          />
        </div>
      </div>
    </div>
  );
}
