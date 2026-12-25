import React, { useEffect, useRef, useState } from 'react';
import { Flame, Send, Shield, Sparkles } from 'lucide-react';
import { api, connectChat } from './api';

// Merge by id: history, the socket and the POST reply can all deliver the same message.
const merge = (list, incoming) => {
  const byId = new Map(list.map((m) => [m.id, m]));
  incoming.forEach((m) => byId.set(m.id, m));
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-100);
};

const timeOf = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function Chat({ matchId, user }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [history, setHistory] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const listRef = useRef(null);

  useEffect(() => {
    let alive = true;
    let ws;
    let retry;
    setMessages([]);
    setHistory('loading');

    const add = (incoming) => alive && setMessages((list) => merge(list, incoming));

    const open = () => {
      ws = connectChat(matchId, (m) => add([m]));

      // Load history once connected, which also fills any gap after a reconnect.
      ws.onopen = () => {
        if (!alive) return;
        setConnected(true);
        api(`/api/matches/${matchId}/chat`)
          .then((d) => {
            add(d.messages);
            if (alive) setHistory('ready');
          })
          .catch(() => alive && setHistory('error'));
      };

      ws.onclose = () => {
        if (!alive) return;
        setHistory((h) => (h === 'loading' ? 'error' : h));
        setConnected(false);
        retry = setTimeout(open, 1800);
      };
    };

    open();

    return () => {
      alive = false;
      clearTimeout(retry);
      ws.close();
    };
  }, [matchId, attempt]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;

    setSending(true);
    setError('');

    try {
      const d = await api(`/api/matches/${matchId}/chat`, { method: 'POST', body: { text } });
      setMessages((list) => merge(list, [d.message]));
      setDraft('');
    } catch (e) {
      // The draft stays in the box so the fan can edit it or retry.
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="chat-layout">
      <section className="panel chat-panel">
        <div className="chat-head">
          <div>
            <div className="section-kicker">THE FAN ZONE</div>
            <h3>Match day conversations</h3>
            <small>
              <span className="live-pulse" /> {connected ? 'Live' : 'Reconnecting…'}
            </small>
          </div>
        </div>

        <div className="chat-notice">
          <Shield size={15} /> Keep it fun. Be respectful. Messages are moderated.
        </div>

        <div className="chat-messages" ref={listRef} aria-live="polite">
          {!messages.length && history === 'loading' && <p className="empty-note">Loading messages…</p>}
          {!messages.length && history === 'ready' && <p className="empty-note">No messages yet. Start the chat.</p>}
          {history === 'error' && (
            <div className="empty-note" role="alert">
              <p>Messages could not be loaded.</p>
              <button className="outline-btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
            </div>
          )}

          {messages.map((m) => (
            <div className={`chat-message ${m.userId === user.id ? 'own' : ''}`} key={m.id}>
              <div className="chat-avatar">{m.name[0]}</div>
              <div className="chat-bubble">
                <div>
                  <b>{m.name}</b>
                  <small>{timeOf(m.createdAt)}</small>
                </div>
                <p>{m.text}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="chat-compose">
          <input
            value={draft}
            maxLength={500}
            onChange={(e) => {
              setDraft(e.target.value);
              setError('');
            }}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && send()}
            placeholder="Say something about the match…"
            aria-label="Chat message"
          />
          <button onClick={send} disabled={!draft.trim() || sending} aria-label="Send message">
            <Send size={17} />
          </button>
        </div>

        <div className="chat-foot" role="status">
          {error || 'Be kind. No spam. 5 messages per 10 seconds.'}
        </div>
      </section>

      <aside className="panel chat-sidebar" aria-label="Fan activity">
        <div className="section-kicker">IN THE STANDS</div>
        <h3>Fan activity</h3>

        <div className="chat-trending">
          <span className="section-kicker">TRENDING NOW</span>
          {['#INDvsAUS', '#LastOverThriller', '#KingKohli'].map((t) => (
            <div key={t}>
              <Flame size={15} />
              {t}
            </div>
          ))}
        </div>

        <div className="community-note">
          <Sparkles size={17} />
          <p>
            <b>Good vibes only.</b>
            <br />
            Our AI moderator helps keep this a safe space for every fan.
          </p>
        </div>
      </aside>
    </div>
  );
}