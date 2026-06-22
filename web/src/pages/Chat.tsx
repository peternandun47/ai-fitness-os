import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { api } from '../lib/api';



interface Msg {

  id: string;

  role: 'user' | 'assistant';

  content: string;

}



function formatResponse(text: string) {

  return text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

}



export default function ChatPage() {
  const location = useLocation();
  const prefill = (location.state as { prefill?: string } | null)?.prefill;

  const [messages, setMessages] = useState<Msg[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [input, setInput] = useState(prefill ?? '');

  const [loading, setLoading] = useState(false);

  const [bootLoading, setBootLoading] = useState(true);

  const [error, setError] = useState('');

  const bottomRef = useRef<HTMLDivElement>(null);



  useEffect(() => {

    api.getChatBootstrap()

      .then((boot) => {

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

      })

      .catch((e) => setError(String(e)))

      .finally(() => setBootLoading(false));

  }, []);



  const send = async (text: string) => {

    if (!text.trim() || loading) return;

    const userMsg: Msg = { id: Date.now().toString(), role: 'user', content: text.trim() };

    setMessages((m) => [...m, userMsg]);

    setInput('');

    setLoading(true);

    try {

      const res = await api.chat(text.trim());

      setMessages((m) => [...m, { id: (Date.now() + 1).toString(), role: 'assistant', content: res.response }]);

      const boot = await api.getChatBootstrap();

      setSuggestions(boot.suggestions);

    } catch (e) {

      setMessages((m) => [...m, { id: (Date.now() + 1).toString(), role: 'assistant', content: `Error: ${e}` }]);

    } finally {

      setLoading(false);

      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);

    }

  };



  if (bootLoading) return <div className="page-loading">Loading coach…</div>;

  if (error) return <div className="alert alert-error">{error}</div>;



  return (

    <>

      <header className="page-header">

        <div>

          <p className="eyebrow">Coach</p>

          <h1 className="page-title">Decision chat</h1>

          <p className="page-subtitle">Structured logging and context-aware recommendations.</p>

        </div>

      </header>



      <div className="card chat-panel">

        <div className="chat-messages">

          {messages.map((m) => (

            <div key={m.id} className={`chat-msg ${m.role}`}>

              <div className="chat-msg-label">{m.role === 'user' ? 'You' : 'Coach'}</div>

              {m.role === 'user' ? (

                <div className="chat-bubble">{m.content}</div>

              ) : (

                <div className="chat-bubble" dangerouslySetInnerHTML={{ __html: formatResponse(m.content) }} />

              )}

            </div>

          ))}

          <div ref={bottomRef} />

        </div>



        {suggestions.length > 0 && (

          <div className="suggestions">

            {suggestions.map((q) => (

              <button key={q} type="button" className="suggestion" onClick={() => send(q)}>

                {q}

              </button>

            ))}

          </div>

        )}



        <div className="chat-input-area">

          <textarea

            className="textarea"

            placeholder="Message coach…"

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

          <button type="button" className="btn btn-primary" onClick={() => send(input)} disabled={loading}>

            {loading ? '…' : 'Send'}

          </button>

        </div>

      </div>

    </>

  );

}


