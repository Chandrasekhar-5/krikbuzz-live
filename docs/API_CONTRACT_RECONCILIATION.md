# Krikbuzz Live — API Contract Reconciliation

**Status:** Implementation contract baseline, with explicitly marked open items  
**Purpose:** Reconcile the challenge-facing API specification with the finalized domain and frontend specifications without breaking hidden-test compatibility.

## 1. Non-negotiable challenge contract

The following paths and core payloads from `01-baseline/API_SPECIFICATION.md` must remain unchanged:

| Method | Path | Contract |
|---|---|---|
| GET | `/api/health` | `{"status":"ok"}` |
| POST | `/api/auth/signup` | `{email,password,name}` → `{token,user}` |
| POST | `/api/auth/login` | `{email,password}` → `{token,user}` |
| GET | `/api/matches` | Public match summaries, including demo match |
| GET | `/api/matches/:id/balls?since=<seq>` | `{balls:[...]}` with every persisted ball after `since`, ascending by `seq` |
| WS | `/ws?matchId=<id>&since=<seq>` | Ball events with `type:"ball"`, `seq`, `matchId`, and `ball` object |
| POST | `/api/matches/:id/predictions` | Authenticated fan; `{innings,over,bucket}` |
| GET | `/api/matches/:id/leaderboard` | Match leaderboard |
| POST | `/api/matches/:id/chat` | Authenticated fan; `{text}`; blocked content returns HTTP 422 and is not persisted/broadcast |
| POST | `/api/matches/:id/ask` | Authenticated fan; `{question}` → `{answer,...}` |
| POST | `/api/matches/:id/simulate` | Admin-only; exact body semantics remain open; must not allow arbitrary score mutation |

Do not rename these paths or change required fields/status codes to match frontend naming preferences.

## 2. Resolved route naming

Frontend route aliases must preserve the original PRD routes:

| Canonical route | Alias/extension | Decision |
|---|---|---|
| `/signup` | `/register` | `/signup` is canonical; `/register` redirects to `/signup` |
| `/matches/:matchId/commentary` | `/matches/:matchId/scorecard` | Both are supported; commentary route shows ball-by-ball feed, scorecard route shows batting/bowling tables |

The finalized frontend spec's separate match, predictions, leaderboard and chat routes remain in place. These are frontend routes and do not alter API paths.

## 3. Authentication contract

- Signup assigns the `FAN` role server-side. Never accept a role from the client.
- Login and signup return the required `{token,user}` response shape.
- Protected HTTP routes use `Authorization: Bearer <token>` as specified by the baseline API contract.
- Passwords are stored only as secure password hashes; never log credentials.
- Admin role is assigned only through a controlled server-side bootstrap/administrative process, not public signup.
- Public read-only match listing and live match viewing are allowed.
- Chat sending, prediction submission and Ask the Match require authentication.
- WebSocket viewing is public read-only in the initial implementation. Do not put JWTs in query strings. If authenticated WebSocket actions are later added, define a secure handshake mechanism separately.
- Token expiry/refresh/logout policy must be documented in implementation. No refresh endpoint is assumed by the challenge contract; do not invent one as mandatory.

## 4. Ball REST and WebSocket event contract

### 4.1 REST replay

`GET /api/matches/:id/balls?since=<seq>` returns every committed delivery with `seq > since` in ascending order. If pagination is introduced, the response must provide an explicit cursor and must not silently skip replay events.

### 4.2 WebSocket ball envelope

Required shape:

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
    "isWicket": false
  }
}
```

- Preserve all required fields and names.
- `seq` is a strictly increasing integer per stable match ID, across innings and demo cycles.
- `ball` is the canonical delivery projection. Additional fields may be added compatibly, but required fields cannot be renamed or omitted.
- `innings` is the innings number within the cycle. Include `cycleNumber` as an additional field in the ball/event projection so clients can distinguish repeated demo cycles.
- The database delivery record may contain additional normalized fields; serialize the required API projection from the persisted record.

### 4.3 Replay/live handoff

The server must avoid a race between replay and live events:
1. Register the connection in a buffering state for the requested match.
2. Capture a committed high-water sequence `H`.
3. Replay persisted events where `since < seq <= H`, ascending.
4. Buffer events committed after `H` while replay is sent.
5. Flush buffered events in ascending sequence, deduplicating overlap.
6. Switch the connection to normal live delivery.

If the replay window is too large, use bounded pages while preserving the cursor and order. If replay fails, send a defined system/error event or close with a documented retryable code; the client then refetches REST state and reconnects from the last confirmed sequence.

Client rules:
- Ignore duplicate/older sequences.
- Detect gaps.
- Never apply events out of order.
- On a gap, pause application and resynchronize through REST/replay.

### 4.4 Additional event types

Additional event types such as `commentary`, `prediction_settled`, `leaderboard_update`, `chat_message` and `system` are permitted. They must not change the required `type:"ball"` envelope. AI commentary remains asynchronous and never delays the ball event.

## 5. Prediction contract reconciliation

Required request remains:

```json
{ "innings": 1, "over": 13, "bucket": "6-10" }
```

Allowed bucket values are exactly `0-5`, `6-10`, `11+`.

Resolution and concurrency:
- Backend resolves the active `MatchCycle`, innings and persisted `MatchOver` from match ID, innings and over.
- The client does not submit a cycle ID or arbitrary `MatchOver` ID.
- One prediction per user per persisted `MatchOver`; database unique constraint is `(userId, matchOverId)`.
- The first delivery attempt locks the over, including wide and no-ball attempts. A wide/no-ball is not a legal ball but does start the over for prediction locking.
- Prediction submission and first delivery attempt serialize on the same `MatchOver` database row/transaction lock.
- Old/future cycles are rejected unless an explicit history-only API is designed; the challenge submission endpoint targets the active cycle.
- Exact = 10 points, adjacent bucket = 3, non-adjacent = 0.
- Settlement is idempotent and published only after commit.

Required errors:
- `401` unauthenticated.
- `403` wrong role.
- `409` duplicate or over already started/locked.
- `422` invalid bucket or invalid prediction state.

The prediction target key is the persisted `MatchOver`, which inherently identifies match, cycle, innings and over. This is consistent with the finalized database spec and does not require adding `cycleNumber` to the challenge request.

## 6. Leaderboard contract reconciliation

- Required endpoint: `GET /api/matches/:id/leaderboard`.
- Match leaderboard aggregates eligible settled predictions across all cycles of that stable match ID.
- Global leaderboard is also required by the finalized product decision. Add `GET /api/leaderboard` as an additive endpoint; it does not replace or rename the required match endpoint.
- Ranking uses competition ranking: `1, 2, 2, 4`.
- Rank tie-break criteria: points descending, exact predictions descending, total settled predictions descending.
- If all rank criteria tie, users share the same rank. Alphabetical display ordering may stabilize row order but must not affect rank.

This supersedes the baseline API document's illustrative `name ascending` as a rank tie-break. Name is display ordering only.

## 7. Chat contract reconciliation

- Required endpoint: `POST /api/matches/:id/chat`, body `{text}`.
- Only authenticated registered users may send messages.
- Backend derives user identity from JWT; ignore any client-supplied user ID.
- Accepted messages are persisted before broadcast.
- Blocked content returns HTTP `422`; blocked content is neither persisted nor broadcast.
- Limit is five message attempts per user in any rolling ten-second window. Count blocked attempts too, to prevent repeated moderation probing/spam; return a rate-limit response when exceeded.
- The hybrid moderation outage policy remains authoritative: deterministic obvious-abuse blocks; confidently safe content may pass according to configured policy; ambiguous content requiring unavailable semantic review is temporarily rejected.
- `GET /api/matches/:id/chat` remains authenticated as stated in the baseline contract. Cursor-based history is recommended.

## 8. Ask the Match contract

- Required endpoint: `POST /api/matches/:id/ask`, body `{question}`.
- Authenticated fan only.
- Retrieval-first: answer from stored match facts and supported intents.
- If data is insufficient, return an explicit response with `insufficientData: true`.
- AI must not invent statistics or mutate match state.

## 9. Admin simulation contract

- Required endpoint remains `POST /api/matches/:id/simulate` and is admin-only.
- Public signup can never create an admin.
- The endpoint must expose only a controlled action (e.g. start/resume or a safe tick operation), not arbitrary score/delivery mutation.
- Exact request body and response shape are intentionally unresolved until the admin UX and simulator operations are mapped. Do not invent this contract silently.

## 10. Additive endpoints

These may be implemented without breaking the required challenge contract:

- `GET /api/matches/:id` — match metadata/current snapshot.
- `GET /api/matches/:id/predictions/me` — current user's prediction history.
- `GET /api/leaderboard` — global leaderboard.
- `GET /api/matches/:id/scorecard` — scorecard projection.
- `GET /api/admin/simulator/status` — admin simulator status.

Add only endpoints required by the UI or operational needs. Keep the required endpoints first-class and covered by contract tests.

## 11. Contract test checklist

- [ ] Exact required paths and methods exist.
- [ ] Signup/login accept required fields and return `{token,user}`.
- [ ] Public signup always creates a fan.
- [ ] Bearer-token protected HTTP routes reject missing/invalid tokens.
- [ ] `/api/health` returns `{"status":"ok"}`.
- [ ] `/api/matches/:id/balls?since=N` returns all committed balls after N in ascending sequence.
- [ ] `/ws?matchId=ID&since=N` replays before live events without gaps or duplicates.
- [ ] Ball messages preserve exact required field names and types.
- [ ] Prediction request shape and bucket values match the contract.
- [ ] Duplicate and post-lock predictions return correct errors.
- [ ] Match leaderboard endpoint and competition ranking work.
- [ ] Chat blocked content returns 422 and is not persisted/broadcast.
- [ ] Chat rate limit is enforced server-side.
- [ ] Ask the Match returns an explicit insufficient-data response when appropriate.
- [ ] Non-admin cannot call simulate.

## 12. Remaining decisions before coding

Only these items remain open:
1. Exact admin `/simulate` request/response body.
2. JWT expiry and logout/session invalidation policy (Bearer transport is fixed for HTTP contract).
3. Exact pagination cursor shape for chat and any paginated replay response.
4. Whether the UI needs any additional additive endpoints beyond those listed above.

All other challenge-facing API paths and core payloads in this document are fixed.
