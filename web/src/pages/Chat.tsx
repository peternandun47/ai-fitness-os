import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { api, type ChatMessagePayload, type TodayResponse } from '../lib/api';
import { ChatSkeleton } from '../components/ChatSkeleton';
import { CoachMessage } from '../components/coach/CoachMessage';
import { CoachComposer } from '../components/coach/CoachComposer';
import { TypingIndicator } from '../components/coach/TypingIndicator';
import { ContextBar } from '../components/ui/ContextBar';
import { Alert } from '../components/ui/Alert';

interface Msg extends ChatMessagePayload {
  isNew?: boolean;
  streaming?: boolean;
}

function parseChatMetadata(metadata: Record<string, unknown> | undefined): Partial<Msg> {
  if (!metadata) return {};
  const activityNotes = Array.isArray(metadata.activityNotes)
    ? metadata.activityNotes.filter((n): n is string => typeof n === 'string')
    : undefined;
  const weeklyReviewText =
    typeof metadata.weeklyReviewText === 'string' ? metadata.weeklyReviewText : undefined;
  const weeklyReviewActions = metadata.weeklyReviewActions;
  const actions = Array.isArray(weeklyReviewActions)
    ? (weeklyReviewActions as Msg['actions'])
    : undefined;
  return { activityNotes, weeklyReviewText, actions };
}

export default function ChatPage() {
  const location = useLocation();
  const prefill = (location.state as { prefill?: string } | null)?.prefill;

  const [messages, setMessages] = useState<Msg[]>([]);
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [input, setInput] = useState(prefill ?? '');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [todayLoading, setTodayLoading] = useState(true);
  const [error, setError] = useState('');
  const [streamingId, setStreamingId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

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
          activityNotes: m.activityNotes,
          weeklyReviewText: m.weeklyReviewText,
          actions: m.actions,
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

    api
      .getToday({ brief: 'fast' })
      .then((todayData) => {
        if (!cancelled) setToday(todayData);
      })
      .catch(() => {
        /* context bar is optional on first paint */
      })
      .finally(() => {
        if (!cancelled) setTodayLoading(false);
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
        onMeta: (metadata) => {
          updateAssistant(assistantId, parseChatMetadata(metadata));
        },
        onError: (err) => {
          updateAssistant(assistantId, { content: err, streaming: false });
        },
        onDone: () => {
          updateAssistant(assistantId, { streaming: false });
          setStreamingId(null);
        },
      });
      const todayData = await api.getToday({ brief: 'fast' });
      setToday(todayData);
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
      <div className="coach-panel">
        {today ? (
          <ContextBar today={today} />
        ) : todayLoading ? (
          <div className="coach-context-bar" aria-hidden>
            <div className="skeleton" style={{ height: 48, width: '100%', borderRadius: 8 }} />
          </div>
        ) : null}

        <div className="coach-messages" ref={messagesRef}>
          {messages.map((m) => (
            <CoachMessage
              key={m.id}
              role={m.role}
              content={m.content}
              isNew={m.isNew}
              isStreaming={m.streaming}
            >
              {m.role === 'assistant' && (
                <>
                  {m.weeklyReviewText && !m.streaming && (
                    <div className="coach-activity-panel coach-activity-panel-enter">
                      {m.weeklyReviewText.split('\n').map((line, i) => (
                        <p key={i} className={line.startsWith('**') ? 'coach-activity-panel-heading' : undefined}>
                          {line.replace(/\*\*/g, '')}
                        </p>
                      ))}
                    </div>
                  )}
                  {m.activityNotes && m.activityNotes.length > 0 && (
                    <div className="coach-activity-notes coach-activity-notes-enter">
                      {m.activityNotes.map((note, i) => (
                        <span key={i} className="coach-activity-chip">
                          {note}
                        </span>
                      ))}
                    </div>
                  )}
                  {m.actions && m.actions.length > 0 && !m.streaming && (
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
                </>
              )}
            </CoachMessage>
          ))}

          {loading && !streamingId && (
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
