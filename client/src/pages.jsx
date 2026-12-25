import React, { useEffect, useState } from 'react';
import { api } from './api';

// State that is remembered in this browser.
export function useStored(key, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key));
      if (stored === null) return fallback;
      return Array.isArray(fallback) ? stored : { ...fallback, ...stored };
    } catch { return fallback; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }, [key, value]);
  return [value, setValue];
}

export const oversText = b => `${b.over}.${b.ball}`;

export function MyMatches({ score, isSaved, toggleSaved, open }) {
  const card = (
    <article className="panel match-card">
      <div>
        <h3>India v Australia</h3>
        <p>Narendra Modi Stadium, Ahmedabad</p>
      </div>
      <div className="match-card-score">
        <b>{score ? `${score.runs}/${score.wickets}` : '—'}</b>
        <span>{score ? `${score.overs} overs` : 'Waiting for score'}</span>
      </div>
      <p className="match-card-state">{!score ? '' : score.done ? score.result : `India need ${score.need} from ${score.ballsLeft} balls`}</p>
      <div className="match-card-actions">
        <button className="primary-btn" onClick={open}>Open match</button>
        <button className="outline-btn" onClick={toggleSaved}>{isSaved ? 'Remove' : 'Save match'}</button>
      </div>
    </article>
  );
  return (
    <div className="page-stack">
      <h2>Saved matches</h2>
      {isSaved ? card : <p className="panel empty-note">No saved matches yet. Save one from the list below.</p>}
      {!isSaved && <><h2>Available to save</h2>{card}</>}
    </div>
  );
}

const OPTIONS = [
  ['live', 'Live updates', 'Follow the score ball by ball.'],
  ['alerts', 'Boundary and wicket alerts', 'Show a short message for fours, sixes and wickets.'],
  ['large', 'Larger view', 'Make the page content bigger.'],
  ['calm', 'Reduce motion', 'Turn off animations.'],
];

export function Settings({ user, setUser, prefs, setPrefs, notify, onLogout }) {
  const [name, setName] = useState(user.name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (e, work) => {
    e.preventDefault();
    setBusy(true);
    try { await work(); } catch (err) { notify(err.message); } finally { setBusy(false); }
  };
  const saveName = e => run(e, async () => {
    const data = await api('/api/me', { method: 'PATCH', body: { name } });
    localStorage.setItem('krikbuzz_token', data.token);
    setUser(data.user);
    notify('Name saved');
  });
  const savePassword = e => run(e, async () => {
    await api('/api/me/password', { method: 'POST', body: { current, next } });
    setCurrent(''); setNext('');
    notify('Password changed');
  });

  return (
    <div className="page-stack settings-grid">
      <section className="panel">
        <h3>App</h3>
        {OPTIONS.map(([key, title, text]) => (
          <label className="setting-row" key={key}>
            <span><b>{title}</b><small>{text}</small></span>
            <input type="checkbox" role="switch" checked={prefs[key]} onChange={e => setPrefs({ ...prefs, [key]: e.target.checked })} />
          </label>
        ))}
      </section>
      <section className="panel">
        <h3>Profile</h3>
        <p className="muted-copy">{user.email}</p>
        <form onSubmit={saveName}>
          <label>Display name<input value={name} maxLength={40} required onChange={e => setName(e.target.value)} /></label>
          <button className="primary-btn" disabled={busy}>Save name</button>
        </form>
        <form onSubmit={savePassword}>
          <label>Current password<input type="password" autoComplete="current-password" value={current} required onChange={e => setCurrent(e.target.value)} /></label>
          <label>New password<input type="password" autoComplete="new-password" value={next} minLength={8} required onChange={e => setNext(e.target.value)} /></label>
          <button className="primary-btn" disabled={busy}>Change password</button>
        </form>
        <button className="outline-btn logout" onClick={onLogout}>Log out</button>
      </section>
    </div>
  );
}