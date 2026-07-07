import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { api, type ChatMessagePayload } from '../lib/api';
import { ChatSkeleton } from '../components/ChatSkeleton';
import { CoachMessage } from '../components/coach/CoachMessage';
import { CoachComposer } from '../components/coach/CoachComposer';
import { TypingIndicator } from '../components/coach/TypingIndicator';
import { Alert } from '../components/ui/Alert';

interface Msg extends ChatMessagePayload {
  isNew?: boolean;
  streaming?: boolean;
}

export default function ChatPage() {
  const location = useLocation();
  const prefill = (location.state as { prefill?: string } | null)?.prefill;

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState(prefill ?? '');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [error, setError] = useState('');
  const [streamingId, setStreamingId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  useEffect(() => {
    let cancelled = false;

    api
      .getChatBootstrap()
      .then((boot) => {
        if (cancelled) return;
        const loaded: Msg[] = boot.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
        }));
        if (boot.greeting) {
          loaded.unshift({ id: 'greeting', role: 'assistant', content: boot.greeting });
        }
        setMessages(loaded);
        setBootLoading(false);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      })
      .finally(() => {
        if (!cancelled) setBootLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!bootLoading) scrollToBottom('auto');
  }, [bootLoading, scrollToBottom]);

  const updateAssistant = useCallback((id: string, patch: Partial<Msg>) => {
    setMessages((m) => m.map((msg) => (msg.id === id ? { ...msg, ...patch } : msg)));
  }, []);

  const send = async (text: string) => {
    if (!text.trim() || loading || streamingId) return;

    const userMsg: Msg = {
      id: Date.now().toString(),
      role: 'user',
      content: text.trim(),
      isNew: true,
    };
    const assistantId = (Date.now() + 1).toString();

    setMessages((m) => [
      ...m,
      userMsg,
      {
        id: assistantId,
        role: 'assistant',
        content: '',
        streaming: true,
        isNew: true,
      },
    ]);
    setInput('');
    setLoading(true);
    setStreamingId(assistantId);
    scrollToBottom();

    try {
      await api.chatStream(text.trim(), {
        onToken: (token) => {
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId ? { ...msg, content: msg.content + token } : msg
            )
          );
          scrollToBottom('auto');
        },
        onMeta: () => {},
        onError: (err) => {
          updateAssistant(assistantId, { content: err, streaming: false });
        },
        onDone: () => {
          updateAssistant(assistantId, { streaming: false });
          setStreamingId(null);
        },
      });
    } catch (e) {
      updateAssistant(assistantId, {
        content: `Error: ${e}`,
        streaming: false,
      });
      setStreamingId(null);
    } finally {
      setLoading(false);
    }
  };

  const composerBusy = loading || streamingId != null;

  if (bootLoading) return <ChatSkeleton />;
  if (error) return <Alert tone="error">{error}</Alert>;

  return (
    <div className="coach-page coach-page-ambient">
      <div className="coach-panel coach-panel-chat-only">
        <div className="coach-messages">
          {messages.map((m) => (
            <CoachMessage
              key={m.id}
              role={m.role}
              content={m.content}
              isNew={m.isNew}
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
