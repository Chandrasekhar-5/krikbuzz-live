# Development Plan — Krikbuzz Live

## 1. Execution principles

- Implement in dependency order.
- Keep `main` deployable; use short-lived feature branches if helpful.
- One primary coding agent edits the repository at a time.
- Every task has acceptance criteria and tests.
- Do not add bonus scope until mandatory requirements pass.
- Update docs when contracts or decisions change.

## 2. Workstreams and dependencies

### Phase 0 — Foundation
- Scaffold frontend/backend workspace.
- Configure TypeScript, linting, formatting, tests.
- Add environment validation.
- Add CI and health endpoint.
- Establish shared API/event types.

Done when clean install, build, lint, and test commands work.

### Phase 1 — Data and authentication
- Prisma schema and migrations.
- Seed fictional teams, players, multiple matches and one demo match.
- Signup/login/JWT.
- Server role enforcement.

Done when auth integration tests pass and fan/admin access is verified.

### Phase 2 — Cricket engine and simulator
- Pure scoring engine.
- Delivery persistence transaction.
- Atomic sequence allocation.
- Demo simulator and lease.
- Recovery after restart.

Done when rules tests pass and demo match produces persistent deliveries every three seconds.

### Phase 3 — Realtime
- WebSocket server.
- Replay query.
- Gap-free replay/live handoff.
- Client reconnect and deduplication.
- 50-client test.

Done when contract and load tests pass.

### Phase 4 — Predictions and leaderboard
- Prediction submission.
- Unique constraint and lock logic.
- Over settlement.
- Idempotent scoring.
- Leaderboard.

Done when all prediction tests pass.

### Phase 5 — Frontend match experience
- Match list and routes.
- Match overview/scoreboard.
- Commentary feed.
- Predictions and leaderboard screens.
- Responsive layout and states.

Done when E2E flow works on desktop and mobile viewport.

### Phase 6 — Chat and AI
- Chat persistence/rate limit.
- AI moderation and HTTP 422.
- AI commentary asynchronous pipeline.
- Ask Match grounded query intents.

Done when provider-failure tests prove the live feed remains unaffected.

### Phase 7 — Deployment and hardening
- Deploy database/backend/frontend.
- Test WSS and always-live simulator.
- Run smoke tests and public tests.
- Fix security and UX issues.
- Complete docs and submission summary.

## 3. Suggested time allocation

Use actual remaining time rather than assuming a full five days. Prioritize:
1. Contract and database correctness.
2. Simulator and replay.
3. Predictions.
4. Chat and AI.
5. UI polish.
6. Bonus features only if all mandatory items pass.

## 4. Definition of done

A feature is done only when:
- implementation exists;
- validation and authorization exist;
- automated tests pass;
- loading/error/empty UX exists where applicable;
- docs reflect actual behaviour;
- deployed behaviour has been smoke-tested if public-facing.

## 5. Agent handoff

At the end of every work session, update:
- `STATUS.md` with completed/in-progress/blocked tasks;
- exact commands run and results;
- changed files;
- known bugs;
- next three actions;
- any architecture decisions changed.

Never rely on chat history alone for project continuity.
