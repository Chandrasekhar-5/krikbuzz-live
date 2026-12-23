# Architecture Decisions — Krikbuzz Live

## Confirmed product decisions

| Area | Decision |
|---|---|
| Product | Mobile-first responsive web application |
| Frontend structure | Separate routes for match, predictions, leaderboard and chat |
| Match data | Multiple matches, including one always-live demo match |
| Authentication | Email/password with JWT |
| Roles | Fan and admin, enforced by backend |
| Chat identity | Registered users only |
| Deployment | Free services only if they pass uptime and realtime tests |
| Backend architecture | Modular monolith |
| Database | PostgreSQL + Prisma |
| Realtime | Native WebSocket (`ws`) |
| Simulator | Backend-owned, persistent, restart-recoverable |
| AI | Provider-independent service with non-blocking calls and fallbacks |

## Decision: modular monolith

**Why:** The challenge is time-constrained and the domain is cohesive. A modular monolith provides clear boundaries without operational overhead.

**Rejected for now:** microservices, Redis, distributed queue, separate AI service.

Revisit only if tests or hosting architecture demonstrate a need.

## Decision: native WebSocket

**Why:** The evaluator specifies a WebSocket path and message contract. Native `ws` minimizes protocol ambiguity.

## Decision: database as source of truth

**Why:** Replay, sequence ordering, persistence, and restart recovery all depend on durable state.

## Decision: AI outside critical path

**Why:** Free model endpoints can throttle or fail. Match scoring and realtime delivery must continue independently.

## Open questions to resolve during detailed specification

1. Exact hidden-test response schemas beyond the challenge brief.
2. Whether live WebSocket read access is public or token-authenticated. Recommended: public read-only match feed; authenticated mutation actions.
3. Exact request body for admin `/api/matches/:id/simulate`.
4. Demo match cycle after a full match ends: start a new innings/match cycle or reset a new demo match while preserving event history.
5. Exact supported wicket/dismissal edge cases.
6. Hosting provider that passes persistent simulator and WebSocket tests on a free plan.
7. JWT storage strategy in browser. Prefer secure HttpOnly cookie if deployment/CORS setup permits; otherwise short-lived access token held in memory with carefully designed refresh strategy. Do not persist long-lived bearer tokens in localStorage without an explicit risk decision.

## Change process

Any change to a confirmed decision must include:
- problem;
- alternatives;
- selected change;
- consequences;
- docs/tests requiring updates.
