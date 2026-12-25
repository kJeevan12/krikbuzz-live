# Krikbuzz Live — Full-stack starter

Dark React/Vite cricket centre + Express API + SQLite persistence + native WebSocket fan-out + always-on demo simulator.

## Requirements
Node.js 20+ recommended.

## Start backend
```bash
cd server
cp .env.example .env
npm install
npm run dev
```
API: `http://localhost:4000`; health: `GET /api/health`; WebSocket: `ws://localhost:4000/ws?matchId=demo&since=0`.

## Login Credentials

### Fan Login
- Sign up using any valid email address and password.
- After registration, use the same email and password to log in.

### Admin Login
- Email: admin@krikbuzz.local
- Password: ChangeMe123!

## Start frontend
In another terminal:
```bash
cd client
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173`.

## API contract implemented
- `GET /api/health`
- `POST /api/auth/signup`, `POST /api/auth/login` (JWT bearer token; signup is fan role)
- `GET /api/matches`, `GET /api/matches/:id/balls?since=seq`, `GET /api/matches/:id/score`
- `WS /ws?matchId=demo&since=seq`: replay then live ball events
- `POST /api/matches/:id/predictions` (one per fan / innings / over; rejects after over starts)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` (5 messages / 10 seconds, basic abuse filter, HTTP 422)
- `GET /api/matches/:id/chat`
- `POST /api/matches/:id/ask` (answers only from stored/seeded match data; unknown questions are refused)
- `POST /api/matches/:id/simulate` (admin-only)

## Notes / production hardening
The demo simulator writes a ball every 2.5 seconds and persists its sequence in SQLite. WebSocket clients pass their last sequence to replay missed deliveries before live events. For production, use PostgreSQL and Redis pub/sub across API instances, shared rate-limit storage, robust AI moderation, observability, TLS, secure secret management, and a real cricket data provider. The demo answer facts are clearly illustrative; replace seeded batting-card facts with fully normalized player/innings tables before real deployment. No external LLM key is required for the safe grounded-answer fallback. To add Gemini commentary, wire an async queue/worker and never await it in the ball broadcast path.


## Refinement notes
This archive excludes node_modules, local environment files and SQLite data. Run `npm install` separately in server and client. The ball sequence and archived replay are persisted across simulator cycles; score snapshots are stored for new deliveries. Legacy deliveries without snapshots have no historical score attached. The frontend build command is corrected. Redis, two-innings simulation, and full load verification remain outstanding. This archive has not been end-to-end tested in the target Windows environment.

