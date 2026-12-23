# Deployment and Operations — Krikbuzz Live

## 1. Deployment requirement

The challenge requires a public live link that remains usable through the evaluation period. A free tier is acceptable only if it passes the actual uptime and realtime tests.

## 2. Topology

- Frontend: static React build on a host that supports SPA fallback.
- Backend: persistent Node.js service with HTTP and WebSocket support.
- Database: managed PostgreSQL with persistent storage.
- AI provider: called by backend only.

Do not assume a serverless function host supports a continuously running simulator or long-lived WebSockets.

## 3. Hosting acceptance gate

Before selecting a provider, verify:
- free plan permits persistent web service;
- no idle sleep that stops simulator;
- WebSocket upgrade and long-lived connection are supported;
- outbound HTTPS calls to AI provider work;
- database connection limits are sufficient;
- deployment does not terminate background process unexpectedly;
- service remains available during evaluator window;
- no mandatory card/payment requirement that violates the user's constraints.

If no free host passes, report the limitation honestly and investigate allowed alternatives. Do not silently choose an unreliable sleeping service.

## 4. Environment variables

Example names (values must never be committed):

### Backend
- `NODE_ENV`
- `PORT`
- `DATABASE_URL`
- `JWT_SECRET`
- `FRONTEND_ORIGIN`
- `AI_PROVIDER`
- `AI_MODEL`
- `AI_BASE_URL`
- `AI_API_KEY`
- `SIMULATOR_ENABLED`
- `DEMO_MATCH_ID`

### Frontend
- `VITE_API_BASE_URL`
- `VITE_WS_BASE_URL`

Only public URLs belong in `VITE_*`. Never put API secrets in frontend variables.

Create `.env.example` with placeholders and add `.env`, `.env.*` (except `.env.example`) to `.gitignore`.

## 5. Build and deploy sequence

1. Provision PostgreSQL.
2. Configure backend environment.
3. Run Prisma migrations.
4. Seed fictional teams, players and demo match.
5. Deploy backend.
6. Verify health endpoint.
7. Verify simulator starts exactly once.
8. Deploy frontend with API and WSS URLs.
9. Test from incognito browser and mobile.
10. Run public smoke and WebSocket tests.

## 6. Migrations and startup

- Do not run destructive schema reset in production.
- Run committed Prisma migrations as a controlled deployment step.
- Seed script must be idempotent.
- Startup must fail clearly if required configuration is missing.
- Health endpoint should distinguish process health from dependency readiness if useful.

## 7. Operational checks

Monitor:
- backend uptime;
- simulator last-delivery timestamp;
- sequence progression;
- WebSocket active connection count;
- database connectivity;
- AI provider latency/error rate;
- chat moderation errors.

Do not expose detailed operational diagnostics publicly.

## 8. Restart recovery

After backend restart:
- restore current match/innings state from PostgreSQL;
- acquire simulator lease;
- resume without resetting sequence;
- clients reconnect and replay missing balls.

## 9. Submission checklist

- Public GitHub repository created after challenge start and public as required.
- Commits show work across challenge window.
- No secrets in repository or Git history.
- `README.md` and `ARCHITECTURE.md` present.
- Setup, `.env.example`, test and login instructions documented.
- Required endpoints and names preserved.
- Live link works in incognito.
- App stays up through required evaluation period.
- Three-line submission summary accurately describes delivered functionality.
