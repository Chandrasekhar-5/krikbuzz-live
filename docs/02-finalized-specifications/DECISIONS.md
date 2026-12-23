# Krikbuzz Live — Decision Register

| ID | Area | Decision | Status |
|---|---|---|---|
| D-001 | Frontend routes | Separate match, predictions, leaderboard and chat routes | Frozen |
| D-002 | Match data | Multiple matches, including one permanent live demo match | Frozen |
| D-003 | Authentication | Email/password with JWT-based authentication; exact token transport remains an integration dependency | Frozen / transport open |
| D-004 | Chat | Registered users only may send messages | Frozen |
| D-005 | Hosting budget | Strict ₹0/month recurring budget | Frozen |
| D-006 | Provider selection | Free services only after uptime, persistence, realtime and quota tests | Frozen |
| D-007 | Realtime source | PostgreSQL is source of truth; WebSocket is delivery mechanism | Frozen |
| D-008 | Event sequence | Monotonic per match across demo cycles; never reset | Frozen |
| D-009 | Replay | Reconnect from last sequence with replay-safe buffering and deduplication | Frozen |
| D-010 | Initial scale | Single backend instance initially; defer distributed pub/sub | Frozen |
| D-011 | Cricket format | T20, 11 players per team, two innings per cycle, 20 overs max | Frozen |
| D-012 | Demo lifecycle | Stable match ID/URL; increment cycle number; preserve history and sequence | Frozen |
| D-013 | Simulator | Backend-owned; database lease; persisted state; no browser-owned simulation | Frozen |
| D-014 | Predictions | One prediction per user per MatchOver; buckets 0-5, 6-10, 11+ | Frozen |
| D-015 | Prediction lock | Lock on first delivery attempt, including wide/no-ball | Frozen |
| D-016 | Prediction points | Exact 10, adjacent 3, non-adjacent 0 | Frozen |
| D-017 | Leaderboards | Match and global; competition ranking 1,2,2,4 | Frozen |
| D-018 | Leaderboard tie-break | Points, exact predictions, settled predictions descending | Frozen |
| D-019 | AI commentary | Asynchronous per-ball generation after commit | Frozen |
| D-020 | Ask the Match | Retrieval-first, explicit intents, no unrestricted text-to-SQL | Frozen |
| D-021 | Moderation outage | Hybrid deterministic + semantic policy; ambiguous messages rejected while semantic review unavailable | Frozen |
| D-022 | Frontend theme | Dark sports-broadcast | Frozen |
| D-023 | Match centre | Broadcast layout | Frozen |
| D-024 | Frontend stack | React, TypeScript, Vite, Tailwind, React Router, TanStack Query, native WebSocket | Frozen |
| D-025 | Deployment topology | Static frontend + persistent backend + PostgreSQL + backend simulator/worker | Logical topology frozen; providers open |
| D-026 | Uptime promise | No formal 24/7 guarantee under zero budget | Frozen |
| D-027 | AI cost | No paid AI dependency; fallback required | Frozen |

## Conflict handling

If implementation reveals a conflict:
1. Stop the affected implementation.
2. Identify both documents and exact sections.
3. Explain the behavioural or data-integrity consequence.
4. Propose a resolution.
5. Update this register and affected specifications only after approval.

## Known integration dependencies

- Exact API endpoint paths and schemas.
- WebSocket message envelope and replay wire format.
- JWT cookie/bearer transport and refresh strategy.
- Admin bootstrap and permissions.
- Pagination.
- Chat read-access policy.
- Upload/storage details, if required.
- Final provider selection after current free-tier verification.
