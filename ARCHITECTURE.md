# Krikbuzz Live --- Architecture

## Overview

Mobile-first realtime cricket match centre with scores, predictions,
chat and grounded AI.

## Stack

React, Vite, CSS, Node.js, Express, WebSocket (ws), SQLite, JWT, Gemini
and optional Redis.

## Modules

-   Frontend: match centre, scorecard, predictions, leaderboard, chat,
    Ask the match, profile and admin controls.
-   Backend: authentication, match engine, prediction service, chat
    service, AI worker, simulator and WebSocket hub.

## API

-   GET /api/health
-   POST /api/auth/signup
-   POST /api/auth/login
-   GET /api/matches
-   GET /api/matches/:id/balls?since=0
-   POST /api/matches/:id/predictions
-   GET /api/matches/:id/leaderboard
-   POST /api/matches/:id/chat
-   POST /api/matches/:id/ask
-   POST /api/matches/:id/simulate (admin only)

WebSocket: /ws?matchId=demo&since=0.

## Realtime flow

Simulator produces a delivery every three seconds. Match engine
calculates the score and persists the delivery and historical score
snapshot in a transaction. Broadcast committed events with increasing
sequence numbers. Reconnecting clients retrieve missed events before
live events. Never reset sequence numbers across demo cycles.

## Data model

Users, matches, innings, deliveries, predictions, chat messages and
commentary. Use unique constraints on match delivery sequence and user
prediction per innings and over.

## Scoring

Count legal balls only for overs. Track wides, no-balls, batter runs,
extras, wickets and run rate. Support two innings and calculate the
target. Predictions lock at the first delivery and settle after the
over: 10 points for correct bucket, 3 for adjacent bucket.

## AI

Generate commentary asynchronously from persisted delivery facts. Answer
questions from stored statistics and refuse unsupported claims. Generate
three innings highlights from stored events.

## Chat

Authenticate users, limit to five messages per ten seconds, moderate
before broadcasting and return HTTP 422 for abuse.

## Security and scaling

Hash passwords, enforce admin roles server-side, validate input and
protect secrets. Use Redis pub/sub and shared durable storage for
multi-instance scaling.

## Testing

Test API contracts, scoring, replay, prediction settlement, chat and
moderation. Run 50-client WebSocket tests for the one-second delivery
target.

## Status

This is the target architecture. Complete two-innings simulation, Redis
scaling, innings summaries and load testing remain to be verified or
completed.
