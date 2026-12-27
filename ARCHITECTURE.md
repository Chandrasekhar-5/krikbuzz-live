# Krikbuzz Live — Architecture

**Status:** Documents the implemented system. Clearly distinguishes implemented features from planned or incomplete features.  
**Budget:** ₹0/month recurring hosting budget.  
**Detailed specs:** See `docs/` directory (linked throughout).

---

## 1. System Architecture

### Mermaid Diagram

```mermaid
graph TD
    Browser[Browser: React + TypeScript + Vite]
    HTTPS[HTTPS / WSS]
    Backend[Backend: Express + TypeScript + Node]
    WS[WebSocket Server: /ws]
    Postgres[(PostgreSQL: source of truth)]
    Simulator[Demo Simulator: backend-owned]
    Outbox[Outbox Processor: transactional events]

    Browser -->|REST API| Backend
    Browser -->|WSS feed| WS
    WS --> Backend
    Backend -->|queries & mutations| Postgres
    Postgres -->|lease & state| Simulator
    Simulator -->|persist delivery| Postgres
    Postgres -->|outbox events| Outbox
    Outbox -->|broadcast after commit| WS
    Backend -->|JWT auth| Postgres
```

### Component Responsibilities

| Component | Responsibility |
|---|---|
| **Frontend** (`apps/web`) | React SPA: match listing, match centre (ball-by-ball feed, scoreboard, innings), predictions, leaderboard, chat, login/register. Client projection of backend state only. |
| **Backend** (`apps/api`) | Express API server, WebSocket server (`ws`), authentication (JWT), cricket domain engine, simulator orchestration, prediction/settlement/leaderboard services, chat + moderation, outbox processor. |
| **PostgreSQL** | Source of truth: users, teams, players, matches, cycles, innings, overs, deliveries, predictions, settlements, chat messages, simulator lease, outbox events, AI outputs. Managed via Prisma ORM with committed migrations. |
| **Shared** (`packages/shared`) | Zod validation schemas and TypeScript interfaces consumed by both frontend and backend. |

### Authority Boundaries

| Domain | Authority |
|---|---|
| Match score, innings, delivery ledger | Backend cricket engine + PostgreSQL |
| Delivery event sequence (`seq`) | PostgreSQL/backend, allocated atomically |
| Prediction acceptance and lock | Backend + transactional DB operation |
| Prediction settlement and points | Backend + PostgreSQL (idempotent) |
| Leaderboard rank | Backend aggregation (competition ranking) |
| Chat sender identity | Authenticated backend session (JWT) |
| Chat moderation decision | Backend moderation pipeline |
| Frontend display state | Client projection; never authoritative |

The browser does **not** decide whether an over is open, a prediction is valid, a score is final, or a user is authorized.

---

## 2. Implemented vs Planned Features

### Implemented (in code)

| Feature | Status | Notes |
|---|---|---|
| REST: `GET /api/health` | ✅ | Public, returns `{"status":"ok"}` |
| REST: `POST /api/auth/signup` | ✅ | Public, assigns `FAN` role server-side |
| REST: `POST /api/auth/login` | ✅ | Public, returns `{token, user}` |
| REST: `GET /api/matches` | ✅ | Public match summaries including demo match |
| REST: `GET /api/matches/:id/balls?since=` | ✅ | Public, committed deliveries ascending by `seq` |
| WebSocket: `/ws?matchId=<id>&since=<seq>` | ✅ | Public read-only, sequence-aware replay |
| REST: `POST /api/matches/:id/predictions` | ✅ | Authenticated `FAN`, buckets `0-5\|6-10\|11+` |
| REST: `GET /api/matches/:id/leaderboard` | ✅ | Match leaderboard |
| REST: `GET /api/leaderboard` | ✅ | Global leaderboard (additive) |
| REST: `POST /api/matches/:id/chat` | ✅ | Authenticated `FAN`, persisted before broadcast |
| REST: `GET /api/matches/:id/chat` | ✅ | Authenticated, cursor-based history |
| WebSocket: `chat` event broadcast | ✅ | After chat message commit |
| WebSocket: `leaderboard.updated` event broadcast | ✅ | After settlement commit (PR #3) |
| CORS allowlist via `CORS_ORIGIN` | ✅ | Secure by default (empty = no cross-origin access) |
| Demo simulator with DB lease | ✅ | Backend-owned, starts only when `DEMO_*` env vars set |
| Outbox processor | ✅ | Reliable post-commit event publication |
| Frontend: match centre, predictions, chat, leaderboard | ✅ | React + TanStack Query + native WebSocket |
| Frontend: login/register, auth context | ✅ | JWT stored in `localStorage` |

### Planned / Incomplete (NOT yet implemented)

| Feature | Status | Notes |
|---|---|---|
| `POST /api/matches/:id/ask` (Ask the Match) | ❌ | Type exists in `packages/shared`; no backend route registered |
| `POST /api/matches/:id/simulate` (admin simulation) | ❌ | API contract defines it; no backend route registered |
| Frontend routes `/matches/:matchId/commentary`, `/scorecard`, `/profile`, `/admin` | ❌ | Not in `apps/web/src/app/router/router.tsx` |
| Refresh token / logout endpoint | ❌ | No refresh endpoint; session lifetime governed by JWT |
| AI commentary generation | ⚠️ | `AIOutput` model exists in schema; no AI provider route wired |

No endpoints, environment variables, scripts, or AI integrations have been invented beyond what exists in the codebase.

---

## 3. Frontend Architecture

### Stack

- React 18, TypeScript, Vite
- Tailwind CSS (`tailwind-merge`, `clsx`)
- React Router (`react-router-dom`)
- TanStack Query (`@tanstack/react-query`) for server state
- Native WebSocket API for realtime feed
- Lucide React for icons
- Vitest for testing

### Key Files

| File | Purpose |
|---|---|
| `apps/web/src/App.tsx` | Root: `QueryProvider` > `AuthProvider` > `Router` |
| `apps/web/src/app/router/router.tsx` | Route definitions: `/`, `/login`, `/register`, `/matches`, `/matches/:matchId`, `/matches/:matchId/predictions`, `/leaderboard`, `*` |
| `apps/web/src/lib/api.ts` | REST API client (`api.get`, `api.post`), `ApiError`, `matchesApi`, `predictionsApi`, `leaderboardApi`, `chatApi`, `authApi` |
| `apps/web/src/lib/websocket.ts` | `useWebSocket` hook: `buildWebSocketBase()`, connection lifecycle, reconnect (max 10 attempts), dedupe by `seq`, handles `ball`, `chat`, `leaderboard.updated` |
| `apps/web/src/lib/auth.tsx` | `AuthProvider`: JWT + user in `localStorage` (`kb_token`, `kb_user`), `isAuthenticated` derived from token |
| `apps/web/src/lib/match-utils.ts` | `computeMatchState()`: derives innings/match score from ball events, overs format, run rate |
| `apps/web/src/lib/query.tsx` | TanStack `QueryClient` provider |

### WebSocket URL Construction (production)

`buildWebSocketBase()` in `apps/web/src/lib/websocket.ts`:
1. If `VITE_WS_BASE` is set → use it directly.
2. Else in production (Vite's built-in `import.meta.env.PROD` is `true`) → require `VITE_API_BASE`; derive `wss://` from its host. **Throws** if `VITE_API_BASE` is missing (no silent fallback to page origin).
3. Else (development) → `ws://localhost:3000`.

The socket URL is `{wsBase}/ws?matchId=<id>&since=<lastSeq>`.

---

## 4. Backend Architecture

### Stack

- Node.js, Express 5, TypeScript
- Prisma ORM with PostgreSQL (`@prisma/client`, `pg`)
- `ws` library for WebSocket server
- `jsonwebtoken` for JWT, `argon2` for password hashing
- `cors` with allowlist from `CORS_ORIGIN`
- `helmet` for security headers
- `dotenv` for env loading
- Vitest for testing

### Entry Point

`apps/api/src/server.ts`:
1. Loads JWT config and parses `PORT`.
2. Connects to PostgreSQL (Prisma).
3. Builds Express app via `createApiApp()` (CORS, routes, auth error handler).
4. Starts HTTP server, then creates `MatchWebSocketService(server, prisma)` at path `/ws`.
5. Wires `setChatBroadcast` and `setLeaderboardBroadcast` callbacks to `wsService`.
6. Starts demo simulator only if `DEMO_MATCH_ID`, `DEMO_STRIKER_TEAM_ID`, `DEMO_BOWLER_TEAM_ID` are all set.
7. Starts outbox processor.
8. Installs shutdown hooks (stop WS, simulator, outbox, close server).

### CORS Configuration

`apps/api/src/app/api-app.ts`, `getCorsOrigin()`:
- Reads `CORS_ORIGIN` from `process.env`.
- Comma-separated, trimmed, empty entries filtered.
- Empty/unset → `false` (no cross-origin access; secure by default).
- Applied to `cors({ origin: getCorsOrigin(), methods: [...], allowedHeaders: ["Content-Type","Authorization"], credentials: false, optionsSuccessStatus: 204 })`.

### Modules

| Module | Responsibility |
|---|---|
| `auth` | Signup/login, JWT issuance/verification, role-based auth middleware, error handler |
| `matches` | `GET /api/matches`, `GET /api/matches/:id/balls`, WebSocket service (`matches-ws.ts`) |
| `predictions` | `POST /api/matches/:id/predictions`, prediction service with locking |
| `leaderboard` | `GET /api/matches/:id/leaderboard`, `GET /api/leaderboard` |
| `chat` | `POST /api/matches/:id/chat`, `GET /api/matches/:id/chat`, moderation, rate limiting |
| `cricket` | Simulator, delivery persistence, cycle transition, prediction settlement, outbox processor |
| `dashboard` | `GET /api/v1/dashboard/admin` (admin only) |

---

## 5. REST API and WebSocket Communication

### REST Endpoints (implemented)

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | None | `{"status":"ok"}` |
| POST | `/api/auth/signup` | None | `{email,password,name}` → `{token,user}` |
| POST | `/api/auth/login` | None | `{email,password}` → `{token,user}` |
| GET | `/api/matches` | None | Public match summaries |
| GET | `/api/matches/:id/balls?since=` | None | Committed deliveries after `seq`, ascending |
| POST | `/api/matches/:id/predictions` | Bearer JWT (FAN) | `{innings,over,bucket}` → `{prediction}` |
| GET | `/api/matches/:id/leaderboard` | None | Match leaderboard entries |
| GET | `/api/leaderboard` | None | Global leaderboard entries |
| POST | `/api/matches/:id/chat` | Bearer JWT (FAN) | `{text}` → `{message}`; 422 if blocked/rate-limited |
| GET | `/api/matches/:id/chat` | Bearer JWT | Cursor-based message history |
| GET | `/api/v1/dashboard/admin` | Bearer JWT (ADMIN) | Admin health check |

### WebSocket Endpoint

| Path | Auth | Description |
|---|---|---|
| `/ws?matchId=<id>&since=<seq>` | None (public read-only) | Replays committed deliveries with `seq > since`, then live-polls every 1s. Broadcasts `ball`, `chat`, and `leaderboard.updated` events. No JWT in query string. |

### Ball Event Envelope

```json
{
  "type": "ball",
  "seq": 101,
  "matchId": "...",
  "ball": {
    "innings": 1,
    "over": 12,
    "ball": 3,
    "batRuns": 4,
    "extraRuns": 0,
    "totalRuns": 4,
    "isLegal": true,
    "isWicket": false,
    "cycleNumber": 1
  }
}
```

### Replay / Reconnection

- Client includes `since` = last processed sequence on connect.
- Server replays committed deliveries with `seq > since` in ascending order.
- After replay, server polls for new deliveries every 1s (sequential, one poll at a time per client).
- Client deduplicates by `seq` (ignores `seq <= lastSeq`).
- On disconnect, client reconnects with bounded backoff (max 10 attempts, delay capped at 10s).
- `connected` status is set only after a real `onopen` handshake.

---

## 6. Cricket Engine and Simulator Lifecycle

### Simulator (`apps/api/src/modules/cricket/services/simulator.service.ts`)

- Backend-owned demo simulator; never runs in the browser.
- Acquires a database-backed `SimulatorLease` so only one instance runs per match.
- Interval: 2500ms per tick (configurable).
- On start: seeds strike state from the locked `Innings` DB row, or reconstructs from the delivery ledger via `reconstructStrikeStateFromLedger`, or initializes from batting squad order.
- Each tick: generates a weighted random delivery outcome (dots, singles, boundaries, wides, no-balls, byes, wickets), persists via `DeliveryPersistenceService`, updates in-memory state **only after commit**.
- On innings 1 completion: transitions to innings 2 (teams reverse, target = first innings total + 1).
- On innings 2 completion: finalizes cycle, determines winner, stops simulator.
- Lease renewed on each tick (30s expiry).
- On tick conflict/integrity error: advances over, refreshes strike state from DB.

### Delivery Persistence

- Transactional: insert `Delivery`, allocate `seq` atomically, update innings/match state, insert `OutboxEvent` — all in one Prisma transaction.
- Broadcast only after transaction commit (via outbox processor post-commit callbacks).
- Unique constraint: `(matchId, seq)`.
- `seq` is `BigInt` in DB, serialized as safe integer in API.

### Cricket Engine

- Deterministic domain module, independent of HTTP/WebSocket/Prisma/AI.
- Over ends after 6 **legal** balls (not attempts).
- Wides/no-balls do not increment legal-ball count but count as delivery attempts.
- Overs display: `floor(legalBalls / 6).(legalBalls % 6)`.
- Run rate: `totalRuns / (legalBalls / 6)`, `0.00` if no legal balls.

---

## 7. Delivery Persistence, Transactional Outbox, and Event Broadcasting

### Transactional Outbox (`apps/api/src/modules/cricket/services/outbox-processor.ts`)

- Polls unpublished `OutboxEvent` rows (`publishedAt IS NULL`) every 5s (default).
- Claims events atomically with `FOR UPDATE SKIP LOCKED` inside a single transaction.
- Supported event types:
  - `over.completed` → calls `PredictionSettlementService.settle()` (creates `leaderboard.updated` outbox event in same transaction).
  - `leaderboard.updated` → acknowledges only; settlement already committed; collects update for post-commit broadcast.
- Failed events: `attemptCount` and `lastAttemptAt` incremented, `lastError` stored, remains unpublished for retry.
- Broadcast callbacks invoked **only after transaction commits**, so broadcast failure never undoes committed settlement.

### Event Broadcasting

| Event | Trigger | Delivered via |
|---|---|---|
| `ball` | New delivery committed | WebSocket live poll / replay |
| `chat` | Chat message persisted | `wsService.broadcastChat()` after commit |
| `leaderboard.updated` | Prediction settled | `wsService.broadcastLeaderboardUpdated()` after commit (PR #3) |

Broadcasts target only WebSocket clients subscribed to the matching `matchId` with `readyState === OPEN`. Closed clients are skipped safely.

---

## 8. Sequence Numbers, Replay, and Reconnection

- `seq` is `BigInt` in PostgreSQL, monotonically increasing per match across innings and cycles.
- Allocated atomically in the same transaction as delivery insertion.
- Unique constraint: `(matchId, seq)`.
- Client stores `lastSeq` and sends it as `since` on connect.
- Server replays `seq > since` ascending, then switches to live polling.
- Client ignores duplicate/older sequences (`seq <= lastSeq`).
- Reconnect uses last confirmed sequence; replay recovers missed deliveries.
- WebSocket `connected` status is set only after successful `onopen` (no false positives).

---

## 9. Prediction Locking, Settlement, and Leaderboard Updates

### Prediction Flow

1. User submits `{innings, over, bucket}` (`0-5`, `6-10`, `11+`).
2. Backend resolves the active `MatchCycle`, innings, and persisted `MatchOver` from match ID + innings + over.
3. Prediction submission and first delivery attempt serialize on the same `MatchOver` row/transaction lock.
4. Unique constraint: `(userId, matchOverId)` — one prediction per user per over.
5. First delivery attempt (including wide/no-ball) locks the over; subsequent predictions for that over are rejected (409 Conflict).

### Settlement

- Triggered by `over.completed` outbox event.
- Sums total runs in the over (including extras), maps to bucket.
- Scores each prediction: exact = 10, adjacent = 3, non-adjacent = 0.
- Idempotent: `PredictionSettlement` unique by `predictionId`; published only after commit.
- Creates `leaderboard.updated` outbox event in the same transaction.

### Leaderboard

- Match leaderboard: `GET /api/matches/:id/leaderboard` — aggregates settled predictions across all cycles of the stable match ID.
- Global leaderboard: `GET /api/leaderboard` — additive endpoint.
- Ranking: competition ranking (`1, 2, 2, 4`).
- Tie-break: points descending, exact predictions descending, total settled predictions descending. Alphabetical display order does not affect rank.

---

## 10. Authentication and Authorization

### Mechanism

- JWT bearer tokens (`Authorization: Bearer <token>`).
- Tokens issued on signup/login; stored in frontend `localStorage` (`kb_token`, `kb_user`).
- `argon2` password hashing.
- `JWT_SECRET` server-side only (min 32 characters).

### Roles

| Role | Assignment | Capabilities |
|---|---|---|
| `FAN` | Public signup (server-assigned, never client-supplied) | View matches, submit predictions, send chat, view leaderboard |
| `ADMIN` | Controlled server-side bootstrap only | Access `/api/v1/dashboard/admin` |

### Protected Routes

- `POST /api/matches/:id/predictions` — requires `FAN`
- `POST /api/matches/:id/chat` — requires `FAN`
- `GET /api/matches/:id/chat` — requires authentication
- `GET /api/v1/dashboard/admin` — requires `ADMIN`

### Public Routes

- `GET /api/health`, `GET /api/matches`, `GET /api/matches/:id/balls`, `GET /api/matches/:id/leaderboard`, `GET /api/leaderboard`
- WebSocket `/ws` — public read-only, no JWT in query string

### Session

- No refresh token endpoint is implemented.
- Logout clears `localStorage`; no server-side token revocation.
- Token expiry policy is not documented in implementation (open item per `docs/API_CONTRACT_RECONCILIATION.md`).

---

## 11. AI / Chat Architecture

### Chat (implemented)

- Registered users only (`requireAuthentication` + `requireRoles("FAN")`).
- Backend derives sender identity from JWT; client-supplied user ID is ignored.
- Accepted messages are persisted (`ChatMessage`) **before** broadcast.
- Rate limit: 5 message attempts per user per rolling 10 seconds; blocked attempts count.
- Moderation: deterministic obvious-abuse blocks; blocked content returns HTTP 422 and is neither persisted nor broadcast.
- `GET /api/matches/:id/chat` — authenticated, cursor-based pagination.
- Chat events broadcast over WebSocket after commit.

### Ask the Match (planned, not implemented)

- `POST /api/matches/:id/ask` is defined in `packages/shared` types (`askMatchSchema`, `AskMatchRequest/Response`) but **no backend route is registered**.
- Per `docs/API_CONTRACT_RECONCILIATION.md`: retrieval-first, authenticated fan only, explicit `insufficientData` response when data is insufficient, AI must not invent stats or mutate state.

### AI Commentary (planned, partially present)

- `AIOutput` model exists in Prisma schema (`kind`, `provider`, `model`, `content`, `status`).
- No AI provider route or controller is wired in `api-app.ts`.
- Per `ARCHITECTURE_MASTER.md`: AI is asynchronous, never on the critical scoring path, deterministic fallback available.

---

## 12. Deployment Topology

### Verified Configuration

**Backend (`render.yaml`, root):**

```yaml
services:
  - type: web
    name: krikbuzz-api
    env: node
    rootDir: apps/api
    buildCommand: pnpm install && pnpm prisma:generate && pnpm build
    startCommand: node dist/src/server.js
    envVars:
      - key: DATABASE_URL (sync: false)
      - key: DIRECT_URL (sync: false)
      - key: JWT_SECRET (sync: false)
      - key: CORS_ORIGIN (sync: false)
```

- `CORS_ORIGIN` is `sync: false` — must be set manually in the Render dashboard; it is **not** auto-synced from GitHub.
- The deployed backend must list the frontend origin(s) in `CORS_ORIGIN`, comma-separated. If unset, cross-origin requests are blocked (secure by default).

**Frontend (`apps/web/vercel.json`):**

```json
{
  "buildCommand": "pnpm build",
  "outputDirectory": "dist",
  "framework": "vite",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

- Static React build on Vercel with SPA fallback.
- Preview URL may be behind Vercel Deployment Protection (login wall); this does not indicate the production deployment status.

### Topology Summary

```
User browser (HTTPS)
   │
   ▼
Vercel static frontend (React SPA)
   │  HTTPS / WSS
   ▼
Render persistent backend (Express + ws WebSocket)
   │  PostgreSQL (Neon, pooled + direct)
   ▼
PostgreSQL (source of truth)
```

### Reliability and Consistency Decisions

| Decision | Rationale |
|---|---|
| PostgreSQL as source of truth | All authoritative state persisted; no in-memory-only match state |
| Deliveries persisted before broadcast | Prevents broadcasting uncommitted events; replay recovers after restart |
| Atomic `seq` allocation in delivery transaction | Monotonic, gap-free sequence per match |
| `FOR UPDATE SKIP LOCKED` outbox claiming | Prevents duplicate event processing across workers |
| Post-commit broadcast callbacks | Broadcast failure never rolls back committed data |
| DB-backed simulator lease | Prevents duplicate simulator workers; safe restart recovery |
| CORS allowlist (not wildcard) | Secure by default; only listed origins may make cross-origin requests |
| No JWT in WebSocket query string | Avoids token leakage in logs; public read-only viewing |
| Simulator starts only when `DEMO_*` vars set | API serves without simulator if demo not configured |
| Startup failures non-fatal for simulator/outbox | API remains available even if background workers fail |

### Known Limitations

- **No formal 24/7 uptime guarantee** under zero-budget free-tier infrastructure.
- **Vercel Deployment Protection** may block public preview access (login wall).
- **Render API health** and `CORS_ORIGIN` configuration must be confirmed separately in the Render dashboard.
- **Ask the Match and admin simulation endpoints** are not yet implemented.
- **No refresh token / server-side logout** is implemented.

---

## 13. Detailed Specifications

Rather than duplicating content, refer to `docs/`:

- `docs/API_CONTRACT_RECONCILIATION.md` — required REST/WebSocket endpoint contract and error codes
- `docs/02-finalized-specifications/ARCHITECTURE_MASTER.md` — consolidated architecture baseline
- `docs/01-baseline/ARCHITECTURE.md` — original architecture document
- `docs/01-baseline/CRICKET_ENGINE_SPEC.md` — cricket engine and simulator specification
- `docs/01-baseline/DATABASE_DESIGN.md` — database schema design
- `docs/SOURCE_OF_TRUTH.md` — precedence rules for reconciling specs
- `docs/MANIFEST.md` — document inventory and checksums