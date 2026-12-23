# Krikbuzz Live — Deployment & Reliability Specification

**Version:** 1.0  
**Status:** Architecture finalized under a strict ₹0/month budget  
**Deployment principle:** Free-tier-first, evidence-gated, no false uptime claims

---

## 1. Purpose and constraints

This document defines the deployment topology, operational model, CI/CD, environment management, persistence, monitoring, recovery and release gates for Krikbuzz Live.

### 1.1 Hard budget constraint

The recurring hosting budget is **₹0/month**.

No architecture decision may assume:
- Paid hosting or a paid database plan.
- Paid monitoring or logging.
- Paid AI API usage.
- Paid uptime guarantees.
- Paid storage or backup capacity.

A provider's free tier must be checked against its current terms and actual resource usage before adoption. Free-tier quotas and policies can change.

### 1.2 Reliability reality

A strict zero-cost deployment cannot guarantee production-grade 24/7 availability. Free services may sleep, suspend, exhaust quotas, have limited support, or change terms.

The product must:
- Expose real connection and service status.
- Never fabricate live data when services are unavailable.
- Recover from process restarts using persisted state.
- Preserve data and event ordering.
- Document any provider-specific availability limitations.

The goal is the most reliable achievable free deployment, not an unsupported uptime promise.

---

## 2. Final logical topology

```text
                        ┌─────────────────────┐
                        │  User's browser     │
                        │ React + TypeScript  │
                        └──────────┬──────────┘
                                   │ HTTPS
                        ┌──────────▼──────────┐
                        │ Static frontend     │
                        │ hosting             │
                        └──────────┬──────────┘
                                   │ HTTPS / WSS
                        ┌──────────▼──────────┐
                        │ Backend application │
                        │ REST + WebSocket    │
                        │ Auth + domain logic │
                        └──────┬───────┬──────┘
                               │       │
                 ┌─────────────▼─┐   ┌─▼────────────────┐
                 │ PostgreSQL    │   │ Background tasks │
                 │ source truth  │   │ Simulator        │
                 │               │   │ Outbox publisher │
                 └───────────────┘   │ AI commentary    │
                                     └──────────────────┘
```

This is a logical topology. The backend and background tasks may initially run in the same persistent process/deployment, provided their responsibilities remain isolated in code.

### 2.1 Frontend hosting

Requirements:
- Free static hosting.
- HTTPS.
- SPA route fallback.
- Custom environment configuration for API and WebSocket base URLs.
- Deploy previews if available without requiring paid features.

The frontend is static and does not own simulator execution or authoritative match state.

### 2.2 Backend hosting

Requirements:
- A process that can run continuously while the provider permits it.
- Native WebSocket support with long-lived connections.
- Outbound PostgreSQL connectivity.
- Environment-variable secret management.
- Persistent process execution for simulator/background tasks.
- Deploy and restart behaviour that can be tested.

Do not use short-lived serverless functions as the only WebSocket server or simulator runtime.

### 2.3 Database

PostgreSQL remains the source of truth for:
- Match and cycle state.
- Innings and delivery records.
- Per-match event sequence.
- Match-over prediction state and settlement.
- Users and authentication-related records.
- Chat messages.
- Simulator lease.
- Outbox events.
- AI commentary records where persisted.

Do not store authoritative state only in process memory or a container's ephemeral filesystem.

### 2.4 Background work

Initial zero-budget arrangement:
- Keep the simulator module in the backend deployment.
- Keep AI commentary processing asynchronous and separately bounded.
- Keep the outbox publisher logically separate.
- Use the existing database lease to prevent multiple simulator owners.

If a provider cannot keep a persistent backend process running, the deployment does not meet the always-live demo requirement. Do not silently replace the simulator with browser timers.

---

## 3. Provider selection policy

No provider is permanently approved by brand name alone.

### 3.1 Candidate categories

| Component | Candidate category | Required evidence |
|---|---|---|
| Frontend | Free static hosting | HTTPS, SPA fallback, build/deploy limits |
| Backend | Free persistent container/VM host | WebSocket, process uptime, outbound DB access |
| Database | Free managed PostgreSQL or eligible free VM | Persistence, storage, compute, connection limits, export |
| CI/CD | GitHub Actions free allowance | Minutes and concurrency sufficient for tests |
| Monitoring | Free external uptime checks plus app logs | Check frequency, retention and quota |
| AI | Free model/provider allowance or deterministic fallback | Rate limits, availability, terms, no paid dependency |

### 3.2 Approval gate

A provider is approved only after:
1. Current free-tier terms are checked.
2. Required features are confirmed.
3. A deployment is created.
4. WebSocket and simulator tests pass.
5. Restart and persistence tests pass.
6. Quota consumption is measured.
7. Backup/export is demonstrated.
8. The project can operate without requiring an unexpected paid upgrade.

### 3.3 Prohibited workarounds

Do not:
- Send artificial traffic to bypass provider sleep or free-tier restrictions.
- Create multiple accounts to evade quotas or usage limits.
- Depend on undocumented free-tier behaviour.
- Treat promotional credits as permanent free hosting.
- Claim an uptime SLA where none exists.

If a free service sleeps or suspends, handle that state honestly.

---

## 4. Simulator and realtime reliability

### 4.1 Ownership

- Simulator runs on the backend, never in the browser.
- Database lease controls simulator ownership.
- A single active lease holder may advance the demo match.
- Lease expiry and reacquisition must be safe.
- Multiple backend processes must not create duplicate deliveries.

### 4.2 Delivery transaction

For each simulator tick:
1. Verify current lease ownership.
2. Read authoritative match state.
3. Generate the next delivery using the cricket engine.
4. Persist delivery and state changes transactionally.
5. Allocate the next per-match sequence.
6. Insert the corresponding outbox event in the same transaction.
7. Commit.
8. Publish the committed event.
9. Mark the outbox event as published.

The event must not be broadcast before its database transaction commits.

### 4.3 Restart recovery

After restart:
- Read match state from PostgreSQL.
- Reacquire simulator lease safely.
- Resume from last committed delivery.
- Do not reset sequence numbers.
- Do not duplicate a delivery that already committed.
- Retry unpublished outbox events.
- Reconcile client state through event replay or authoritative refetch.

### 4.4 WebSocket requirements

- Secure WebSocket (`wss`) in production.
- Validate origin and authentication/authorization according to the API contract.
- Support match subscription and unsubscription.
- Resume using the last processed sequence.
- Deduplicate events.
- Detect sequence gaps and replay/resynchronize.
- Reconnect with bounded exponential backoff and jitter.
- Show reconnect/offline status in the UI.

A successful HTTP health check does not prove WebSocket reliability.

---

## 5. Database persistence and backup

### 5.1 Persistence rules

- Use managed persistent PostgreSQL storage or a properly persistent database volume.
- Never rely on container-local ephemeral storage for database files.
- Use migrations under version control.
- Keep database credentials server-side.
- Use connection pooling only where compatible with the provider and ORM.
- Set sensible connection limits to avoid exhausting free-tier database capacity.

### 5.2 Backup plan

At zero cost:
- Use provider-native automated backups only if included in the free tier and verify their retention.
- Maintain a documented logical export procedure using PostgreSQL tools.
- Store exports in an approved free storage location or an encrypted local/offline copy.
- Do not claim backups are automated unless the automation is actually deployed and tested.
- Test restore into a separate database before release and periodically thereafter.

### 5.3 Recovery objectives

The project does not claim a formal paid-service RPO/RTO SLA.

Operational targets for testing:
- Committed deliveries must survive backend restart.
- Restore procedure must be documented and executable.
- Event sequence must remain monotonic.
- Unpublished outbox events must be recoverable.
- A database restore must not silently combine incompatible application and schema versions.

---

## 6. AI and chat under zero budget

### 6.1 AI provider

- AI provider calls are server-side only.
- No AI API key is exposed in the frontend.
- AI commentary is asynchronous.
- AI failures must not block score updates, delivery persistence or WebSocket delivery events.
- Apply timeout, bounded concurrency, retry limits and queue shedding.
- Use deterministic fallback commentary when configured AI service is unavailable.
- Do not make paid AI calls a production requirement.

### 6.2 Ask the Match

- Retrieval-first backend implementation.
- Use database-backed match facts.
- LLM only explains supplied facts.
- Unsupported or insufficient questions receive explicit responses.
- Apply request limits to prevent free-provider quota exhaustion.

### 6.3 Chat moderation

- Keep the agreed hybrid outage policy.
- Deterministic rules may reject obvious abuse.
- Confidently safe messages may pass when policy permits.
- Ambiguous messages requiring unavailable semantic review are temporarily rejected.
- Never disable moderation merely because an AI provider is unavailable.

---

## 7. CI/CD

Use GitHub Actions within the available free allowance.

### 7.1 Pull request pipeline

1. Install dependencies using lockfiles.
2. Run formatter/lint checks.
3. Run TypeScript checks.
4. Run frontend unit and component tests.
5. Run backend tests.
6. Validate database migrations.
7. Build frontend and backend.
8. Run relevant integration tests.

### 7.2 Main branch pipeline

1. Run required checks.
2. Build deployable artifacts.
3. Apply backward-compatible database migrations in a controlled step.
4. Deploy backend.
5. Run backend health and smoke tests.
6. Deploy frontend.
7. Run frontend/API smoke tests.
8. Report deployment result.

Do not automatically deploy a release that fails health checks.

### 7.3 Migration strategy

- Keep migrations in version control.
- Prefer expand-and-contract changes.
- Do not remove columns or change semantics while an older backend version may still use them.
- Back up/export before risky migrations when possible.
- Define rollback or forward-fix steps for every production migration.

---

## 8. Environment and secrets

Use separate local, staging and production configuration.

Example variable names:

| Variable | Purpose |
|---|---|
| `APP_ENV` | Runtime environment |
| `DATABASE_URL` | PostgreSQL connection |
| `JWT_SECRET` | JWT signing/verification |
| `FRONTEND_URL` | Canonical frontend origin |
| `CORS_ORIGINS` | Allowed HTTP origins |
| `WEBSOCKET_ALLOWED_ORIGINS` | Allowed WebSocket origins |
| `AI_PROVIDER` | Selected AI adapter |
| `AI_API_KEY` | Server-side AI credential, if used |
| `AI_MODEL` | Selected model |
| `LOG_LEVEL` | Logging verbosity |

Rules:
- Commit `.env.example` with placeholders only.
- Never commit real `.env` files.
- Never put backend secrets in `VITE_` variables.
- Never log tokens, passwords or provider keys.
- Rotate credentials if exposed.
- Use provider secret storage where available.

---

## 9. Monitoring and health checks

### 9.1 Health endpoints

- `/health/live`: process is alive.
- `/health/ready`: required dependencies are ready.
- `/health`: limited operational summary.

Public health endpoints must not reveal stack traces, credentials, private hostnames or sensitive database details.

### 9.2 Signals to monitor

| Area | Signal |
|---|---|
| API | Request count, latency, 4xx/5xx rate |
| WebSocket | Active clients, disconnects, reconnects |
| Simulator | Lease owner, last tick, tick duration |
| Events | Outbox backlog, publish delay, sequence gaps |
| Database | Connection errors, query latency, storage |
| AI | Queue depth, timeout, fallback rate |
| Deployment | Version, deployment status, last successful release |

Use free monitoring within its published limits. Application logs should remain useful even if an external monitoring provider is unavailable.

### 9.3 Alerts

Prioritize:
- Backend unreachable.
- Database unavailable.
- Simulator has not advanced within expected healthy interval.
- Outbox backlog is growing.
- WebSocket reconnect or sequence-gap rate is abnormal.
- Free-tier quota is close to exhaustion, where usage data is available.

---

## 10. Reliability acceptance tests

Run tests against the actual deployed environment.

| Test | Acceptance condition |
|---|---|
| HTTP health | Health endpoints return expected status |
| WebSocket connection | Supported clients connect and subscribe |
| 50 concurrent clients | All receive test events without application-level loss |
| Broadcast latency | Target under 1 second from committed event to client receipt under test conditions |
| Event ordering | No out-of-order applied events |
| Replay | Reconnect recovers missed events without duplicates |
| Lease exclusivity | Only one simulator owner advances a match |
| Backend restart | No lost or duplicated committed delivery |
| Database persistence | Data survives process/container restart |
| Prediction race | Lock and submission yield one authoritative backend result |
| AI outage | Scoreboard and simulator continue |
| Moderation outage | Hybrid policy remains enforced |
| Quota exhaustion | Failure is visible and does not corrupt persisted match state |
| Restore test | Backup/export can restore into a separate database |

The 50-client and under-one-second goals are acceptance targets, not provider guarantees.

---

## 11. Deployment environments

### 11.1 Local

- Docker Compose where practical.
- Local PostgreSQL.
- Backend and frontend development servers.
- Optional local AI adapter or deterministic fallback.
- Seed data for development only.

### 11.2 Staging

- Same architecture as production.
- Separate database and secrets.
- Used for migration, WebSocket, simulator and restart tests.
- Test fixtures must not be confused with production/demo match data.

### 11.3 Production/demo

- Only use providers that passed the zero-budget approval gate.
- Use production secrets.
- Enable health checks and logs.
- Run the permanent demo match through the backend simulator.
- Clearly show offline/reconnecting status during outages.

---

## 12. Rollback and incident procedures

### Backend deployment failure
1. Stop further rollout.
2. Inspect health and application logs.
3. Roll back to the last compatible backend artifact or deploy a forward fix.
4. Verify database compatibility.
5. Confirm simulator lease ownership and event sequence.

### Database failure
1. Stop unsafe write attempts.
2. Preserve available logs and provider status.
3. Restore service or recover from backup/export.
4. Verify schema version and data integrity.
5. Resume simulator only after readiness checks pass.

### WebSocket outage
1. Keep REST health and match refetch available if possible.
2. Display reconnecting/offline status.
3. Reconnect with bounded backoff.
4. Replay from last sequence or refetch authoritative state.
5. Verify no duplicate events.

### AI outage
1. Keep match engine and factual event delivery running.
2. Apply queue limits and timeouts.
3. Use deterministic fallback commentary.
4. Keep hybrid moderation policy active.
5. Resume AI processing only after provider recovery and rate-limit checks.

---

## 13. Zero-budget operating policy

- No paid upgrades without explicit approval.
- No hidden billing dependency.
- No use of promotional credits as proof of permanent free operation.
- Monitor free quotas and provider policy changes.
- Keep a provider-neutral deployment configuration where practical.
- Maintain an exportable database and documented migration path.
- If the only available free backend sleeps, disclose that the demo may pause or take time to wake.
- Do not bypass free-tier restrictions with artificial keep-alive traffic or account multiplication.

---

## 14. Final architecture decisions

| Area | Final decision |
|---|---|
| Monthly budget | ₹0 |
| Frontend | Free static hosting |
| Backend | Free persistent-process host only if it passes tests |
| WebSocket | Direct secure connection to backend |
| Database | PostgreSQL with verified persistence and export |
| Simulator | Backend-owned; database lease |
| Outbox | Persisted transactional outbox |
| AI commentary | Async, bounded, non-critical |
| Moderation | Hybrid outage policy |
| CI/CD | GitHub Actions free allowance |
| Monitoring | Free checks plus application health/logging |
| Backups | Provider-native if included plus tested logical export |
| Uptime promise | No formal 24/7 guarantee under zero budget |
| Provider approval | Evidence-gated; no vendor assumed approved |

---

## 15. Final release checklist

- [ ] Provider free-tier terms reviewed.
- [ ] Frontend HTTPS and SPA routing verified.
- [ ] Backend persistent process and WebSocket verified.
- [ ] PostgreSQL persistence and connection limits verified.
- [ ] No paid resource is required for normal operation.
- [ ] Database export and restore tested.
- [ ] Migrations tested.
- [ ] Simulator lease exclusivity verified.
- [ ] Restart recovery verified.
- [ ] Outbox retry and event replay verified.
- [ ] 50-client realtime test passed.
- [ ] Prediction lock race test passed.
- [ ] AI outage fallback passed.
- [ ] Chat moderation outage behaviour passed.
- [ ] Health checks and logs verified.
- [ ] Rollback/forward-fix procedure documented.
- [ ] UI displays offline/reconnecting states honestly.

**End of specification.**
