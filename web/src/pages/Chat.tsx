import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { api, type TodayResponse } from '../lib/api';
import { ChatSkeleton } from '../components/ChatSkeleton';

interface Msg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_PROMPTS = [
  { label: 'Log food', text: 'Lunch: dal, roti, curd' },
  { label: 'Log workout', text: 'Upper body: bench 4x8 at 80kg, rows 3x10' },
  { label: 'Log soreness', text: 'Quads are pretty sore today, about 6/10' },
  { label: 'Can I train?', text: 'Should I train hard today?' },
];

function formatResponse(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/^• /gm, '<span class="chat-bullet">•</span> ')
    .replace(/\n/g, '<br />');
}

function isLogConfirmation(content: string): boolean {
  return /^Logged (meal|workout|soreness)/i.test(content.trim());
}

function isErrorMessage(content: string): boolean {
  return content.trimStart().startsWith('Error:');
}

export default function ChatPage() {
  const location = useLocation();
  const prefill = (location.state as { prefill?: string } | null)?.prefill;

  const [messages, setMessages] = useState<Msg[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [input, setInput] = useState(prefill ?? '');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [error, setError] = useState('');

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
        setSuggestions(boot.suggestions);
        setToday(todayData);
      })
      .catch((e) => setError(String(e)))
      .finally(() => setBootLoading(false));
  }, []);

  useEffect(() => {
    if (prefill) textareaRef.current?.focus();
  }, [prefill]);

  const send = async (text: string) => {
    if (!text.trim() || loading) return;

    const userMsg: Msg = { id: Date.now().toString(), role: 'user', content: text.trim() };
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.chat(text.trim());
      setMessages((m) => [...m, { id: (Date.now() + 1).toString(), role: 'assistant', content: res.response }]);
      const [boot, todayData] = await Promise.all([api.getChatBootstrap(), api.getToday()]);
      setSuggestions(boot.suggestions);
      setToday(todayData);
    } catch (e) {
      setMessages((m) => [...m, { id: (Date.now() + 1).toString(), role: 'assistant', content: `Error: ${e}` }]);
    } finally {
      setLoading(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }
  };

  const showQuickStart = messages.length <= 1;

  if (bootLoading) return <ChatSkeleton />;
  if (error) return <div className="alert alert-error">{error}</div>;

  return (
    <div className="coach-page">
      <header className="coach-header">
        <div className="coach-header-main">
          <h1 className="coach-title">Coach</h1>
          <p className="coach-subtitle">Log food, workouts, soreness. Ask what to do today.</p>
        </div>
        {today && (
          <div className="coach-context">
            <span className="coach-context-chip coach-context-calories">
              {today.nutrition.caloriesRemaining} kcal left
            </span>
            <span className="coach-context-chip coach-context-protein">
              {today.nutrition.proteinRemaining}g protein left
            </span>
            <span className={`coach-context-chip coach-context-${today.verdict}`}>
              {today.verdict.replace(/_/g, ' ')}
            </span>
          </div>
        )}
      </header>

      <div className="coach-panel">
        <div className="coach-messages">
          {messages.map((m) => (
            <div key={m.id} className={`coach-msg coach-msg-${m.role}`}>
              {m.role === 'assistant' && (
                <div className="coach-avatar" aria-hidden>AF</div>
              )}
              <div className="coach-msg-body">
                <div className="coach-msg-label">{m.role === 'user' ? 'You' : 'Coach'}</div>
                {m.role === 'user' ? (
                  <div className="coach-bubble coach-bubble-user">{m.content}</div>
                ) : (
                  <div
                    className={[
                      'coach-bubble',
                      'coach-bubble-assistant',
                      isLogConfirmation(m.content) ? 'coach-bubble-log' : '',
                      isErrorMessage(m.content) ? 'coach-bubble-error' : '',
                    ].filter(Boolean).join(' ')}
                    dangerouslySetInnerHTML={{ __html: formatResponse(m.content) }}
                  />
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="coach-msg coach-msg-assistant">
              <div className="coach-avatar" aria-hidden>AF</div>
              <div className="coach-msg-body">
                <div className="coach-msg-label">Coach</div>
                <div className="coach-bubble coach-bubble-assistant coach-typing">
                  <span className="coach-typing-dot" />
                  <span className="coach-typing-dot" />
                  <span className="coach-typing-dot" />
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        <div className="coach-footer">
          {showQuickStart && (
            <div className="coach-quick-actions">
              {QUICK_PROMPTS.map(({ label, text }) => (
                <button key={label} type="button" className="coach-quick-btn" onClick={() => send(text)}>
                  {label}
                </button>
              ))}
            </div>
          )}

          {suggestions.length > 0 && (
            <div className="coach-suggestions">
              <span className="coach-suggestions-label">Suggested</span>
              <div className="coach-suggestion-list">
                {suggestions.map((q) => (
                  <button key={q} type="button" className="coach-suggestion" onClick={() => send(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="coach-composer">
            <textarea
              ref={textareaRef}
              className="coach-input"
              placeholder="Log a meal, workout, soreness, or ask a question…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              disabled={loading}
              rows={1}
            />
            <button
              type="button"
              className="coach-send"
              onClick={() => send(input)}
              disabled={loading || !input.trim()}
              aria-label="Send message"
            >
              {loading ? '…' : '↑'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
