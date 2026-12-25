# Krikbuzz Live — React UI

A responsive, dark cricket match-centre frontend built with React, Vite and CSS.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

## Included UI

- Match centre: live-style scoreboard, innings details, player card, ball-by-ball feed, AI insight
- Predictions: run buckets, lock state, points explainer and prediction record
- Leaderboard: podium and ranked fan table
- Fan chat: message composer, demo chat, moderation notice and rate-limit guidance
- Ask the match: suggested questions, answer panel and data-grounding explanation
- Sign in / sign up modal
- Responsive desktop, tablet and mobile navigation

## Backend integration

This is a frontend demo with illustrative match data. It does not yet connect to the required API or WebSocket contract. Replace the demo state in `src/main.jsx` with API calls:
- `GET /api/matches` and `GET /api/matches/:id/balls?since=<seq>`
- WebSocket `/ws?matchId=demo&since=<seq>`
- Auth endpoints, predictions, leaderboard, chat and ask endpoints

For production, render all match statistics from stored API data and do not use the demo AI answer as a source of truth.
