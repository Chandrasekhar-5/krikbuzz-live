# Krikbuzz Live

A live cricket experience with a persistent demo match, real-time scoreboard and delivery updates over WebSocket, per-over predictions with leaderboards, registered-user match chat, and authentication.

## Live Demo and Repository

- **Repository:** https://github.com/Chandrasekhar-5/krikbuzz-live
- **Branch:** `main`
- **Preview:** https://krikbuzz-live-iy7q6y2xi-varri-chandra-sekhar-s-projects.vercel.app/
- **Production demo:** https://krikbuzz-live-web-ivory.vercel.app/

> The preview URL (`...-varri-chandra-sekhar-s-projects.vercel.app`) is served through Vercel Deployment Protection and may require authentication to access; this is a preview-only restriction and does not affect the production deployment. Deployment status is verified against GitHub `main`, which contains merge commit `31f67b7` (PR #3). The production homepage and match centre have been verified accessible in an incognito browser.

## Key Features

- **Match centre** — ball-by-ball feed, scoreboard, innings summaries, and match status for live and demo matches.
- **Real-time WebSocket feed** — committed deliveries broadcast over `/ws?matchId=<id>&since=<seq>` with sequence-aware replay and reconnection.
- **Predictions** — registered users submit per-over predictions (`0-5`, `6-10`, `11+` buckets); one prediction per user per over; exact = 10 points, adjacent = 3, non-adjacent = 0.
- **Leaderboards** — match leaderboard (`GET /api/matches/:id/leaderboard`) and global leaderboard (`GET /api/leaderboard`) with competition ranking.
- **Match chat** — registered users can send chat messages; messages are persisted before broadcast; rate-limited and moderated on the backend.
- **Authentication** — signup/login with JWT bearer tokens; `FAN` and `ADMIN` roles; public match viewing, authenticated actions protected server-side.
- **Demo simulator** — backend-owned, database-leased simulator that generates live deliveries for the permanent demo match.
- **Transactional outbox** — reliable post-commit event publication for chat and leaderboard updates over WebSocket.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS |
| State / data fetching | TanStack Query, React Router, Native WebSocket API |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL (Prisma ORM) |
| Realtime | `ws` WebSocket server |
| Validation | Zod (shared package `@krikbuzz/shared`) |
| Auth | JWT bearer tokens, argon2 password hashing |
| Package manager | pnpm |
| Testing | Vitest (frontend and backend) |

## Project Structure

```
Krikbuzz-live/
├── README.md
├── ARCHITECTURE.md
├── package.json              # Root workspace config (pnpm)
├── pnpm-workspace.yaml
├── render.yaml               # Render backend service definition
├── docs/                     # Detailed specifications (API contract, architecture, database, etc.)
├── apps/
│   ├── web/                  # Frontend (Vite + React + TypeScript)
│   │   ├── src/
│   │   │   ├── app/          # Router, layout, providers
│   │   │   ├── components/   # UI components (scoreboard, chat, connection indicator, etc.)
│   │   │   ├── features/     # auth, home, matches, leaderboard, predictions
│   │   │   ├── lib/          # api.ts, auth.tsx, websocket.ts, match-utils.ts, query.tsx
│   │   │   └── types/        # Frontend type definitions
│   │   ├── vercel.json       # Vercel frontend deployment config
│   │   └── package.json
│   └── api/                  # Backend (Express + TypeScript + Prisma)
│       ├── src/
│       │   ├── app/          # API app assembly, CORS, database dependencies
│       │   ├── db/           # Prisma client connection
│       │   ├── middleware/   # Auth middleware
│       │   ├── modules/      # auth, chat, cricket, dashboard, leaderboard, matches, predictions
│       │   └── server.ts     # Entrypoint: DB, API, WebSocket, simulator, outbox
│       ├── prisma/
│       │   ├── schema.prisma # Database schema
│       │   └── migrations/   # Committed Prisma migrations
│       ├── render.yaml       # Render service env vars
│       └── package.json
└── packages/
    └── shared/               # Shared Zod schemas and TypeScript interfaces
```

## Architecture Overview

Krikbuzz Live is a modular monolith: one backend process containing well-separated modules, one React frontend deployment, and PostgreSQL as the source of truth.

- **Browser** → HTTPS/WSS → **Backend** (Express + WebSocket) ↔ **PostgreSQL**
- The backend owns all authoritative state: match scores, innings, deliveries, predictions, settlements, chat, simulator lease, and outbox events.
- The frontend is a client projection of backend state; it never decides whether an over is open, a prediction is valid, or a user is authorized.
- Deliveries are persisted transactionally before being broadcast over WebSocket.
- The demo simulator runs in the backend, acquires a database lease, and generates deliveries at a fixed interval.

For the detailed architecture, see `ARCHITECTURE.md` and `docs/02-finalized-specifications/ARCHITECTURE_MASTER.md`.

## Local Setup and Installation

### Prerequisites

- Node.js >= 24 (see `engines` in root `package.json`)
- pnpm >= 10
- PostgreSQL database (local or managed)

### Installation

```bash
# Clone the repository
git clone https://github.com/Chandrasekhar-5/krikbuzz-live.git
cd krikbuzz-live
git checkout main

# Install dependencies (workspace-wide)
pnpm install

# Generate Prisma client (from apps/api)
cd apps/api
pnpm prisma:generate

# Run database migrations (from apps/api)
pnpm prisma:migrate
```

### Environment Variables

Create `.env` files from `.env.example` in each app. Never commit real values.

**Backend (`apps/api/.env`):**

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Pooled PostgreSQL connection string (Neon PgBouncer) used by the API server |
| `DIRECT_URL` | Direct PostgreSQL connection string used by Prisma CLI for migrations |
| `JWT_SECRET` | JWT signing secret (minimum 32 characters) |
| `CORS_ORIGIN` | Comma-separated list of allowed frontend origins (e.g. `https://app.example.com`). Empty = no cross-origin access |
| `PORT` | API server port (default `3000`) |
| `DEMO_MATCH_ID` | (Optional) ID of the demo match for the simulator |
| `DEMO_STRIKER_TEAM_ID` | (Optional) Striker team ID for the simulator |
| `DEMO_BOWLER_TEAM_ID` | (Optional) Bowler team ID for the simulator |

**Frontend (`apps/web/.env`):**

| Variable | Purpose |
|---|---|
| `VITE_API_BASE` | Base URL of the backend API (used for REST requests) |
| `VITE_WS_BASE` | Base URL for WebSocket connections (e.g. `wss://api.example.com`) |

> Only public URLs belong in `VITE_*` variables. Never put API secrets or credentials in frontend variables.

## Commands

All commands are run from the repository root unless noted.

| Command | Purpose |
|---|---|
| `pnpm install` | Install all workspace dependencies |
| `pnpm dev` | Start web dev server and API dev server in parallel |
| `pnpm build` | Build all workspace packages |
| `pnpm typecheck` | Run TypeScript typecheck across all packages |
| `pnpm test` | Run Vitest tests across all packages |
| `pnpm lint` | Run lint across all packages |

**Frontend (`apps/web`):**
- `pnpm dev` — Vite dev server (port 5173)
- `pnpm build` — `tsc && vite build`
- `pnpm preview` — Vite production preview
- `pnpm typecheck` — `tsc --noEmit`
- `pnpm test` — `vitest run`

**Backend (`apps/api`):**
- `pnpm dev` — `tsx watch src/server.ts`
- `pnpm build` — `tsc -p tsconfig.build.json`
- `pnpm start` — `node dist/src/server.js`
- `pnpm typecheck` — `tsc --noEmit -p tsconfig.json`
- `pnpm test` — `vitest run`
- `pnpm prisma:validate` — Validate Prisma schema
- `pnpm prisma:generate` — Generate Prisma client
- `pnpm prisma:migrate` — Deploy Prisma migrations

## Deployment Overview

- **Frontend:** Static React build deployed on Vercel (`apps/web/vercel.json`). SPA fallback rewrite to `index.html`.
- **Backend:** Persistent Node.js process on Render (`render.yaml`), with HTTP and WebSocket support. Build: `pnpm install && pnpm prisma:generate && pnpm build`. Start: `node dist/src/server.js`.
- **Database:** Managed PostgreSQL (Neon) with persistent storage. Migrations are committed under `apps/api/prisma/migrations/`.
- **Budget:** Strict ₹0/month recurring hosting budget. No formal 24/7 uptime guarantee is claimed under zero-budget free-tier infrastructure.

## Current Limitations and Demo Notes

- **Vercel Deployment Protection (preview only):** The preview URL (`...-varri-chandra-sekhar-s-projects.vercel.app`) may require authentication (team members only or password). This restriction applies to the preview deployment only and does not affect the production deployment.
- **Production accessibility:** The production homepage (`https://krikbuzz-live-web-ivory.vercel.app/`) and match centre have been verified accessible in an incognito browser without authentication.
- **Render API:** The deployed backend's public URL and `CORS_ORIGIN` configuration must be confirmed separately; the preview frontend may not be able to reach the API if the origin is not allowlisted.
- **Demo simulator:** Starts only when `DEMO_MATCH_ID`, `DEMO_STRIKER_TEAM_ID`, and `DEMO_BOWLER_TEAM_ID` are configured; otherwise the API serves without the simulator.
- **Ask the Match and admin simulation endpoints** are defined in the shared API contract types but do not yet have registered backend routes.
- **No refresh token endpoint** is implemented; session lifetime is governed by the JWT expiry configured in `JWT_SECRET`.

## Detailed Specifications

The `docs/` directory contains the authoritative detailed specifications:

- `docs/API_CONTRACT_RECONCILIATION.md` — required REST and WebSocket endpoint contract
- `docs/02-finalized-specifications/ARCHITECTURE_MASTER.md` — consolidated architecture baseline
- `docs/01-baseline/ARCHITECTURE.md` — original architecture document
- `docs/01-baseline/CRICKET_ENGINE_SPEC.md` — cricket engine and simulator specification
- `docs/01-baseline/DATABASE_DESIGN.md` — database schema design
- `docs/SOURCE_OF_TRUTH.md` — precedence rules for reconciling baseline vs finalized specs

See `docs/MANIFEST.md` for the full document inventory and checksums.