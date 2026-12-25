import React, { useEffect, useRef, useState } from 'react';
import { Shield, User, ArrowLeft, Pause, Play, ChevronRight, ChevronsUp, Facebook, Youtube, Twitter, Instagram } from 'lucide-react';
import { api, getToken } from './api';

const TOKEN_KEY = 'krikbuzz_token';

// Social icons become links once you add an address.
const SOCIAL = [['Facebook', Facebook, ''], ['YouTube', Youtube, ''], ['X', Twitter, ''], ['Instagram', Instagram, '']];

const STEPS = [
  ['📝', 'Register', 'Create a free fan account with your name, email and password.'],
  ['🎯', 'Predict', 'Pick how many runs the next over will bring: 0–5, 6–10 or 11+.'],
  ['🏆', 'Climb', 'Score points for good calls and move up the leaderboard.'],
];

const FEATURES = [
  ['🔴', 'Live ball-by-ball', 'Follow every run, boundary and wicket as it happens.'],
  ['🎯', 'Predict the over', 'Call the runs in the next over and earn points.'],
  ['🏆', 'Fan leaderboard', 'Climb the table by reading the game better.'],
  ['💬', 'Fan chat', 'Share every big moment with other fans.'],
  ['🤖', 'Ask the match', 'Get answers about the score, wickets and run rate.'],
  ['📊', 'Match centre', 'See the scorecard, batters and bowler in one place.'],
];

// Shows the landing page until someone signs in, then the dashboard.
export default function Gate({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(!!getToken());

  // Stay signed in after a page refresh, if the saved token is still valid.
  useEffect(() => {
    if (!getToken()) return;
    api('/api/me')
      .then(data => setUser(data.user))
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setChecking(false));
  }, []);

  const logout = () => { localStorage.removeItem(TOKEN_KEY); setUser(null); };

  if (checking) return <div className="landing"><p className="landing-loading">Loading…</p></div>;
  if (!user) return <Landing onLogin={setUser} />;
  return children({ user, logout });
}

function Landing({ onLogin }) {
  const [type, setType] = useState(null); // null | 'user' | 'admin'
  const [signup, setSignup] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const video = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [hasVideo, setHasVideo] = useState(false);
  // Escape closes the login box, and the page behind it stays still.
  useEffect(() => {
    if (!type) return;
    const onKey = e => e.key === 'Escape' && setType(null);
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [type]);
  const toggleVideo = () => (video.current.paused ? video.current.play() : video.current.pause());

  const open = (next, register = false) => { setType(next); setSignup(register); setError(''); setForm({ name: '', email: '', password: '' }); };
  const change = e => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await api(signup ? '/api/auth/signup' : '/api/auth/login', { method: 'POST', body: form, auth: false });
      const isAdmin = data.user.role === 'admin';
      if (type === 'admin' && !isAdmin) throw new Error('This is not an admin account. Use User login.');
      if (type === 'user' && isAdmin) throw new Error('This is an admin account. Use Admin login.');
      localStorage.setItem(TOKEN_KEY, data.token);
      onLogin(data.user);
    } catch (err) {
      setError(err instanceof TypeError ? 'Cannot reach the server. Start the backend and try again.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="landing">
      <section className="hero" id="home">
        {/* Drawn stadium: shown until you add a video file */}
        <div className="hero-scene" aria-hidden="true"><span className="hero-light left" /><span className="hero-light right" /><span className="hero-pitch" /><span className="hero-ball" /></div>
        {/* Live video: put landing.mp4 in client/public/ */}
        <video ref={video} className="hero-video" autoPlay muted loop playsInline aria-hidden="true" onPlaying={() => { setPlaying(true); setHasVideo(true); }} onPause={() => setPlaying(false)}>
          <source src="/landing.mp4" type="video/mp4" />
          <source src="/landing.webm" type="video/webm" />
        </video>
        <div className="hero-shade" />

        <nav className="hero-nav">
          <b>🏏 Krikbuzz <span>Live</span></b>
          <div>
            <a href="#home" onClick={() => open(null)}>Home</a>
            <a href="#about" onClick={() => open(null)}>About</a>
            <a href="#features" onClick={() => open(null)}>Features</a>
            <a href="#contact" onClick={() => open(null)}>Contact</a>
          </div>
          <section className="hero-auth" aria-label="Sign in">
            <button onClick={() => open('user')}><User size={16} /> User login</button>
            <button onClick={() => open('admin')}><Shield size={16} /> Admin login</button>
          </section>
        </nav>

        <div className="hero-body">
            <div className="hero-copy">
              <h1>Cricket<span>2026</span></h1>
              <p>Live ball-by-ball action, over predictions, fan chat and match answers. Krikbuzz Live puts the whole game on one screen.</p>
              <button className="hero-register" onClick={() => open('user', true)}>New fan? Register here ✨</button>
              <ul className="hero-tags"><li>🔴 Ball-by-ball</li><li>🎯 Predictions</li><li>💬 Fan chat</li></ul>
            </div>
        </div>

        {hasVideo && (
          <button className="hero-pause" onClick={toggleVideo} aria-label={playing ? 'Pause video' : 'Play video'}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
        )}

      </section>

          <section className="landing-section" id="about">
            <h2><span>About us</span></h2>
            <p>Krikbuzz Live brings the scorecard, ball-by-ball commentary and the fan zone together, so you never have to leave the match.</p>
          </section>
          <section className="landing-section" id="how">
            <h2><span>How it works</span></h2>
            <ol className="steps">
              {STEPS.map(([emoji, title, text], n) => (
                <li key={title}><em>{n + 1}</em><i aria-hidden="true">{emoji}</i><b>{title}</b><small>{text}</small></li>
              ))}
            </ol>
          </section>
          <section className="landing-section landing-about" id="features">
            <h2><span>What's inside</span></h2>
            <ul>
              {FEATURES.map(([emoji, title, text]) => (
                <li key={title}><i aria-hidden="true">{emoji}</i><div><b>{title}</b><small>{text}</small></div></li>
              ))}
            </ul>
          </section>
          <footer className="site-footer" id="contact">
            <div className="footer-cols">
              <div className="footer-brand">
                <i aria-hidden="true">🏏</i>
                <h3>Krikbuzz Live</h3>
                <p>A live cricket centre for fans, with ball-by-ball updates, over predictions, fan chat and match answers.</p>
                <div className="footer-social">
                  {SOCIAL.map(([name, Icon, url]) => url
                    ? <a key={name} href={url} target="_blank" rel="noreferrer" aria-label={name}><Icon size={18} /></a>
                    : <span key={name} title={`${name}: add your link`}><Icon size={18} /></span>)}
                </div>
              </div>
              <nav><h4>Quick links</h4><ul>
                <li><a href="#home"><ChevronRight size={14} /> Home</a></li>
                <li><a href="#about"><ChevronRight size={14} /> About us</a></li>
                <li><a href="#how"><ChevronRight size={14} /> How it works</a></li>
                <li><a href="#features"><ChevronRight size={14} /> Features</a></li>
              </ul></nav>
              <nav><h4>Match centre</h4><ul>
                <li><button onClick={() => open('user')}><ChevronRight size={14} /> Match centre</button></li>
                <li><button onClick={() => open('user')}><ChevronRight size={14} /> Predictions</button></li>
                <li><button onClick={() => open('user')}><ChevronRight size={14} /> Leaderboard</button></li>
                <li><button onClick={() => open('user')}><ChevronRight size={14} /> Fan chat</button></li>
                <li><button onClick={() => open('user')}><ChevronRight size={14} /> Ask the match</button></li>
              </ul></nav>
              <nav><h4>Your account</h4><ul>
                <li><button onClick={() => open('user')}><ChevronRight size={14} /> User login</button></li>
                <li><button onClick={() => open('user', true)}><ChevronRight size={14} /> Register</button></li>
                <li><button onClick={() => open('admin')}><ChevronRight size={14} /> Admin login</button></li>
                <li><a href="#contact"><ChevronRight size={14} /> Contact</a></li>
              </ul></nav>
            </div>

            <div className="footer-bottom">
              <span>Copyright © 2026 Krikbuzz Live. All rights reserved.</span>
              <span>Made for the love of cricket ❤️</span>
            </div>
            <a className="to-top" href="#home" aria-label="Back to top"><ChevronsUp size={24} /></a>
          </footer>
          {type && (
        <div className="login-overlay" onClick={e => e.target === e.currentTarget && open(null)}>
            <form className="landing-form" role="dialog" aria-modal="true" aria-label="Sign in" onSubmit={submit}>
              <button type="button" className="landing-back" onClick={() => open(null)}><ArrowLeft size={16} /> Close</button>
              <div className="landing-title">
                <span aria-hidden="true">{type === 'admin' ? '🛡️' : '🏏'}</span>
                <h2>{type === 'admin' ? 'Admin login' : signup ? 'Create your account' : 'Welcome back'}</h2>
              </div>
              {type === 'user' && (
                <div className="landing-tabs">
                  <button type="button" aria-pressed={!signup} onClick={() => { setSignup(false); setError(''); }}>Login</button>
                  <button type="button" aria-pressed={signup} onClick={() => { setSignup(true); setError(''); }}>Register</button>
                </div>
              )}
              {signup && <label>Name<input autoFocus name="name" value={form.name} onChange={change} autoComplete="name" required /></label>}
              <label>Email<input type="email" name="email" value={form.email} onChange={change} autoComplete="email" required /></label>
              <label>Password<input type="password" name="password" value={form.password} onChange={change} autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 8 : undefined} required /></label>
              {error && <div className="auth-error" role="alert">{error}</div>}
              <button className="primary-btn full" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
            </form>
        </div>
          )}
    </div>
  );
}