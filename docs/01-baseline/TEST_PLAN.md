# Test Plan — Krikbuzz Live

## 1. Test strategy

Every mandatory requirement must have automated coverage. Tests should run locally and in CI. Keep deterministic unit tests separate from live-provider smoke tests.

## 2. Unit tests

### Auth
- Password hash/verify.
- Signup normalization and duplicate email.
- JWT verification, expiry, invalid signature.
- Server assigns FAN role; client cannot self-promote.

### Cricket engine
- Legal ball, wide, no-ball, bye, leg-bye.
- Run and wicket totals.
- Legal ball counting and over display.
- Strike rotation.
- Over and innings transitions.
- Invalid dismissal handling.
- Sequence allocation invariant.

### Predictions
- Bucket mapping.
- Exact/adjacent/incorrect scoring.
- Duplicate prevention.
- Lock after over starts.
- Idempotent settlement.

### Chat
- Input validation.
- Rolling five-per-ten-second rate limit.
- Moderation allow/block.
- Blocked message not persisted.

## 3. Integration tests

- Signup/login against test PostgreSQL.
- Fan denied admin route.
- Admin allowed simulation route.
- Delivery transaction updates match/innings and inserts delivery.
- Database rollback means no broadcast.
- Prediction transaction and unique constraint.
- Chat persists before broadcast.
- Ask Match queries stored data and returns insufficient-data response when needed.

Use a real disposable PostgreSQL instance in integration tests; do not rely solely on mocked Prisma.

## 4. WebSocket contract and load tests

Must test:
- Exact path and query parameters.
- `type: "ball"` and integer increasing `seq`.
- 50 concurrent connected clients.
- Every committed ball reaches every client within one second under test environment.
- Client reconnects with `since=N` and receives all events `>N` in order.
- Replay/live transition has no gaps.
- Duplicate events are deduplicated.
- Slow/disconnected clients do not block other clients.
- Connection cleanup and heartbeat/ping behaviour.

Create a test that pauses a client, commits several balls, reconnects, and asserts exact ordered sequence list.

## 5. Simulator tests

- At least one delivery every three seconds while running.
- No overlapping tick.
- Only one worker owns demo lease.
- Restart resumes persisted match.
- Multiple backend instances do not generate duplicate demo deliveries.
- Simulator errors are logged and retried safely.

## 6. AI tests

Use a fake provider for deterministic tests:
- Commentary uses only supplied delivery facts.
- AI timeout does not delay ball event.
- Fallback commentary generated on failure.
- Ask Match cannot return fabricated numbers.
- Unsupported question returns insufficient-data response.
- Moderation block returns HTTP 422.
- Provider outage follows documented fallback policy.

Live provider smoke tests are optional and must not be required for CI.

## 7. Frontend tests

- Route rendering and direct refresh.
- Auth forms and validation.
- Scoreboard updates on ball events.
- Reconnect and stale-state indicator.
- Prediction selection and lock state.
- Leaderboard rendering.
- Chat send, rate-limit and blocked feedback.
- Ask Match loading/error/answer states.
- Mobile viewport and keyboard navigation.

## 8. End-to-end tests

Use Playwright against local or deployed stack:
1. Signup fan.
2. Login.
3. Open demo match.
4. Observe live score and commentary.
5. Submit prediction before over starts.
6. Confirm duplicate prediction rejected.
7. Send allowed chat message.
8. Send blocked message and verify 422 UI feedback.
9. Ask a question with known answer.
10. Login as admin and verify simulation controls.
11. Open same match in two browser contexts and confirm synchronized feed.

## 9. Deployment smoke tests

- `/api/health` returns expected status.
- Signup/login works on public URL.
- WebSocket upgrades over WSS.
- Simulator continues after deployment.
- Data survives backend restart.
- Incognito browser can load the app.
- No CORS, mixed-content, or exposed-secret issues.
- 50-client test run against public environment where feasible.

## 10. Evidence

Keep test commands and outputs in CI. Record screenshots or short screen recordings for:
- live scoreboard;
- reconnect replay;
- predictions/leaderboard;
- chat moderation;
- Ask the Match;
- mobile responsive layout.
