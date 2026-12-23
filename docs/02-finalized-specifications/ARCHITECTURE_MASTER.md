# Krikbuzz Live — Master Architecture

**Status:** Consolidated architecture baseline  
**Budget:** ₹0/month  
**Purpose:** Cross-document integration guide for implementation

## 1. Product shape

Krikbuzz Live is a cricket experience with:
- Multiple matches and a permanent demo match.
- A stable demo match ID and URL across cycles.
- A T20 simulator that runs on the backend.
- Live scoreboard and delivery updates over WebSockets.
- Per-over predictions and match/global leaderboards.
- Registered-user match chat with moderation.
- Asynchronous AI commentary and retrieval-first Ask the Match.

The match centre is the primary user experience. Frontend visual direction is dark sports-broadcast, with a broadcast-style match centre.

## 2. System components

```text
Browser
  ├── React + TypeScript + Vite + Tailwind
  ├── HTTP API client
  └── WebSocket client (sequence-aware)
          │ HTTPS / WSS
          ▼
Backend application
  ├── Authentication and authorization
  ├── Match/query APIs
  ├── Cricket domain engine
  ├── Simulator orchestration
  ├── Prediction and leaderboard services
  ├── Chat and moderation orchestration
  ├── Ask the Match retrieval service
  ├── AI provider adapters
  └── Outbox publisher / background processing
          │
          ▼
PostgreSQL (source of truth)
  ├── Users, teams, players, matches
  ├── Cycles, innings, overs, deliveries
  ├── Predictions and settlements
  ├── Chat messages
  ├── Simulator lease
  └── Outbox events / AI outputs
```

Initial deployment may colocate backend API, simulator and worker loops in one persistent backend process to respect the ₹0 budget. Their code responsibilities must remain modular. A separate worker can be introduced only if a free host supports it and tests pass.

## 3. Core authority boundaries

| Domain | Authority |
|---|---|
| Match score, innings and delivery ledger | Backend cricket engine + PostgreSQL |
| Delivery event sequence | PostgreSQL/backend |
| Prediction acceptance and lock | Backend + transactional database operation |
| Prediction settlement and points | Backend + PostgreSQL |
| Leaderboard rank | Backend aggregation |
| Chat sender identity | Authenticated backend session |
| Chat moderation decision | Backend moderation pipeline |
| AI commentary text | AI service, stored and associated with committed delivery |
| Frontend display state | Client projection of backend state; never authoritative |

The browser must not decide whether an over is open, a prediction is valid, a score is final, a user is an admin or a chat message passed moderation.

## 4. Match lifecycle and identity

- A match has a stable `matchId` and URL.
- The permanent demo match runs repeated cycles.
- Each completed two-innings cycle increments `cycleNumber`.
- Historical cycles and their deliveries remain stored.
- Delivery `seq` is monotonic per match across cycles and never resets.
- The current scoreboard displays the active cycle.
- Match-level leaderboard aggregation spans eligible cycles as specified by the backend.
- Prediction identity is scoped to a persisted `MatchOver`, which belongs to an innings and therefore a cycle.

## 5. Cricket engine and simulator flow

The cricket engine is a deterministic domain module, independent of HTTP, WebSockets, Prisma and AI providers.

For each tick:
1. Simulator obtains/validates its database lease.
2. Engine receives current state and a proposed delivery.
3. Engine validates the delivery and computes the next state.
4. Persistence service commits delivery, state, sequence and outbox event atomically.
5. Outbox publisher sends committed event.
6. AI commentary is queued asynchronously after the delivery commit.
7. Clients apply events in sequence order.

A delivery attempt is not necessarily a legal ball. Six legal balls complete an over. Wide and no-ball attempts can start/lock a prediction over even though they do not increment legal-ball count.

## 6. Realtime protocol invariants

The exact wire message shapes must be finalized in the API specification, but these invariants are frozen:

- PostgreSQL is the source of truth.
- Per-match sequence numbers are allocated atomically and monotonically.
- Delivery events are published only after transaction commit.
- A per-match serialized publisher preserves event order.
- Client reconnect includes the last processed sequence (`since`).
- Server enters a buffering/replay-safe connection state, captures a high-water mark, replays persisted events through that mark, then flushes buffered newer events before normal live delivery.
- Client deduplicates by sequence and detects gaps.
- On a gap or replay failure, client resynchronizes from persisted state and resumes from a known sequence.
- Initial deployment targets one backend instance. Database lease still protects simulator ownership.
- Distributed pub/sub is deferred until multi-instance scale requires it.

Acceptance target: 50 concurrent clients, broadcast latency under one second from committed event to client receipt under test conditions, correct replay, no duplicates and no applied reordering.

## 7. Prediction and leaderboard invariants

- One prediction per user per `MatchOver`.
- Prediction buckets: `0-5`, `6-10`, `11+`.
- Points: exact = 10, adjacent = 3, non-adjacent = 0.
- Prediction closes when the first delivery attempt starts, including wide/no-ball.
- Prediction submit and first delivery attempt must serialize on the same `MatchOver` row/lock.
- Settlement is idempotent, protected by unique settlement identity and transaction.
- Match and global leaderboards are supported.
- Competition ranking is `1, 2, 2, 4`.
- Tie-break criteria: points descending, exact predictions descending, total settled predictions descending. Alphabetical display order must not change rank.

## 8. AI, Ask the Match and chat invariants

### AI commentary
- Trigger after delivery commit.
- Scoreboard event is broadcast immediately; commentary may arrive later.
- Store and publish commentary separately.
- Deduplicate jobs by delivery.
- Apply timeout, bounded concurrency, bounded retries and queue shedding.
- Deterministic fallback is available.
- AI is never on the critical scoring path.

### Ask the Match
- Retrieval-first; explicit supported intents.
- PostgreSQL/backend provides factual match data.
- LLM may explain retrieved facts, but does not execute unrestricted text-to-SQL.
- Unsupported or insufficient-data questions receive explicit responses.
- AI cannot mutate cricket state.

### Chat
- Registered users only for sending.
- Persist accepted messages before broadcast.
- Backend derives sender identity from authentication.
- Limit: five messages per user per rolling ten seconds.
- Blocked messages are not persisted or broadcast.
- Moderation categories include targeted harassment, threats, hateful/discriminatory abuse, sexual harassment, spam and impersonation.
- Normal cricket banter and performance criticism are allowed.
- Hybrid outage policy: deterministic obvious-abuse blocks; confidently allowed content may pass; ambiguous content requiring semantic review is temporarily rejected.

## 9. Frontend integration

Stack:
- React + TypeScript
- Vite
- Tailwind CSS
- React Router
- TanStack Query
- Native WebSocket API
- React Hook Form + Zod
- Lucide React

Feature modules:
- auth
- home
- matches
- scorecard
- predictions
- leaderboard
- chat
- ask-match
- profile
- admin

Server data belongs in query/cache state. Realtime updates reconcile into the same cache. Local UI state remains local. Avoid duplicating authoritative business rules in the browser.

Primary routes and UI states are specified in `docs/FRONTEND_UX_SPECIFICATION.md`.

## 10. Data model integration notes

The database specification is the detailed schema authority. Important relationships:
- `Match` → many `MatchCycle`
- `MatchCycle` → innings
- `Innings` → `MatchOver`
- `MatchOver` → predictions
- `Delivery` belongs to match, innings and over
- `Prediction` unique by `(userId, matchOverId)`
- `PredictionSettlement` unique by `predictionId`
- `SimulatorLease` unique by match
- `OutboxEvent` supports reliable post-commit publication

Before implementation, ensure the detailed schema represents the cricket engine's delivery fields and the API's required projection fields consistently. Do not introduce a second competing cycle/innings identity model.

## 11. Deployment and zero-budget constraints

- Monthly recurring budget is ₹0.
- Static frontend hosting is preferred.
- Backend must be a persistent process host with WebSocket support if the always-live demo is to remain active.
- PostgreSQL must provide persistent storage and an executable export/restore path.
- No short-lived serverless function may be the sole simulator or WebSocket runtime.
- Free providers are candidates, not approved by name.
- Approval requires current terms review and deployed tests.
- Do not bypass sleep/quota restrictions with artificial keep-alive traffic or account multiplication.
- No formal 24/7 uptime guarantee is claimed.
- If free infrastructure cannot meet always-live requirements, disclose the limitation rather than faking match data.

## 12. Open integration dependencies

These must be resolved against the actual API/backend implementation before implementation is considered complete:
1. Exact REST endpoint paths and request/response schemas.
2. Exact WebSocket handshake, subscription, event envelope, replay request and replay response.
3. Session transport: secure cookie or bearer-token strategy, including refresh/logout.
4. Pagination conventions and cursor fields.
5. Exact admin permissions and bootstrap process.
6. Whether chat history reads are public or authenticated.
7. Exact upload/storage mechanism if document/media upload is included.
8. Provider-specific free-tier and quota validation.
9. Exact event names for match, delivery, commentary, prediction settlement and chat.

Do not silently invent these contracts. Record and approve them in the API specification before coding against them.

