# API Specification — Krikbuzz Live

## 1. Contract rules

The challenge-provided paths are mandatory and must not be renamed. All JSON requests/responses use `application/json`. Validate inputs and return consistent errors.

Suggested error shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A concise user-safe message",
    "details": []
  }
}
```

Do not leak stack traces or provider credentials.

## 2. Authentication

### POST `/api/auth/signup`
Request:
```json
{ "email": "fan@example.com", "password": "strong-password", "name": "Fan Name" }
```
Server assigns `FAN`; never accept a client-selected role.
Response `201`:
```json
{ "token": "<jwt>", "user": { "id": "...", "name": "Fan Name", "email": "fan@example.com", "role": "fan" } }
```

### POST `/api/auth/login`
Request:
```json
{ "email": "fan@example.com", "password": "strong-password" }
```
Response `200`: same safe token/user shape.
Invalid credentials: `401` with generic message.

Protected routes use `Authorization: Bearer <token>`.

## 3. Health

### GET `/api/health`
Response:
```json
{ "status": "ok" }
```
May include non-sensitive service health metadata, but preserve required status field.

## 4. Matches

### GET `/api/matches`
Returns public match summaries, including the demo match.

### GET `/api/matches/:id`
Recommended additional endpoint returning match metadata and current score snapshot.

### GET `/api/matches/:id/balls?since=<seq>`
Returns every persisted ball with `seq > since` in ascending order:
```json
{ "balls": [ { "seq": 101, "matchId": "...", "innings": 1, "over": 12, "ball": 3, "runs": 4, "extras": 0, "wicket": false } ] }
```
The response may include pagination metadata if needed, but do not omit required balls in a replay window.

## 5. WebSocket

Exact endpoint:
`/ws?matchId=<id>&since=<seq>`

Every ball is a JSON message containing:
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

The actual event schema must be shared between API docs, backend types and frontend types. Do not independently handcraft three versions.

Additional event types may include:
- `commentary`
- `score_update`
- `prediction_settled`
- `leaderboard_update`
- `chat_message`
- `system`

Every delivery must have a strictly increasing integer `seq`. The server must replay all committed events after `since` before switching to live delivery. The client must deduplicate by sequence.

Authentication for WebSocket should use a secure supported method. Avoid putting JWTs in query strings where they may be logged. If public match viewing is allowed, the live feed may be public while authenticated actions remain protected; document this explicitly.

## 6. Predictions

### POST `/api/matches/:id/predictions`
Authenticated fan only.
Request:
```json
{ "innings": 1, "over": 13, "bucket": "6-10" }
```
Response `201`:
```json
{ "prediction": { "id": "...", "innings": 1, "over": 13, "bucket": "6-10", "status": "SUBMITTED" } }
```
Errors:
- `401` unauthenticated.
- `403` role not allowed.
- `409` duplicate or over already started/locked.
- `422` invalid bucket or invalid prediction state.

Unique database constraint is the final duplicate guard.

### GET `/api/matches/:id/predictions/me`
Recommended endpoint for current user's prediction history.

### GET `/api/matches/:id/leaderboard`
Returns ordered user scores and tie-break fields. Define stable ordering, e.g. points descending, exact hits descending, then name ascending.

## 7. Chat

### POST `/api/matches/:id/chat`
Authenticated fan only.
Request:
```json
{ "text": "What a shot!" }
```
Allowed response `201`:
```json
{ "message": { "id": "...", "user": { "id": "...", "name": "Fan Name" }, "text": "What a shot!", "createdAt": "..." } }
```
Blocked content must return HTTP `422` and must not be persisted or broadcast.

Rate limit: maximum five accepted attempts/messages per user in any rolling ten-second window. Decide and document whether blocked attempts count; recommended to count attempts to prevent abuse.

### GET `/api/matches/:id/chat`
Authenticated fan; cursor-based history recommended.

## 8. Ask the Match

### POST `/api/matches/:id/ask`
Authenticated fan.
Request:
```json
{ "question": "Who has scored the most runs?" }
```
Response:
```json
{ "answer": "..." , "sources": ["match-statistics"] }
```
If the database cannot answer:
```json
{ "answer": "I can't determine that from the available match data.", "insufficientData": true }
```

## 9. Admin simulation

### POST `/api/matches/:id/simulate`
Admin only. The challenge says this endpoint is admin-only. Define exact body semantics during implementation. It should not permit arbitrary unvalidated score mutation. Prefer a controlled action such as starting/resuming the demo simulator or requesting a safe simulation tick, with idempotency.

## 10. Additional operational endpoints

Possible additions:
- `GET /api/admin/simulator/status`
- `POST /api/admin/simulator/start`
- `POST /api/admin/simulator/stop`
- `GET /api/matches/:id/scorecard`

Only add what the UI and evaluator need.

## 11. Open contract questions to resolve before coding

- Exact signup/login response schema if hidden tests expect a particular shape beyond the brief.
- Whether WebSocket viewing requires auth; safest UX is public read-only live feed, authenticated mutation routes.
- Exact admin simulation request body.
- Whether `since` is required or defaults to zero.
- Exact prediction bucket string casing. Use the exact values `0-5`, `6-10`, `11+`.
