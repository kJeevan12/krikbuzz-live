import React, { useState, useEffect, useRef } from 'react';
import { connectMatch, api } from './api';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  Trophy,
  MessageCircle,
  Sparkles,
  Radio,
  ChevronRight,
  ChevronDown,
  Bell,
  Search,
  Menu,
  X,
  Send,
  Zap,
  Target,
  Crown,
  CircleHelp,
  BarChart3,
  CalendarDays,
  Settings,
  LogOut,
  User,
  Shield,
  Wifi,
  WifiOff,
  Play,
  ArrowUpRight,
  Medal,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Bot,
  Plus,
} from 'lucide-react';
import './styles.css';
import './theme.css';
import Gate from './Landing';
import Chat from './Chat';
import { MyMatches, Settings as SettingsPage, useStored, oversText } from './pages';
import './pages.css';

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const nav = [
  { id: 'overview', label: 'Match centre', icon: Activity },
  { id: 'predictions', label: 'Predictions', icon: Target },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'chat', label: 'Fan chat', icon: MessageCircle },
  { id: 'assistant', label: 'Ask the match', icon: Sparkles },
];

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

function App({ user: account, onLogout }) {
  const [user, setUser] = useState(account);

  const [prefs, setPrefs] = useStored(`krikbuzz_prefs_${account.id}`, {
    live: true,
    alerts: true,
    large: false,
    calm: false,
  });

  const [saved, setSaved] = useStored(`krikbuzz_saved_${account.id}`, []);

  const [balls, setBalls] = useState([]);
  const [score, setScore] = useState(null);

  const [page, setPage] = useState('overview');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [bucket, setBucket] = useState('6-10');
  const [prediction, setPrediction] = useState(false);

  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState(false);
  const [answer, setAnswer] = useState('');

  const [online, setOnline] = useState(null); // null = still connecting
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState(false);
  const [grounded, setGrounded] = useState(true);
  const headingRef = useRef(null);
  const firstPage = useRef(true);
  const [toast, setToast] = useState('');

  /* ---------------- Live match connection ---------------- */

  useEffect(() => {
    if (!prefs.live) {
      setOnline(false);
      return;
    }

    let alive = true;
    let ws;
    let retry;
    let timer;

    const open = () => {
      setBalls([]);

      ws = connectMatch(
        'demo',
        0,
        (event) => {
          if (event.type === 'reset') {
            setBalls([]);
            setScore(null);

            api('/api/matches/demo/score', { auth: false })
              .then((d) => alive && setScore(d.score))
              .catch(() => {});

            return;
          }

          if (event.type === 'commentary') {
            setBalls((list) =>
              list.map((b) => (b.seq === event.seq ? { ...b, commentary: event.commentary } : b))
            );
            return;
          }

          if (event.score) setScore(event.score);

          if (event.type !== 'ball') return;

          setBalls((list) =>
            list.some((b) => b.seq === event.seq) ? list : [...list, event]
          );

          if (event.live && alertsRef.current && (event.wicket || event.batRuns >= 4)) {
            clearTimeout(timer);

            setToast(
              `${event.wicket ? 'Wicket!' : event.batRuns === 6 ? 'Six!' : 'Four!'} India ${event.score.runs}/${event.score.wickets}`
            );

            timer = setTimeout(() => setToast(''), 2000);
          }
        },
        setOnline
      );

      ws.onclose = () => {
        if (!alive) return;

        setOnline(false);
        retry = setTimeout(open, 1800);
      };
    };

    open();

    return () => {
      alive = false;
      clearTimeout(retry);
      clearTimeout(timer);
      setToast('');
      ws?.close();
    };
  }, [prefs.live, attempt]);

  // Move keyboard and screen-reader focus to the new page's heading.
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [page]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setMobileOpen(false);
      document.querySelector('.hamburger')?.focus();
    };
    window.addEventListener('keydown', onKey);
    document.querySelector('.close-mobile')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const alertsRef = useRef(prefs.alerts);
  alertsRef.current = prefs.alerts;

  /* ---------------- Actions ---------------- */

  const notify = (s) => {
    setToast(s);
    setTimeout(() => setToast(''), 2600);
  };

  const ask = async () => {
    if (!question.trim() || asking) return;

    setAsked(true);
    setAsking(true);
    setGrounded(true);
    setAnswer('Checking the scorecard…');

    try {
      const d = await api('/api/matches/demo/ask', {
        method: 'POST',
        body: { question },
      });

      setAnswer(d.answer);
      setGrounded(d.grounded);
    } catch (e) {
      setAnswer(e.message);
      setGrounded(false);
    } finally {
      setAsking(false);
    }
  };

  const isSaved = saved.includes('demo');

  const toggleSaved = () => {
    setSaved(isSaved ? saved.filter((id) => id !== 'demo') : [...saved, 'demo']);
    notify(isSaved ? 'Removed from My matches' : 'Saved to My matches');
  };

  const go = (p) => {
    setPage(p);
    setMobileOpen(false);
    window.scrollTo(0, 0);
  };

  const share = async () => {
    const text = score
      ? `India ${score.runs}/${score.wickets} (${score.overs} ov) v Australia`
      : 'India v Australia';

    try {
      await navigator.clipboard.writeText(`${text} ${location.href}`);
      notify('Match link copied');
    } catch {
      notify('Could not copy the link');
    }
  };

  const title =
    nav.find((n) => n.id === page)?.label ||
    { matches: 'My matches', settings: 'Settings' }[page];

  /* ---------------- Layout ---------------- */

  return (
    <div
      className={`app-shell ${prefs.large ? 'large-text' : ''} ${prefs.calm ? 'calm' : ''}`}
      data-page={page}
    >
      <a className="skip-link" href="#content">Skip to content</a>

      {/* Sidebar */}
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`} aria-label="Menu">
        <div className="brand">
          <div className="brand-mark">
            <Activity size={21} />
          </div>

          <div>
            <b>
              krikbuzz<span>LIVE</span>
            </b>
            <small>THE GAME, IN REAL TIME</small>
          </div>

          <button className="close-mobile" aria-label="Close menu" onClick={() => setMobileOpen(false)}>
            <X size={19} />
          </button>
        </div>

        <div className="side-label">MENU</div>

        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              className={`nav-item ${page === n.id ? 'active' : ''}`}
              aria-current={page === n.id ? 'page' : undefined}
              onClick={() => {
                setPage(n.id);
                setMobileOpen(false);
              }}
            >
              <n.icon size={18} />
              <span>{n.label}</span>
              {n.id === 'chat' && <i className="nav-dot" />}
            </button>
          ))}
        </nav>

        <div className="side-label second">YOUR SPACE</div>

        <button
          className={`nav-item ${page === 'matches' ? 'active' : ''}`}
          onClick={() => go('matches')}
        >
          <CalendarDays size={18} /> <span>My matches</span>
        </button>

        <button
          className={`nav-item ${page === 'settings' ? 'active' : ''}`}
          onClick={() => go('settings')}
        >
          <Settings size={18} /> <span>Settings</span>
        </button>

        <div className="sidebar-bottom">
          <div className="upgrade-card">
            <div className="upgrade-icon">
              <Zap size={17} />
            </div>

            <b>Feel every moment.</b>
            <p>Get closer to the game with Krikbuzz.</p>

            <button onClick={() => notify('You are already on the live experience!')}>
              Explore features <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="profile-row">
            <div className="avatar">{user.name.slice(0, 2).toUpperCase()}</div>

            <div className="profile-info">
              <b>{user.name}</b>
              <small>{user.role === 'admin' ? 'Administrator' : 'Fan'}</small>
            </div>

            <button className="more-btn" aria-label="Log out" onClick={onLogout}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      {mobileOpen && <div className="scrim" onClick={() => setMobileOpen(false)} />}

      {/* Main area */}
      <main className="main">
        <header className="topbar">
          <div className="top-left">
            <button className="hamburger" aria-label="Open menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}>
              <Menu />
            </button>

            <div className="breadcrumb">
              CRICKET <ChevronRight size={13} /> <b>{title.toUpperCase()}</b>
            </div>
          </div>

          <div className="top-actions">
            <div className={`connection ${online === false ? 'offline' : ''}`} role="status">
              <span />
              {!prefs.live
                ? 'LIVE UPDATES OFF'
                : online === null
                  ? 'CONNECTING'
                  : online
                    ? 'LIVE CONNECTION'
                    : 'RECONNECTING'}
            </div>

            <button
              className="icon-btn"
              aria-label="Notifications"
              onClick={() => notify('You are all caught up!')}
            >
              <Bell size={18} />
              <i />
            </button>

            <button className="user-pill" aria-label="Log out" onClick={onLogout}>
              <div className="avatar tiny">{user.name.slice(0, 1).toUpperCase()}</div>
              <span>Log out</span>
            </button>
          </div>
        </header>

        <div className="content" id="content" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span className="live-pulse" />{' '}
                {score?.done ? 'MATCH FINISHED' : 'MATCH IN PROGRESS'}{' '}
                <span className="muted">·</span> T20 INTERNATIONAL
              </div>

              <h1 ref={headingRef} tabIndex={-1}>
                {page === 'overview' ? 'The match is alive.' : title}
              </h1>

              <p>
                {page === 'overview'
                  ? 'Every ball. Every moment. All in one place.'
                  : page === 'predictions'
                    ? 'Make your call before the next over begins.'
                    : page === 'leaderboard'
                      ? 'The fans who know the game are climbing the table.'
                      : page === 'chat'
                        ? 'One match. A million emotions. Talk cricket.'
                        : page === 'assistant'
                          ? 'Your AI-powered companion for this match.'
                          : page === 'matches'
                            ? 'The matches you saved, with their current score.'
                            : 'Your account and how the app behaves.'}
              </p>
            </div>

            <div className="heading-actions">
              <button className="outline-btn" aria-pressed={isSaved} onClick={toggleSaved}>
                <CalendarDays size={16} /> {isSaved ? 'Saved' : 'Save match'}
              </button>

              <button className="outline-btn" onClick={share}>
                <ArrowUpRight size={16} /> Share match
              </button>
            </div>
          </div>

          {/* Pages */}
          <h2 className="sr-only">{title} details</h2>

          {prefs.live && online === false && score && (
            <p className="panel empty-note" role="alert">
              Connection lost. Showing the last score received while we reconnect.
            </p>
          )}

          {page === 'overview' && (
            <Overview
              setPage={go}
              score={score}
              balls={balls}
              live={prefs.live}
              online={online}
              retry={() => {
                setOnline(null);
                setAttempt((n) => n + 1);
              }}
              turnOn={() => setPrefs({ ...prefs, live: true })}
            />
          )}

          {page === 'matches' && (
            <MyMatches
              score={score}
              isSaved={isSaved}
              toggleSaved={toggleSaved}
              open={() => go('overview')}
            />
          )}

          {page === 'settings' && (
            <SettingsPage
              user={user}
              setUser={setUser}
              prefs={prefs}
              setPrefs={setPrefs}
              notify={notify}
              onLogout={onLogout}
            />
          )}

          {page === 'predictions' && (
            <Predictions
              score={score}
              bucket={bucket}
              setBucket={setBucket}
              prediction={prediction}
              setPrediction={setPrediction}
              notify={notify}
            />
          )}

          {page === 'leaderboard' && <Leaderboard />}

          {page === 'chat' && <Chat matchId="demo" user={user} />}

          {page === 'assistant' && (
            <Assistant
              score={score}
              question={question}
              setQuestion={setQuestion}
              asked={asked}
              asking={asking}
              grounded={grounded}
              answer={answer}
              ask={ask}
            />
          )}

          <footer>
            <span>© 2025 KRIKBUZZ LIVE</span>
            <span>
              MADE FOR THE LOVE OF CRICKET <span className="heart">♥</span>
            </span>
            <span className="footer-status">
              <i /> ALL SYSTEMS OPERATIONAL
            </span>
          </footer>
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav className="bottom-nav" aria-label="Main">
        {nav.map((n) => (
          <button
            key={n.id}
            data-nav={n.id}
            className={page === n.id ? 'active' : ''}
            aria-current={page === n.id ? 'page' : undefined}
            onClick={() => setPage(n.id)}
          >
            <n.icon size={20} />
            <span>
              {
                {
                  overview: 'Match',
                  predictions: 'Predict',
                  leaderboard: 'Ranks',
                  chat: 'Chat',
                  assistant: 'Ask',
                }[n.id]
              }
            </span>
          </button>
        ))}
      </nav>

      {/* Always mounted, so screen readers announce new text. */}
      <div role="status">
        {toast && (
          <div className="toast">
            <CheckCircle2 size={17} />
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Overview page                                                       */
/* ------------------------------------------------------------------ */

const ballType = (b) =>
  b.wicket ? 'wicket' : b.batRuns === 6 ? 'six' : b.batRuns === 4 ? 'four' : 'run';

function Overview({ setPage, score, balls, live, online, retry, turnOn }) {
  const [all, setAll] = useState(false);

  if (!score) {
    const failed = live && online === false;

    return (
      <section className="panel empty-note" role={failed ? 'alert' : 'status'}>
        <p>
          {!live
            ? 'Live updates are turned off.'
            : failed
              ? 'Cannot reach the live score. Check that the server is running.'
              : 'Loading the live score…'}
        </p>
        {(!live || failed) && (
          <button className="outline-btn" onClick={live ? retry : turnOn}>
            {live ? 'Try again' : 'Turn on live updates'}
          </button>
        )}
      </section>
    );
  }

  const recent = [...balls].reverse();
  const overNo = balls.length ? balls[balls.length - 1].over : 0;
  const thisOver = balls.filter((b) => b.over === overNo);

  const batting = [...score.batters]
    .sort((a, b) => b.batting - a.batting || b.runs - a.runs)
    .slice(0, 4);

  return (
    <>
      {/* Match hero */}
      <div className="match-hero">
        <div className="hero-top">
          <div className="league-tag">
            <span className="flag">🏆</span> INTERNATIONAL T20 SERIES
          </div>
          <div className="innings-tag">
            <span /> 2ND INNINGS
          </div>
        </div>

        <div className="match-teams">
          <div className="team">
            <div className="team-flag india">IND</div>
            <div>
              <b>India</b>
              <small>THE MEN IN BLUE</small>
            </div>
          </div>

          <div className="score-block">
            <div className="score">
              {score.runs}
              <span>/{score.wickets}</span>
            </div>

            <div className="overs">
              {score.overs} OVERS <span>·</span> CRR {score.runRate.toFixed(2)}
            </div>

            <div className="need">
              {score.done
                ? score.result.toUpperCase()
                : `NEED ${score.need} RUNS FROM ${score.ballsLeft} BALLS`}
            </div>
          </div>

          <div className="team right-team">
            <div>
              <b>Australia</b>
              <small>THE AUSSIES</small>
            </div>
            <div className="team-flag aus">AUS</div>
          </div>
        </div>

        <div className="hero-bottom">
          <span>
            <MapPinIcon /> Narendra Modi Stadium, Ahmedabad
          </span>
          <span>
            DEC 22, 2026 <i>·</i> 7:00 PM IST
          </span>
          <span className="watching">
            <span /> 24.8K WATCHING
          </span>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid">
        <Stat
          label="TARGET"
          value={score.target}
          sub={`India need ${score.need} more`}
          icon={Target}
        />
        <Stat
          label="REQUIRED RATE"
          value={score.requiredRate.toFixed(2)}
          sub={`${score.ballsLeft} balls left`}
          icon={Activity}
        />
        <Stat
          label="CURRENT RATE"
          value={score.runRate.toFixed(2)}
          sub="Runs per over"
          icon={Zap}
        />
        <Stat
          label="WICKETS IN HAND"
          value={10 - score.wickets}
          sub={`${score.wickets} down`}
          icon={BarChart3}
        />
      </div>

      <div className="two-col">
        {/* Commentary */}
        <section className="panel commentary-panel">
          <div className="panel-head">
            <div>
              <div className="section-kicker">THE ACTION</div>
              <h3>
                Ball-by-ball <span className="live-mini">LIVE</span>
              </h3>
            </div>

            <button className="text-btn" onClick={() => setAll(!all)}>
              {all ? 'Show less' : 'View all'} <ChevronRight size={15} />
            </button>
          </div>

          {recent[0] ? (
            <div className="current-ball">
              <div className="ball-number">{oversText(recent[0])}</div>
              <div className="ball-copy">
                <b>{score.done ? score.result : 'Latest delivery'}</b>
                <p>{recent[0].commentary}</p>
              </div>
            </div>
          ) : (
            <p className="empty-note">The next ball will appear here.</p>
          )}

          <div className="over-strip">
            <span>OVER {overNo + 1}</span>

            {thisOver.map((b) => (
              <div className={`ball-chip ${ballType(b)}`} key={b.seq}>
                {b.wicket ? 'W' : b.runs}
              </div>
            ))}

            <span className="over-total">
              {thisOver.reduce((n, b) => n + b.runs, 0)} RUNS
            </span>
          </div>

          <div className={`feed-list ${all ? 'all' : ''}`}>
            {recent.slice(0, all ? 120 : 4).map((b) => (
              <div className="feed-item" key={b.seq}>
                <div className={`feed-result ${ballType(b)}`}>
                  {b.wicket ? 'W' : b.runs}
                </div>

                <div className="feed-detail">
                  <b>
                    {oversText(b)}{' '}
                    <span>
                      {b.wicket ? 'WICKET' : `${b.runs} run${b.runs === 1 ? '' : 's'}`}
                    </span>
                  </b>
                  <p>{b.commentary}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Batting card */}
        <section className="panel players-panel">
          <div className="panel-head">
            <div>
              <div className="section-kicker">AT THE CREASE</div>
              <h3>Batting card</h3>
            </div>
            <span className="live-label">● LIVE</span>
          </div>

          <div className="player-table">
            <div className="player-row table-head">
              <span>BATTER</span>
              <span>R</span>
              <span>B</span>
              <span>4s</span>
              <span>6s</span>
              <span>SR</span>
            </div>

            {batting.map((p) => (
              <Player
                key={p.name}
                name={p.name}
                role={p.out ? 'Out' : p.batting ? 'Batting' : ''}
                runs={p.runs}
                balls={p.balls}
                fours={p.fours}
                sixes={p.sixes}
                sr={p.strikeRate}
                active={p.batting}
              />
            ))}
          </div>

          <div className="bowler-card">
            <div>
              <span className="section-kicker">
                {score.done ? 'LAST BOWLER' : 'CURRENT BOWLER'}
              </span>
              <b>{score.bowler.name}</b>
            </div>
            <div>
              <b>{score.bowler.overs}</b>
              <small>OVERS</small>
            </div>
            <div>
              <b>{score.bowler.runs}</b>
              <small>RUNS</small>
            </div>
            <div>
              <b>{score.bowler.wickets}</b>
              <small>WICKETS</small>
            </div>
          </div>

          <div className="ai-comment">
            <div className="ai-orb">
              <Sparkles size={16} />
            </div>
            <div>
              <span>AI MATCH INSIGHT</span>
              <p>
                {score.done
                  ? score.result
                  : `India need ${score.need} from ${score.ballsLeft} balls with ${10 - score.wickets} wickets in hand.`}
              </p>
            </div>
          </div>
        </section>
      </div>

      <div className="lower-grid">
        {/* Prediction teaser */}
        <section className="panel prediction-teaser">
          <div className="panel-head">
            <div>
              <div className="section-kicker">YOUR NEXT MOVE</div>
              <h3>Predict the next over</h3>
            </div>
            <Target className="panel-icon" />
          </div>

          <p>How many runs will the next over produce?</p>

          <div className="bucket-row">
            <button onClick={() => setPage('predictions')}>
              0–5 <small>LOW</small>
            </button>
            <button className="selected" onClick={() => setPage('predictions')}>
              6–10 <small>MEDIUM</small>
            </button>
            <button onClick={() => setPage('predictions')}>
              11+ <small>HIGH</small>
            </button>
          </div>

          <button className="primary-btn" onClick={() => setPage('predictions')}>
            Make your prediction <ChevronRight size={16} />
          </button>
        </section>

        {/* Top predictors */}
        <section className="panel mini-leader">
          <div className="panel-head">
            <div>
              <div className="section-kicker">FAN POWER</div>
              <h3>Top predictors</h3>
            </div>
            <button className="text-btn" onClick={() => setPage('leaderboard')}>
              Full table <ChevronRight size={15} />
            </button>
          </div>

          <MiniRank rank="01" name="BoundaryHunter" points="240" medal="gold" />
          <MiniRank rank="02" name="CricketNinja" points="215" medal="silver" />
          <MiniRank rank="03" name="SixAndOut" points="198" medal="bronze" />
        </section>
      </div>

      {/* Quick actions */}
      <div className="quick-actions">
        <button onClick={() => setPage('assistant')}>
          <div className="quick-icon purple">
            <Sparkles />
          </div>
          <div>
            <b>Ask the match</b>
            <small>Get answers from live match data</small>
          </div>
          <ChevronRight />
        </button>

        <button onClick={() => setPage('chat')}>
          <div className="quick-icon blue">
            <MessageCircle />
          </div>
          <div>
            <b>Join fan chat</b>
            <small>React with fans around the world</small>
          </div>
          <ChevronRight />
        </button>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */

function Stat({ label, value, sub, icon: Icon }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <Icon size={17} />
      </div>
      <b>{value}</b>
      <small>{sub}</small>
    </div>
  );
}

function Player({ name, role, runs, balls, fours, sixes, sr, active }) {
  const parts = name.trim().split(/\s+/);

  const initials = (
    parts.length > 1
      ? parts.slice(0, 2).map((part) => part[0])
      : [name.trim().slice(0, 2)]
  )
    .join('')
    .toUpperCase();

  return (
    <div className="player-row">
      <div className="player-name">
        <span
          className="player-avatar"
          role="img"
          aria-label={`${name} player icon`}
          title={name}
        >
          {initials}
        </span>

        <span className="player-label">
          <b>
            {name}
            {active && <i title="Currently batting">*</i>}
          </b>
          <small>{role}</small>
        </span>
      </div>

      <b>{runs}</b>
      <span>{balls}</span>
      <span>{fours}</span>
      <span>{sixes}</span>
      <span>{sr}</span>
    </div>
  );
}

function MiniRank({ rank, name, points, medal }) {
  return (
    <div className="mini-rank">
      <span className={`rank-number ${medal}`}>{rank}</span>
      <div className="rank-avatar">{name.slice(0, 1)}</div>
      <b>{name}</b>
      <span>
        {points} <small>PTS</small>
      </span>
    </div>
  );
}

function MapPinIcon() {
  return <span className="map-pin">⌖</span>;
}

/* ------------------------------------------------------------------ */
/* Predictions page                                                    */
/* ------------------------------------------------------------------ */

function Predictions({ score, bucket, setBucket, prediction, setPrediction, notify }) {
  const over = Math.min(20, Math.floor((score?.legal || 0) / 6) + 2);

  const options = [
    { id: '0-5', label: '0 – 5', sub: 'A quiet over', emoji: '🧊' },
    { id: '6-10', label: '6 – 10', sub: 'Steady scoring', emoji: '⚡' },
    { id: '11+', label: '11+', sub: 'Boundary fest', emoji: '🚀' },
  ];

  return (
    <>
      <div className="prediction-banner">
        <div className="prediction-art">
          <Target size={40} />
        </div>

        <div>
          <span className="section-kicker">PREDICT. PLAY. WIN.</span>
          <h2>Read the game. Call the over.</h2>
          <p>
            Lock in your prediction before the first ball of the over. Get points for calling
            it right.
          </p>
        </div>

        <div className="countdown">
          <span>NEXT OVER STARTS IN</span>
          <b>00:42</b>
          <small>Prediction window open</small>
        </div>
      </div>

      <div className="prediction-layout">
        <section className="panel prediction-form">
          <div className="panel-head">
            <div>
              <div className="section-kicker">YOUR PREDICTION</div>
              <h3>How many runs in over {over}?</h3>
            </div>
            <span className="open-tag">● OPEN</span>
          </div>

          <p className="muted-copy">
            India need {score?.need ?? '—'} more. Choose the total runs you think will be
            scored in the next over.
          </p>

          <div className="big-buckets">
            {options.map((x) => (
              <button
                key={x.id}
                className={bucket === x.id ? 'chosen' : ''}
                aria-pressed={bucket === x.id}
                onClick={() => setBucket(x.id)}
              >
                <span>{x.emoji}</span>
                <b>{x.label}</b>
                <small>{x.sub}</small>
                {bucket === x.id && <CheckCircle2 size={17} />}
              </button>
            ))}
          </div>

          <div className="scoring-note">
            <Trophy size={18} />
            <div>
              <b>How points work</b>
              <p>
                Exact bucket: <strong>10 points</strong> · Adjacent bucket:{' '}
                <strong>3 points</strong> · Otherwise: 0 points
              </p>
            </div>
          </div>

          <button
            className="primary-btn full"
            disabled={prediction}
            onClick={() => {
              setPrediction(true);
              notify(`Prediction locked for over ${over}`);
            }}
          >
            {prediction ? 'Prediction locked' : 'Lock my prediction'}{' '}
            <ChevronRight size={17} />
          </button>

          <small className="fine-print">
            <Shield size={13} /> One prediction per fan per over. You can’t change it once
            locked.
          </small>
        </section>

        <section className="panel prediction-side">
          <div className="section-kicker">YOUR FORM</div>
          <h3>Prediction record</h3>

          <div className="record-grid">
            <div>
              <b>08</b>
              <small>MADE</small>
            </div>
            <div>
              <b>05</b>
              <small>CORRECT</small>
            </div>
            <div>
              <b>62%</b>
              <small>ACCURACY</small>
            </div>
          </div>

          <div className="progress-title">
            <span>Season accuracy</span>
            <b>62%</b>
          </div>

          <div className="progress">
            <i style={{ width: '62%' }} />
          </div>

          <div className="tip-box">
            <Sparkles size={17} />
            <div>
              <b>AI tip for this over</b>
              <p>
                {score
                  ? `India need ${score.requiredRate.toFixed(2)} runs an over from here.`
                  : 'Waiting for the live score.'}
              </p>
            </div>
          </div>

          <button
            className="text-btn"
            onClick={() => notify('Prediction history is up to date.')}
          >
            View prediction history <ChevronRight size={15} />
          </button>
        </section>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Leaderboard page                                                    */
/* ------------------------------------------------------------------ */

function Leaderboard() {
  const people = [
    ['01', 'BoundaryHunter', '240', '18', 'gold'],
    ['02', 'CricketNinja', '215', '16', 'silver'],
    ['03', 'SixAndOut', '198', '15', 'bronze'],
    ['04', 'CoverDrive23', '182', '13', ''],
    ['05', 'SpinWizard', '169', '12', ''],
    ['06', 'YorkerKing', '154', '11', ''],
    ['07', 'TheGoogly', '142', '10', ''],
  ];

  return (
    <>
      <div className="leader-hero">
        <div>
          <span className="section-kicker">THE FANS' HALL OF FAME</span>
          <h2>
            Every ball counts.
            <br />
            <em>Every point matters.</em>
          </h2>
          <p>Climb the leaderboard by reading the game better than everyone else.</p>
        </div>

        <div className="leader-trophy">
          <Trophy size={65} />
          <span>TOP FAN</span>
        </div>
      </div>

      <div className="podium">
        {people.slice(0, 3).map((p, i) => (
          <div className={`podium-person p${i + 1}`} key={p[1]}>
            <div className={`podium-avatar ${p[4]}`}>{p[1][0]}</div>
            <Medal className={p[4]} />
            <b>{p[1]}</b>
            <strong>
              {p[2]} <small>PTS</small>
            </strong>
            <div className="podium-block">{p[0]}</div>
          </div>
        ))}
      </div>

      <section className="panel leaderboard-table">
        <div className="panel-head">
          <div>
            <div className="section-kicker">LIVE RANKINGS</div>
            <h3>Fan leaderboard</h3>
          </div>
          <span className="live-label">● UPDATING LIVE</span>
        </div>

        <div className="leader-table-row leader-head">
          <span>RANK / FAN</span>
          <span>PREDICTIONS</span>
          <span>ACCURACY</span>
          <span>POINTS</span>
        </div>

        {people.map((p, i) => (
          <div className="leader-table-row" key={p[1]}>
            <span className="leader-identity">
              <b className="table-rank">{p[0]}</b>
              <span className="rank-avatar">{p[1][0]}</span>
              <b>{p[1]}</b>
              {i === 0 && <Crown size={14} />}
            </span>

            <span>{18 - i}</span>

            <span>
              <div className="accuracy">
                <i style={{ width: `${82 - i * 5}%` }} />
              </div>
              {82 - i * 5}%
            </span>

            <strong>{p[2]}</strong>
          </div>
        ))}
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Chat page                                                           */
/* ------------------------------------------------------------------ */

function Assistant({ score, question, setQuestion, asked, asking, grounded, answer, ask }) {
  const top = score && [...score.batters].sort((a, b) => b.runs - a.runs)[0];

  const suggestions = [
    'Who is the top scorer?',
    'How many runs does India need?',
    'What is the current run rate?',
    'How many wickets have fallen?',
  ];

  return (
    <div className="assistant-layout">
      <section className="panel assistant-main">
        <div className="assistant-welcome">
          <div className="assistant-logo">
            <Sparkles size={28} />
          </div>
          <span className="section-kicker">YOUR CRICKET COMPANION</span>
          <h2>
            Ask anything about
            <br />
            <em>this match.</em>
          </h2>
          <p>Answers grounded in live match data. No guesswork, just cricket.</p>
        </div>

        <div className="suggestions">
          <span>TRY ASKING</span>
          {suggestions.map((s) => (
            <button key={s} onClick={() => setQuestion(s)}>
              {s}
              <ChevronRight size={15} />
            </button>
          ))}
        </div>

        <div className="ask-input">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && ask()}
            placeholder="Ask about scores, players, or match stats…"
            aria-label="Ask the match"
          />
          <button onClick={ask} disabled={!question.trim() || asking} aria-label="Ask">
            <Send size={17} />
          </button>
        </div>

        {asked && (
          <div className="answer-card" role="status">
            <div className="answer-title">
              <div className="ai-orb">
                <Bot size={16} />
              </div>
              <b>Krikbuzz AI</b>
              <span>{asking ? 'CHECKING' : grounded ? 'GROUNDED ANSWER' : 'NO ANSWER'}</span>
            </div>
            <p>{answer}</p>
            {!asking && grounded && (
              <small>
                <CheckCircle2 size={13} /> Answered from the match scorecard
              </small>
            )}
          </div>
        )}
      </section>

      <aside className="panel assistant-side">
        <div className="section-kicker">MATCH SNAPSHOT</div>
        <h3>India vs Australia</h3>

        <div className="snapshot-score">
          <b>{score ? `${score.runs}/${score.wickets}` : '—'}</b>
          <span>{score?.overs ?? '0.0'} overs</span>
        </div>

        <div className="snapshot-line">
          <span>Target</span>
          <b>200</b>
        </div>

        <div className="snapshot-line">
          <span>Top scorer</span>
          <b>{top?.runs ? `${top.name} · ${top.runs}` : '—'}</b>
        </div>

        <div className="snapshot-line">
          <span>Current run rate</span>
          <b>{score ? score.runRate.toFixed(2) : '—'}</b>
        </div>

        <div className="snapshot-line">
          <span>Wickets</span>
          <b>{score?.wickets ?? '—'}</b>
        </div>

        <div className="grounding">
          <Shield size={17} />
          <div>
            <b>Data-first answers</b>
            <p>
              I only answer using match information available in the scorecard and ball feed.
              If I can't verify it, I'll say so.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Start the app                                                       */
/* ------------------------------------------------------------------ */

createRoot(document.getElementById('root')).render(
  <Gate>{({ user, logout }) => <App user={user} onLogout={logout} />}</Gate>
);