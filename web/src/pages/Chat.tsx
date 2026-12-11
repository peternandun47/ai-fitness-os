import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, type ChatMessagePayload } from '../lib/api';
import { BrandLogo } from '../components/BrandLogo';
import { ChatSkeleton } from '../components/ChatSkeleton';
import { CoachMessage } from '../components/coach/CoachMessage';
import { CoachComposer } from '../components/coach/CoachComposer';
import { CoachMealReceipt } from '../components/coach/CoachMealReceipt';
import { TypingIndicator } from '../components/coach/TypingIndicator';
import { LoadError } from '../components/ui/LoadError';

interface Msg extends ChatMessagePayload {
  isNew?: boolean;
  streaming?: boolean;
}

export default function ChatPage() {
  const location = useLocation();
  const state = location.state as { prefill?: string; mealLogging?: boolean } | null;
  const prefill = state?.prefill;

  const [messages, setMessages] = useState<Msg[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [input, setInput] = useState(prefill ?? '');
  const [mealLogging, setMealLogging] = useState(Boolean(state?.mealLogging));
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState('');
  const [retry, setRetry] = useState(0);
  const [atLatest, setAtLatest] = useState(true);
  const [announcement, setAnnouncement] = useState('');
  const sending = useRef(false);
  const pinned = useRef(true);
  const feed = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefill) setInput(prefill);
    setMealLogging(Boolean(state?.mealLogging));
  }, [location.key, prefill, state?.mealLogging]);

  useEffect(() => {
    let cancelled = false;
    api.getChatBootstrap()
      .then((boot) => {
        if (cancelled) return;
        const loaded: Msg[] = boot.messages.filter((message) => message.content.trim());
        if (boot.greeting) loaded.unshift({ id: 'greeting', role: 'assistant', content: boot.greeting });
        setMessages(loaded);
        setSuggestions([...new Set(boot.suggestions.filter((suggestion) => suggestion.trim()))].slice(0, 3));
      })
      .catch((e) => {
        if (!cancelled) setBootError(e instanceof Error ? e.message : 'Could not load your conversation.');
      })
      .finally(() => {
        if (!cancelled) setBootLoading(false);
      });
    return () => { cancelled = true; };
  }, [retry]);

  const keepLatestVisible = useCallback(() => {
    if (feed.current && pinned.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, []);

  useLayoutEffect(keepLatestVisible, [messages, bootLoading, keepLatestVisible]);

  const jumpToLatest = () => {
    pinned.current = true;
    setAtLatest(true);
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  };

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || sending.current) return;
    sending.current = true;
    const id = 'local-' + Date.now();
    const assistantId = id + '-reply';
    jumpToLatest();
    setMessages((current) => [
      ...current,
      { id, role: 'user', content, isNew: true },
      { id: assistantId, role: 'assistant', content: '', streaming: true, isNew: true },
    ]);
    setInput('');
    setLoading(true);
    setAnnouncement('Coach is replying.');

    try {
      const result = await api.chatStream(mealLogging ? `Log a meal: ${content}` : content, {
        onToken: (token) => setMessages((current) => current.map((msg) =>
          msg.id === assistantId ? { ...msg, content: msg.content + token } : msg
        )),
      });
      const { actions, mealId } = result.metadata;
      const savedMealId = Array.isArray(actions) && actions.includes('log_meal') && typeof mealId === 'string' ? mealId : undefined;
      setMessages((current) => current.map((msg) => msg.id === assistantId
        ? { ...msg, content: result.response || msg.content, streaming: false, mealId: savedMealId }
        : msg));
      setAnnouncement('Coach replied.');
      setMealLogging(false);
    } catch (e) {
      const detail = e instanceof Error ? e.message : 'The reply was interrupted.';
      setMessages((current) => current.map((msg) => msg.id === assistantId
        ? { ...msg, content: 'Error: ' + detail, streaming: false }
        : msg));
      setAnnouncement('Coach could not finish the reply.');
    } finally {
      sending.current = false;
      setLoading(false);
    }
  };

  if (bootLoading) return <ChatSkeleton />;
  if (bootError) return (
    <LoadError title="Could not load Coach" message={bootError} onRetry={() => {
      setBootError('');
      setBootLoading(true);
      setRetry((n) => n + 1);
    }} />
  );

  return (
    <div className="coach-page coach-page-ambient">
      <div className="coach-panel coach-panel-chat-only">
        <header className="coach-workspace-heading">
          <BrandLogo size={34} alt="" />
          <h1>Coach</h1>
        </header>
        <div
          ref={feed}
          className="coach-messages"
          role="region"
          aria-label="Coach conversation"
          tabIndex={0}
          onScroll={(event) => {
            const el = event.currentTarget;
            pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
            setAtLatest(pinned.current);
          }}
        >
          {messages.map((m) => m.streaming && !m.content ? (
            <div className="coach-msg coach-msg-assistant" key={m.id}>
              <div className="coach-avatar" aria-hidden><BrandLogo size={34} alt="" /></div>
              <TypingIndicator />
            </div>
          ) : (
            <CoachMessage key={m.id} role={m.role} content={m.content} isNew={m.isNew} isStreaming={m.streaming}>
              {m.mealId && <CoachMealReceipt key={m.mealId} mealId={m.mealId} initiallyOpen={m.isNew} onLayout={keepLatestVisible} />}
            </CoachMessage>
          ))}
        </div>

        <div className="coach-footer">
          {!atLatest && <button className="ui-btn coach-latest" type="button" onClick={jumpToLatest}>Jump to latest ↓</button>}
          {suggestions.length > 0 && !input && !loading && (
            <div className="coach-quick-actions" role="group" aria-label="Suggested prompts">
              {suggestions.map((suggestion) => (
                <button className="coach-quick-btn" key={suggestion} type="button" onClick={() => setInput(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          <p className="sr-only" role="status">{announcement}</p>
          <CoachComposer
            value={input}
            onChange={setInput}
            onSend={send}
            disabled={loading}
            busy={loading}
            placeholder={mealLogging ? 'Describe what you ate and how much' : 'Ask a question or describe what you did'}
            autoFocus={Boolean(prefill) || mealLogging}
          />
        </div>
      </div>
    </div>
  );
}
