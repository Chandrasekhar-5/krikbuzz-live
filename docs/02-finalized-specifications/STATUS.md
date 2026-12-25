# Krikbuzz Live — Engineering Status

**Current status:** Backend and frontend foundation implemented. Backend APIs and tests passing. Frontend scaffolded with typechecks and build passing.

## Completed documentation

- [x] Cricket engine and demo simulator specification.
- [x] Database and prediction specification.
- [x] AI and chat specification.
- [x] Frontend and UX specification.
- [x] Deployment and reliability specification.
- [x] Master architecture integration guide.
- [x] Decision register.
- [x] Coding agent handoff instructions.

## Implemented backend features

- [x] Authentication: signup/login with JWT (HS256), FAN-only public signup, Argon2id password hashing, email normalization, duplicate email rejection
- [x] Match listing: `GET /api/matches` with team summaries, demo match highlighted
- [x] Ball replay: `GET /api/matches/:id/balls?since=<seq>` with absolute ball numbering
- [x] WebSocket: `/ws?matchId=<id>&since=<seq>` with replay, sequential polling, disconnect-safe lifecycle
- [x] Predictions: `POST /api/matches/:id/predictions` with transactional MatchOver locking, FAN-only auth
- [x] Leaderboards: `GET /api/matches/:id/leaderboard` and `GET /api/leaderboard` with SQL RANK() competition ranking
- [x] Health: `GET /api/health` returning `{"status":"ok"}`
- [x] Security: Helmet headers, restricted CORS, Bearer token auth
- [x] Simulator: `MatchWebSocketService` backend-owned demo simulator with database lease, transactional delivery persistence, idempotent shutdown

## Frontend (apps/web)

- [x] React + Vite + Tailwind + React Router + TanStack Query scaffolded
- [x] Auth pages: signup, login with JWT storage
- [x] Match listing with demo match highlight
- [x] Match centre with WebSocket ball replay, prediction submission, leaderboard
- [x] Global leaderboard page
- [x] Health check integration
- [x] Typecheck and production build passing

## Infrastructure

- [x] Database seed script: `scripts/seed-demo.ts` (idempotent demo match seeding)
- [x] Prisma schema with User, Team, Player, Match, MatchCycle, Innings, MatchOver, Delivery, Prediction, ChatMessage, SimulatorLease, OutboxEvent models

## Test results

- API: 51 passed, 9 skipped (PostgreSQL integration tests need DATABASE_URL)
- Shared: 13 passed, 0 skipped
- Typechecks: all packages pass
- Production builds: all packages pass

## Not yet implemented

- [ ] Chat endpoints (POST/GET /api/matches/:id/chat)
- [ ] Ask the Match endpoint
- [ ] AI commentary generation
- [ ] Admin /simulate endpoint
- [ ] Scorecard page
- [ ] PostgreSQL integration tests against krikbuzz_test (need DATABASE_URL)

## Next steps

1. Configure DATABASE_URL pointing to krikbuzz_test and run PostgreSQL integration tests
2. Implement chat endpoints and frontend chat integration
3. Deploy backend and frontend to staging for end-to-end verification
