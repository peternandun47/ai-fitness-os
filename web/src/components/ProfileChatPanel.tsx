import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

interface Msg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const PROFILE_PROMPTS = [
  'Help me set calories for a lean bulk',
  'My squat goal is 140kg by December',
  'I travel often — how should my plan adapt?',
];

function formatResponse(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/^• /gm, '<span class="chat-bullet">•</span> ')
    .replace(/\n/g, '<br />');
}

export function ProfileChatPanel({ onMemoryUpdate }: { onMemoryUpdate?: () => void }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
    if (!text.trim() || loading) return;

    const userMsg: Msg = { id: Date.now().toString(), role: 'user', content: text.trim() };
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.profileChat(text.trim());
      setMessages((m) => [
        ...m,
        { id: (Date.now() + 1).toString(), role: 'assistant', content: res.response },
      ]);
      if (res.memoryApplied?.length) onMemoryUpdate?.();
    } catch (e) {
      setMessages((m) => [
        ...m,
        { id: (Date.now() + 1).toString(), role: 'assistant', content: `Error: ${e}` },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  };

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
        <h2 className="profile-coach-title">Profile coach</h2>
        <p className="profile-coach-sub">Discuss goals and plans. Durable context saves to memory.</p>
      </div>

      <div className="coach-messages profile-coach-messages">
        {messages.map((m) => (
          <div key={m.id} className={`coach-msg${m.role === 'user' ? ' coach-msg-user' : ''}`}>
            {m.role === 'assistant' && <div className="coach-avatar" aria-hidden>AF</div>}
            <div className="coach-msg-body">
              <div className="coach-msg-label">{m.role === 'user' ? 'You' : 'Coach'}</div>
              <div className={`coach-bubble coach-bubble-${m.role === 'user' ? 'user' : 'assistant'}`}>
                {m.role === 'assistant' ? (
                  <div dangerouslySetInnerHTML={{ __html: formatResponse(m.content) }} />
                ) : (
                  m.content
                )}
              </div>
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

      {messages.length <= 2 && (
        <div className="profile-coach-prompts">
          {PROFILE_PROMPTS.map((p) => (
            <button key={p} type="button" className="coach-quick-btn" onClick={() => send(p)}>
              {p}
            </button>
          ))}
        </div>
      )}

      <div className="coach-footer profile-coach-footer">
        <div className="coach-composer">
          <textarea
            ref={textareaRef}
            className="coach-input"
            rows={2}
            placeholder="Goals, strength targets, schedule, calorie questions…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            disabled={loading}
          />
          <button
            type="button"
            className="coach-send"
            onClick={() => send(input)}
            disabled={loading || !input.trim()}
            aria-label="Send"
          >
            {loading ? '…' : '↑'}
          </button>
        </div>
      </div>
    </div>
  );
}
