import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Database from "better-sqlite3";
import { WebSocketServer, WebSocket } from "ws";
import http from "node:http";
import crypto from "node:crypto";
import { isAbusive, moderationMode } from "./moderation.mjs";
import { createCommentator, templateLine } from "./commentary.mjs";
import { answerQuestion } from "./ask.mjs";

// Load server/.env when present; variables already set in the shell take priority.
try {
  process.loadEnvFile();
} catch (e) {
  if (e.code !== "ENOENT") console.warn("Could not load .env:", e.message);
}

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET || "change-this-secret-before-production";
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@krikbuzz.local").toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin123!";

const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") || true }));
app.use(express.json({ limit: "32kb" }));

/* ------------------------------------------------------------------ */
/* Database                                                            */
/* ------------------------------------------------------------------ */

const db = new Database(process.env.DB_PATH || "./krikbuzz.sqlite");

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users(
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'fan',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS matches(
    id TEXT PRIMARY KEY,
    home TEXT NOT NULL,
    away TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'live',
    venue TEXT NOT NULL,
    innings INTEGER NOT NULL DEFAULT 2,
    target INTEGER NOT NULL DEFAULT 200,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS balls(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    match_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    innings INTEGER NOT NULL,
    over_no INTEGER NOT NULL,
    ball_no INTEGER NOT NULL,
    runs INTEGER NOT NULL,
    bat_runs INTEGER NOT NULL,
    wicket INTEGER NOT NULL DEFAULT 0,
    legal INTEGER NOT NULL DEFAULT 1,
    commentary TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(match_id, seq),
    FOREIGN KEY(match_id) REFERENCES matches(id)
  );

  CREATE TABLE IF NOT EXISTS predictions(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    match_id TEXT NOT NULL,
    innings INTEGER NOT NULL,
    over_no INTEGER NOT NULL,
    bucket TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    locked_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, match_id, innings, over_no),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS chat(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    match_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE INDEX IF NOT EXISTS balls_match_seq ON balls(match_id, seq);
  CREATE INDEX IF NOT EXISTS chat_match_id ON chat(match_id, id);
`);

// Durable sequence history survives simulator restarts.
db.exec(`CREATE TABLE IF NOT EXISTS ball_archive (
  seq INTEGER PRIMARY KEY, match_id TEXT NOT NULL, payload TEXT NOT NULL
);`);
if (!db.prepare("PRAGMA table_info(balls)").all().some(c => c.name === 'score_json')) {
  db.exec("ALTER TABLE balls ADD COLUMN score_json TEXT");
}

/* ---------------- Seed data ---------------- */

const match = db.prepare("SELECT id FROM matches WHERE id='demo'").get();

if (!match) {
  db.prepare(
    "INSERT INTO matches(id,home,away,status,venue,innings,target) VALUES('demo','India','Australia','live','Narendra Modi Stadium, Ahmedabad',2,200)"
  ).run();
}

const seedAdmin = db.prepare("SELECT id FROM users WHERE email=?").get(ADMIN_EMAIL);

if (!seedAdmin) {
  db.prepare(
    "INSERT INTO users(id,email,password_hash,name,role) VALUES(?,?,?,?, 'admin')"
  ).run(
    crypto.randomUUID(),
    ADMIN_EMAIL,
    bcrypt.hashSync(ADMIN_PASSWORD, 12),
    "Krikbuzz Admin"
  );
}

/* ------------------------------------------------------------------ */
/* Match logic                                                         */
/* ------------------------------------------------------------------ */

const TARGET = 200;
const MAX_BALLS = 120;
const RESTART_MS = 30000;

const BATTERS = [
  "Rohit Sharma",
  "Shubman Gill",
  "Virat Kohli",
  "Suryakumar Yadav",
  "Rishabh Pant",
  "Hardik Pandya",
  "Ravindra Jadeja",
  "Axar Patel",
  "Kuldeep Yadav",
  "Jasprit Bumrah",
  "Arshdeep Singh",
];

const BOWLERS = [
  "Mitchell Starc",
  "Pat Cummins",
  "Josh Hazlewood",
  "Adam Zampa",
  "Marcus Stoinis",
];

const inningsBalls = () =>
  db
    .prepare("SELECT * FROM balls WHERE match_id='demo' AND innings=2 ORDER BY seq")
    .all();

// The whole scorecard is rebuilt from the stored deliveries, so every screen shows the same numbers.
function scoreState(balls = inningsBalls()) {
  const card = BATTERS.map((name) => ({
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    out: false,
  }));

  const bowling = BOWLERS.map((name) => ({
    name,
    legal: 0,
    runs: 0,
    wickets: 0,
  }));

  let striker = 0;
  let other = 1;
  let next = 2;
  let runs = 0;
  let wickets = 0;
  let legal = 0;

  for (const b of balls) {
    const bat = card[striker];
    const bowl = bowling[Math.floor(legal / 6) % BOWLERS.length];

    runs += b.runs;
    bowl.runs += b.runs;
    bat.runs += b.bat_runs;

    if (b.bat_runs === 4) bat.fours++;
    if (b.bat_runs === 6) bat.sixes++;

    if (b.legal) {
      bat.balls++;
      legal++;
      bowl.legal++;
    }

    if (b.wicket) {
      bat.out = true;
      wickets++;
      bowl.wickets++;

      if (next < card.length) striker = next++;
    } else if (b.runs % 2 === 1) {
      [striker, other] = [other, striker];
    }

    if (b.legal && legal % 6 === 0) {
      [striker, other] = [other, striker];
    }
  }

  const over = (n) => `${Math.floor(n / 6)}.${n % 6}`;

  const done = runs >= TARGET || wickets >= 10 || legal >= MAX_BALLS;
  const bowler = bowling[Math.floor(Math.max(0, legal - 1) / 6) % BOWLERS.length];
  const need = Math.max(0, TARGET - runs);
  const left = Math.max(0, MAX_BALLS - legal);

  return {
    runs,
    wickets,
    legal,
    overs: over(legal),
    target: TARGET,
    need,
    ballsLeft: left,
    runRate: legal ? Number((runs / (legal / 6)).toFixed(2)) : 0,
    requiredRate: left && need ? Number((need / (left / 6)).toFixed(2)) : 0,
    striker: card[striker].name,
    nextBowler: BOWLERS[Math.floor(legal / 6) % BOWLERS.length],
    bowling: bowling.map((b) => ({ ...b, overs: over(b.legal) })),
    batters: card.slice(0, next).map((c, i) => ({
      ...c,
      batting: !c.out && (i === striker || i === other),
      strikeRate: c.balls ? ((c.runs * 100) / c.balls).toFixed(1) : "0.0",
    })),
    bowler: { ...bowler, overs: over(bowler.legal) },
    done,
    result: !done
      ? ""
      : runs >= TARGET
        ? `India won by ${10 - wickets} wickets`
        : runs === TARGET - 1
          ? "Match tied"
          : `Australia won by ${TARGET - 1 - runs} runs`,
  };
}

const latestSeq = () =>
  Math.max(db.prepare("SELECT COALESCE(MAX(seq),0) seq FROM balls WHERE match_id='demo'").get().seq, db.prepare("SELECT COALESCE(MAX(seq),0) seq FROM ball_archive WHERE match_id='demo'").get().seq);

/* ------------------------------------------------------------------ */
/* Live updates and predictions                                        */
/* ------------------------------------------------------------------ */

const sockets = new Map();
const chatSockets = new Map();

function broadcast(matchId, payload, rooms = sockets) {
  const set = rooms.get(matchId);
  if (!set) return;

  const data = JSON.stringify(payload);

  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}

function bucketFor(n) {
  return n <= 5 ? "0-5" : n <= 10 ? "6-10" : "11+";
}

function scorePredictions(matchId, innings, overNo, total) {
  const preds = db
    .prepare("SELECT id,bucket FROM predictions WHERE match_id=? AND innings=? AND over_no=?")
    .all(matchId, innings, overNo);

  const order = ["0-5", "6-10", "11+"];

  const tx = db.transaction(() =>
    preds.forEach((p) => {
      const distance = Math.abs(
        order.indexOf(p.bucket) - order.indexOf(bucketFor(total))
      );

      db.prepare("UPDATE predictions SET points=? WHERE id=?").run(
        distance === 0 ? 10 : distance === 1 ? 3 : 0,
        p.id
      );
    })
  );

  tx();
  broadcast(matchId, { type: "leaderboard", matchId });
}

const commentate = createCommentator((b, line) => {
  // The id is never reused, so a late line cannot land on a ball from a newer innings.
  const { changes } = db.prepare("UPDATE balls SET commentary=? WHERE id=?").run(line, b.id);
  if (changes) broadcast("demo", { type: "commentary", matchId: "demo", seq: b.seq, commentary: line });
});

let finishedAt = 0;

function resetMatch() {
  // Keep earlier games' prediction points, then start a fresh innings.
  db.transaction(() => {
    db.prepare("UPDATE predictions SET match_id='demo:'||? WHERE match_id='demo'").run(
      Date.now()
    );
    const previous = db.prepare("SELECT * FROM balls WHERE match_id='demo' ORDER BY seq").all();
    const save = db.prepare("INSERT OR IGNORE INTO ball_archive(seq,match_id,payload) VALUES(?,?,?)");
    for (const b of previous) save.run(b.seq,b.match_id,JSON.stringify({type:'ball',matchId:b.match_id,seq:b.seq,innings:b.innings,over:b.over_no,ball:b.ball_no,runs:b.runs,batRuns:b.bat_runs,wicket:b.wicket,legal:b.legal,commentary:b.commentary,score:b.score_json ? JSON.parse(b.score_json) : undefined}));
    db.prepare("DELETE FROM balls WHERE match_id='demo'").run();
  })();

  finishedAt = 0;
  broadcast("demo", { type: "reset", matchId: "demo" });
}

// Older databases never advanced the over number and ran far past 20 overs: start those again.
{
  const row = db
    .prepare(
      "SELECT COUNT(*) n,MAX(over_no) lastOver FROM balls WHERE match_id='demo' AND legal=1"
    )
    .get();

  if (row.n > MAX_BALLS || (row.n > 6 && row.lastOver === 0)) resetMatch();
}

function createBall({ runs, batRuns = runs, wicket = 0, legal = 1, innings = 2 }) {
  const before = inningsBalls();

  const pre = scoreState(before);
  if (pre.done) return null;

  const legalBefore = before.filter((b) => b.legal).length;
  const overNo = Math.floor(legalBefore / 6);
  const ballNo = (legalBefore % 6) + 1;
  const seq = latestSeq() + 1;

  const facts = { batter: pre.striker, bowler: pre.nextBowler, runs, batRuns, wicket, legal };
  const commentary = templateLine(facts);

  const result = db
    .prepare(
      "INSERT INTO balls(match_id,seq,innings,over_no,ball_no,runs,bat_runs,wicket,legal,commentary) VALUES(?,?,?,?,?,?,?,?,?,?)"
    )
    .run("demo", seq, innings, overNo, ballNo, runs, batRuns, wicket, legal, commentary);

  const score = scoreState();
  db.prepare("UPDATE balls SET score_json=? WHERE id=?").run(JSON.stringify(score),result.lastInsertRowid);

  const ball = {
    matchId: "demo",
    seq,
    innings,
    over: overNo,
    ball: ballNo,
    runs,
    batRuns,
    wicket,
    legal,
    id: result.lastInsertRowid,
    commentary,
    score,
  };

  broadcast("demo", { type: "ball", live: true, ...ball });

  // Not awaited: the ball is already out. Skipped when nobody is watching, to save API quota.
  commentate({ ...facts, id: ball.id, seq });

  // Score an over after its sixth legal ball, or when the match ends.
  if ((legal && ballNo === 6) || score.done) {
    const total = db
      .prepare(
        "SELECT COALESCE(SUM(runs),0) total FROM balls WHERE match_id='demo' AND innings=? AND over_no=?"
      )
      .get(innings, overNo).total;

    scorePredictions("demo", innings, overNo, total);
  }

  return ball;
}

/* ---------------- Simulator ---------------- */

const randomBall = () => {
  const r = Math.random();

  if (r < 0.035) return { runs: 0, batRuns: 0, wicket: 1, legal: 1 };
  if (r < 0.13) return { runs: 6, batRuns: 6 };
  if (r < 0.25) return { runs: 4, batRuns: 4 };
  if (r < 0.31) return { runs: 0, batRuns: 0 };

  const n = [1, 1, 1, 2, 2, 3][Math.floor(Math.random() * 6)];

  return { runs: n, batRuns: n };
};

let simulatorTimer = null;

function startSimulator() {
  if (simulatorTimer) return;

  simulatorTimer = setInterval(() => {
    try {
      if (scoreState().done) {
        finishedAt ||= Date.now();

        if (Date.now() - finishedAt >= RESTART_MS) resetMatch();

        return;
      }

      createBall(randomBall());
    } catch (e) {
      console.error("simulator", e);
    }
  }, 2500);
}

/* ------------------------------------------------------------------ */
/* Authentication helpers                                              */
/* ------------------------------------------------------------------ */

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");

  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

const admin = (req, res, next) =>
  req.user?.role === "admin"
    ? next()
    : res.status(403).json({ error: "Admin role required" });

const signToken = (u) =>
  jwt.sign({ id: u.id, email: u.email, name: u.name, role: u.role }, JWT_SECRET, {
    expiresIn: "7d",
  });

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

/* ------------------------------------------------------------------ */
/* Routes: health and auth                                             */
/* ------------------------------------------------------------------ */

app.get("/api/health", (_req, res) => res.json({ status: "ok", moderation: moderationMode() }));

app.post("/api/auth/signup", async (req, res) => {
  const { email, password, name } = req.body || {};

  if (!email || !password || !name || String(password).length < 8) {
    return res
      .status(400)
      .json({ error: "name, valid email and password (8+ characters) are required" });
  }

  const normalized = String(email).trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return res.status(400).json({ error: "Invalid email" });
  }

  try {
    const user = {
      id: crypto.randomUUID(),
      email: normalized,
      name: String(name).trim(),
      role: "fan",
    };

    db.prepare("INSERT INTO users(id,email,password_hash,name,role) VALUES(?,?,?,?,?)").run(
      user.id,
      user.email,
      await bcrypt.hash(password, 12),
      user.name,
      user.role
    );

    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch {
    res.status(409).json({ error: "Email is already registered" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};

  const u = db
    .prepare("SELECT * FROM users WHERE email=?")
    .get(String(email || "").trim().toLowerCase());

  if (!u || !(await bcrypt.compare(String(password || ""), u.password_hash))) {
    return res.status(401).json({ error: "Email or password is incorrect" });
  }

  const user = publicUser(u);
  res.json({ token: signToken(user), user });
});

/* ------------------------------------------------------------------ */
/* Routes: matches                                                     */
/* ------------------------------------------------------------------ */

app.get("/api/matches", (_req, res) => {
  const matches = db
    .prepare("SELECT * FROM matches ORDER BY created_at DESC")
    .all()
    .map((m) => ({ ...m, score: scoreState() }));

  res.json({ matches });
});

app.get("/api/matches/:id/balls", (req, res) => {
  const since = Math.max(0, Number(req.query.since) || 0);

  const balls = db
    .prepare("SELECT * FROM balls WHERE match_id=? AND seq>? ORDER BY seq ASC")
    .all(req.params.id, since);

  const archived = db.prepare("SELECT payload FROM ball_archive WHERE match_id=? AND seq>? ORDER BY seq").all(req.params.id,since).map(r=>JSON.parse(r.payload));
  res.json({ balls: [...archived,...balls.map(b=>({...b,score:b.score_json ? JSON.parse(b.score_json) : undefined}))] });
});

app.get("/api/matches/:id/score", (_req, res) =>
  res.json({ score: scoreState(), seq: latestSeq() })
);

/* ------------------------------------------------------------------ */
/* Routes: predictions and leaderboard                                 */
/* ------------------------------------------------------------------ */

app.post("/api/matches/:id/predictions", auth, (req, res) => {
  const { innings, over, bucket } = req.body || {};

  if (
    !Number.isInteger(innings) ||
    !Number.isInteger(over) ||
    over < 0 ||
    !["0-5", "6-10", "11+"].includes(bucket)
  ) {
    return res.status(400).json({ error: "innings, over and valid bucket are required" });
  }

  const current = db
    .prepare(
      "SELECT innings,over_no,ball_no FROM balls WHERE match_id=? ORDER BY seq DESC LIMIT 1"
    )
    .get(req.params.id);

  if (current && current.innings === innings && current.over_no >= over) {
    return res
      .status(409)
      .json({ error: "This over has already started; predictions are locked" });
  }

  try {
    const info = db
      .prepare(
        "INSERT INTO predictions(user_id,match_id,innings,over_no,bucket) VALUES(?,?,?,?,?)"
      )
      .run(req.user.id, req.params.id, innings, over, bucket);

    res.status(201).json({
      prediction: { id: info.lastInsertRowid, innings, over, bucket, points: 0 },
    });
  } catch {
    res.status(409).json({ error: "You already predicted for this over" });
  }
});

app.get("/api/matches/:id/leaderboard", (req, res) => {
  const rows = db
    .prepare(
      `SELECT u.id,
              u.name,
              COALESCE(SUM(p.points),0) points,
              COUNT(p.id) predictions,
              SUM(CASE WHEN p.points=10 THEN 1 ELSE 0 END) exact
       FROM users u
       LEFT JOIN predictions p
         ON p.user_id=u.id AND (p.match_id=? OR p.match_id LIKE ?||':%')
       GROUP BY u.id
       ORDER BY points DESC,exact DESC
       LIMIT 100`
    )
    .all(req.params.id, req.params.id);

  res.json({ leaderboard: rows });
});

/* ------------------------------------------------------------------ */
/* Routes: chat                                                        */
/* ------------------------------------------------------------------ */

const CHAT_LIMIT = 5;
const CHAT_WINDOW_MS = 10000;
const recentByUser = new Map();

const matchExists = (id) => Boolean(db.prepare("SELECT 1 FROM matches WHERE id=?").get(id));

app.post("/api/matches/:id/chat", auth, async (req, res) => {
  const matchId = req.params.id;
  const text = String(req.body?.text || "").trim();

  if (!matchExists(matchId)) {
    return res.status(404).json({ error: "Match not found" });
  }

  if (!text || text.length > 500) {
    return res.status(400).json({ error: "Message must be 1–500 characters" });
  }

  const now = Date.now();
  const times = (recentByUser.get(req.user.id) || []).filter((t) => now - t < CHAT_WINDOW_MS);

  if (times.length >= CHAT_LIMIT) {
    const wait = Math.ceil((times[0] + CHAT_WINDOW_MS - now) / 1000);

    return res
      .status(429)
      .set("Retry-After", String(wait))
      .json({ error: `Rate limit: 5 messages per 10 seconds. Try again in ${wait}s` });
  }

  // Take the slot before the slow moderation call, so parallel requests cannot slip past.
  // Blocked messages count too.
  times.push(now);
  recentByUser.set(req.user.id, times);

  if (await isAbusive(text)) {
    return res.status(422).json({ error: "Message blocked by AI moderation" });
  }

  const info = db
    .prepare("INSERT INTO chat(match_id,user_id,name,text) VALUES(?,?,?,?)")
    .run(matchId, req.user.id, req.user.name, text);

  const msg = {
    id: Number(info.lastInsertRowid),
    matchId,
    userId: req.user.id,
    name: req.user.name,
    text,
    createdAt: new Date().toISOString(),
  };

  const event = { type: "chat", message: msg };
  broadcast(matchId, event);
  broadcast(matchId, event, chatSockets);
  res.status(201).json({ message: msg });
});

app.get("/api/matches/:id/chat", (req, res) =>
  res.json({
    messages: db
      .prepare(
        "SELECT id,user_id userId,name,text,strftime('%Y-%m-%dT%H:%M:%SZ',created_at) createdAt FROM chat WHERE match_id=? ORDER BY id DESC LIMIT 100"
      )
      .all(req.params.id)
      .reverse(),
  })
);

/* ------------------------------------------------------------------ */
/* Routes: ask the match and admin                                     */
/* ------------------------------------------------------------------ */

app.post("/api/matches/:id/ask", auth, (req, res) => {
  const question = String(req.body?.question || "").trim();
  const match = db.prepare("SELECT * FROM matches WHERE id=?").get(req.params.id);

  if (!match) return res.status(404).json({ error: "Match not found" });

  if (!question || question.length > 200) {
    return res.status(400).json({ error: "Question must be 1–200 characters" });
  }

  res.json(
    answerQuestion(question, {
      score: scoreState(),
      balls: inningsBalls(),
      match,
      batterNames: BATTERS,
      bowlerNames: BOWLERS,
    })
  );
});

app.post("/api/matches/:id/simulate", auth, admin, (req, res) => {
  const count = Math.min(120, Math.max(1, Number(req.body?.count) || 1));
  const balls = [];

  for (let i = 0; i < count; i++) {
    const b = createBall(randomBall());
    if (!b) break;
    balls.push(b);
  }

  res.json({ created: balls.length, lastSeq: latestSeq() });
});

/* ------------------------------------------------------------------ */
/* Routes: my account                                                  */
/* ------------------------------------------------------------------ */

app.patch("/api/me", auth, (req, res) => {
  const name = String(req.body?.name || "").trim();

  if (!name || name.length > 40) {
    return res.status(400).json({ error: "Name must be 1–40 characters" });
  }

  db.prepare("UPDATE users SET name=? WHERE id=?").run(name, req.user.id);

  const user = publicUser(
    db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id)
  );

  res.json({ token: signToken(user), user });
});

app.post("/api/me/password", auth, async (req, res) => {
  const { current, next } = req.body || {};

  if (String(next || "").length < 8) {
    return res.status(400).json({ error: "New password needs 8 or more characters" });
  }

  const u = db.prepare("SELECT password_hash FROM users WHERE id=?").get(req.user.id);

  if (!u || !(await bcrypt.compare(String(current || ""), u.password_hash))) {
    return res.status(400).json({ error: "Current password is incorrect" });
  }

  db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
    await bcrypt.hash(String(next), 12),
    req.user.id
  );

  res.json({ ok: true });
});

app.get("/api/me", auth, (req, res) => res.json({ user: req.user }));

app.get("/api/matches/:id/leaderboard/me", auth, (req, res) => {
  const row = db
    .prepare(
      "SELECT COALESCE(SUM(points),0) points,COUNT(*) predictions FROM predictions WHERE user_id=? AND (match_id=? OR match_id LIKE ?||':%')"
    )
    .get(req.user.id, req.params.id, req.params.id);

  res.json(row);
});

/* ------------------------------------------------------------------ */
/* Server and WebSocket                                                */
/* ------------------------------------------------------------------ */

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req, url));
});

wss.on("connection", (ws, _req, url) => {
  const matchId = url.searchParams.get("matchId") || "demo";
  let since = Math.max(0, Number(url.searchParams.get("since")) || 0);

  // Chat-only connections get chat messages and no ball replay.
  const chatOnly = url.searchParams.get("channel") === "chat";
  const rooms = chatOnly ? chatSockets : sockets;

  if (!rooms.has(matchId)) rooms.set(matchId, new Set());

  const set = rooms.get(matchId);

  ws.on("close", () => {
    set.delete(ws);
    if (!set.size) rooms.delete(matchId);
  });

  ws.on("error", () => set.delete(ws));

  if (chatOnly) {
    set.add(ws);
    return;
  }

  const replay = db
    .prepare("SELECT * FROM balls WHERE match_id=? AND seq>? ORDER BY seq ASC")
    .all(matchId, since);

  const score = scoreState();
  const archived = db.prepare("SELECT payload FROM ball_archive WHERE match_id=? AND seq>? ORDER BY seq").all(matchId,since);
  for(const b of archived) ws.send(b.payload);

  for (const b of replay) {
    ws.send(
      JSON.stringify({
        type: "ball",
        matchId,
        seq: b.seq,
        innings: b.innings,
        over: b.over_no,
        ball: b.ball_no,
        runs: b.runs,
        batRuns: b.bat_runs,
        wicket: b.wicket,
        legal: b.legal,
        commentary: b.commentary,
        score: b.score_json ? JSON.parse(b.score_json) : undefined,
      })
    );
  }

  ws.send(JSON.stringify({ type: "score", matchId, score }));
  set.add(ws);
});

startSimulator();

server.listen(PORT, () =>
  console.log(
    `Krikbuzz API + WebSocket listening on :${PORT} (chat moderation: ${moderationMode()})`
  )
);