# Krikbuzz Live — Coding Agent Implementation Handoff

## Mission

Implement Krikbuzz Live from the specifications in this package. Preserve the frozen architecture and domain invariants. Work incrementally, test each phase, and report evidence.

## Mandatory reading order

1. `README.md`
2. `ARCHITECTURE_MASTER.md`
3. `DECISIONS.md`
4. `docs/CRICKET_ENGINE_SPECIFICATION.md`
5. `docs/DATABASE_AND_PREDICTION_SPECIFICATION.md`
6. `docs/AI_AND_CHAT_SPECIFICATION.md`
7. `docs/FRONTEND_UX_SPECIFICATION.md`
8. `docs/DEPLOYMENT_AND_RELIABILITY_SPECIFICATION.md`

## Non-negotiable rules

- Do not silently change frozen decisions.
- Do not invent API schemas or event payloads where the spec says they are unresolved.
- Do not put authoritative cricket, prediction, ranking, moderation or authorization logic in the frontend.
- Do not use browser timers as the simulator.
- Do not broadcast an event before its transaction commits.
- Do not reset the demo match ID, cycle history or per-match delivery sequence.
- Do not allow duplicate predictions for a user and MatchOver.
- Do not let AI availability block score persistence or delivery broadcasting.
- Do not bypass moderation during provider outage.
- Do not introduce a paid dependency; budget is ₹0/month.
- Do not fake live data when the backend is unavailable.
- Do not claim tests passed unless they were actually run and results are available.

## Required workflow

### Phase 0 — Repository reconnaissance
- Inspect existing repository structure, branches, package files and current implementation.
- Identify what already exists and what is missing.
- Report stack, current status, build/test commands and integration risks.
- Do not overwrite existing work before understanding it.

### Phase 1 — Contract and schema alignment
- Reconcile Prisma schema, domain types and API contracts.
- Define exact REST request/response schemas and WebSocket event envelope.
- Define JWT transport and admin role bootstrap.
- Resolve open integration dependencies in `DECISIONS.md`.
- Stop and request approval for any conflict with frozen decisions.

### Phase 2 — Backend foundation
- Implement database schema/migrations and auth.
- Implement pure cricket engine and tests.
- Implement match/cycle/innings/over persistence.
- Implement transactional delivery commit, sequence allocation and outbox.
- Implement simulator lease and restart-safe simulator orchestration.

### Phase 3 — Realtime and match APIs
- Implement match listing, match centre, scorecard and cycle history.
- Implement WebSocket subscribe/replay/resync and ordering guarantees.
- Test 50 concurrent clients and latency target in deployed staging.

### Phase 4 — Predictions and leaderboards
- Implement transactional prediction lock/submission race handling.
- Implement idempotent settlement.
- Implement match/global leaderboard aggregation and competition ranking.
- Add concurrency and integration tests.

### Phase 5 — AI and chat
- Implement asynchronous commentary jobs and deterministic fallback.
- Implement retrieval-first Ask the Match.
- Implement chat persistence, rate limiting and hybrid moderation outage policy.
- Test AI outage without affecting cricket engine.

### Phase 6 — Frontend
- Implement design tokens, shell and responsive navigation.
- Implement auth, match listing and match centre.
- Implement sequence-aware WebSocket client.
- Implement scorecard, predictions, leaderboards, chat, Ask the Match, profile and admin.
- Implement all loading, empty, error, locked, settled and offline states.

### Phase 7 — Deployment and release
- Select providers only after free-tier verification.
- Deploy staging and run reliability acceptance tests.
- Verify database export/restore.
- Verify restart recovery and simulator exclusivity.
- Deploy demo/production only after release checklist passes.

## Required reporting format after each phase

1. Summary of implemented work.
2. Files created/modified.
3. Commands run.
4. Test results with exact counts.
5. Known failures and unresolved issues.
6. Security and data-integrity considerations.
7. Next proposed phase.
8. Explicit statement of whether any frozen decision was changed.

## Definition of done

A feature is not done because code compiles. It is done when:
- The relevant specification is implemented.
- Tests cover normal, edge and failure paths.
- Backend authority boundaries are respected.
- Data integrity and concurrency requirements are met.
- UI states are implemented where applicable.
- Test evidence is reported.
