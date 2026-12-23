# Krikbuzz Live

A mobile-first, real-time cricket match centre with live ball-by-ball updates, predictions, leaderboard, fan chat, and grounded AI features.

## Product objective

Build a working, publicly accessible web application that satisfies the India AI Open Full Stack Developer challenge. The backend is the source of truth for match state, scoring, predictions, chat, and replay.

## Core decisions

- Frontend: React + TypeScript + Vite + Tailwind CSS.
- Backend: Node.js + Express + TypeScript.
- Database: PostgreSQL with Prisma.
- Realtime: native WebSocket (`ws`) using the required `/ws?matchId=<id>&since=<seq>` contract.
- Authentication: email/password, bcrypt password hashes, JWT.
- Chat: authenticated users only.
- Match data: multiple matches; at least one always-live demo match.
- Deployment: free services only if they pass persistent-process, WebSocket, uptime, and public-link tests.
- Architecture: modular monolith; no microservices or Redis unless a demonstrated requirement justifies them.

## Documentation map

1. `PRODUCT_REQUIREMENTS.md` — user-facing behaviour and acceptance criteria.
2. `ARCHITECTURE.md` — system components, boundaries, data flows, deployment.
3. `DATABASE_DESIGN.md` — entities, relationships, constraints, indexes.
4. `API_SPECIFICATION.md` — REST and WebSocket contracts.
5. `CRICKET_ENGINE_SPEC.md` — scoring rules and simulator lifecycle.
6. `AI_DESIGN.md` — commentary, Ask the Match, moderation, provider abstraction.
7. `TEST_PLAN.md` — unit, integration, contract, concurrency, and E2E tests.
8. `DEPLOYMENT.md` — environment, hosting gates, migration and operations.
9. `DEVELOPMENT_PLAN.md` — implementation order and definition of done.
10. `AGENTS.md` — instructions for Codex and future coding agents.
11. `DECISIONS.md` — confirmed decisions and explicit open questions.

## Local development (target)

Exact commands will be finalized once the repository scaffold and package scripts are created. Do not invent commands in implementation; keep this file aligned with the actual scripts.

## Project principles

- Preserve the challenge's required endpoint paths and parameter names.
- Persist a delivery before broadcasting it.
- Database state is authoritative; browser state is a projection.
- Reconnect replay must not lose or reorder events.
- AI must never block the live feed or invent match facts.
- Every mandatory requirement needs an automated test and evidence.
- Never commit secrets, tokens, cookies, or production environment files.
