# Architecture — Krikbuzz Live

## 1. Architecture style

Use a **modular monolith**: one TypeScript backend process/deployment containing well-separated modules, one React frontend deployment, and PostgreSQL. Avoid microservices, Redis, queues, and extra infrastructure until a measured requirement justifies them.

## 2. Technology stack

| Layer | Choice |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS; selectively use accessible primitives |
| Server state | TanStack Query (recommended) |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Realtime | `ws` native WebSocket |
| Validation | Zod |
| Auth | bcrypt + JWT |
| API docs | OpenAPI |
| Unit/integration | Vitest, Supertest |
| E2E | Playwright |
| Package manager | npm (unless repository already standardizes another) |

Pin supported dependency versions and commit the lockfile.

## 3. High-level components

### Frontend
- `app`: router, providers, global error boundary.
- `features/auth`: signup/login/session.
- `features/matches`: match list, match header, scoreboard.
- `features/commentary`: ordered ball feed.
- `features/predictions`: bucket selection and history.
- `features/leaderboard`: rankings.
- `features/chat`: chat history, composer, realtime updates.
- `features/ask-match`: question UI and answer display.
- `features/admin`: protected simulator controls.
- `shared`: API client, WebSocket client, UI primitives, formatting.

### Backend
- `auth`: signup, login, JWT verification, role authorization.
- `matches`: match metadata and snapshots.
- `cricket`: scoring rules, innings and player state.
- `simulator`: always-live demo orchestration.
- `deliveries`: persistence, sequence allocation, replay.
- `realtime`: WebSocket connection management and fan-out.
- `predictions`: submission, locking, settlement, leaderboard.
- `chat`: message persistence, rate limiting, moderation.
- `ai`: provider adapter, commentary, Ask the Match, moderation.
- `admin`: protected operational endpoints.
- `common`: config, errors, logging, validation.

Business logic belongs in services, not Express route handlers.

## 4. Critical event flow

1. Simulator creates a candidate delivery from current persisted match state.
2. Cricket engine validates and calculates the resulting state.
3. A database transaction persists the delivery, updates the match/innings state, and records an event/outbox item.
4. After commit, realtime hub broadcasts the committed delivery.
5. AI commentary is requested asynchronously and later persisted/announced as a separate commentary update.
6. Client applies events by sequence and updates its view.

**Never broadcast an uncommitted delivery.** If process failure occurs after commit but before broadcast, reconnect replay recovers it from PostgreSQL.

## 5. Sequence and replay design

- `seq` is strictly increasing per match, not per connection.
- Allocate sequence transactionally. Use a per-match counter row or an equivalent atomic database operation; do not rely on `MAX(seq)+1` without locking.
- Database unique constraint: `(matchId, seq)`.
- Replay query: `WHERE matchId = ? AND seq > since ORDER BY seq ASC`.
- WebSocket subscription/replay handoff must avoid a gap. Recommended approach: register the connection in a buffering state, capture a committed high-water mark, replay `(since, highWater]`, then flush buffered events `> highWater` in order and switch to live mode. Deduplicate by sequence.
- Client stores last applied sequence and ignores `seq <= lastAppliedSeq`.
- If the client sequence is older than retained history (not expected for this challenge), return a resync-required message and a fresh snapshot.

## 6. Simulator ownership and recovery

The demo simulator is a backend-owned process, never browser-owned.

- On startup, identify the configured demo match.
- Acquire a database-backed lease/lock so only one instance runs the simulator.
- Load persisted match/innings state.
- Resume from the latest committed state.
- Generate at least one delivery every three seconds while healthy.
- Use a stable interval/scheduler with no overlapping tick execution.
- Persist state transactionally.
- Release/renew lease safely.
- On restart, recover from PostgreSQL.
- Admin simulation endpoint must be idempotent or explicitly documented as a controlled manual action.

A free hosting platform that sleeps or terminates background work is not acceptable unless the live demo requirement still passes end-to-end.

## 7. Database and consistency

PostgreSQL is the source of truth. Prisma handles schema and most data access. Use explicit transactions for:
- delivery + innings/match state updates;
- prediction creation and uniqueness checks;
- prediction settlement + score updates;
- chat persistence before broadcast.

Use database constraints for invariants rather than relying only on application checks.

## 8. AI isolation

AI provider calls must not be on the critical path for:
- delivery persistence;
- scoreboard update;
- WebSocket ball broadcast.

Use an adapter interface and timeouts. Store provider/model metadata and whether output was generated or fallback. Ask the Match must retrieve facts from PostgreSQL before prompting the model.

## 9. Security

- Hash passwords with bcrypt using an appropriate work factor.
- JWT secret only in server environment.
- Validate all input with Zod.
- Enforce roles on server routes.
- Restrict CORS to deployed frontend origin(s).
- Rate-limit login, signup, chat and AI endpoints.
- Avoid logging authorization headers, passwords, API keys or full sensitive prompts.
- Keep all provider keys server-side.
- Use HTTPS/WSS in production.
- Treat model output and user chat as untrusted input.

## 10. Deployment topology

- Frontend: static React build on a suitable static host.
- Backend: persistent Node service with HTTP and WebSocket support.
- Database: managed PostgreSQL with durable storage and backups.
- AI: external API called only from backend.

Hosting is conditional on passing:
1. continuous process / no sleep during demo;
2. WebSocket upgrade and stable connection;
3. public access from an incognito browser;
4. simulator keeps producing deliveries;
5. 50-client realtime test;
6. database persistence across backend restart.

## 11. Architecture decision records

See `DECISIONS.md`. If a change is necessary, record the reason, alternatives, impact, and migration before implementation.
