# Product Requirements — Krikbuzz Live

## 1. Product vision

Krikbuzz Live is a mobile-first cricket match centre that fans can keep open throughout a match. It provides a trustworthy live scoreboard, ordered ball-by-ball feed, predictions, leaderboard, match chat, and AI-powered commentary and Q&A.

**Product promise:** every connected fan sees the same authoritative match state and can recover missed deliveries after a network interruption.

## 2. Goals

### Mandatory goals

- Email/password signup and login with server-enforced `fan` and `admin` roles.
- Multiple matches can be listed and opened.
- At least one demo match is always-live, with a delivery generated at least once every three seconds while the service is healthy.
- Persist deliveries with an increasing sequence number.
- Correct scorecard: runs, wickets, overs (legal balls only), and run rate.
- WebSocket fan-out to connected clients within one second under the specified 50-client test.
- Reconnection using the last received `seq`; replay missed deliveries in order before live events.
- Prediction buckets: `0-5`, `6-10`, `11+`; one prediction per fan per innings/over; lock when the over starts; scoring 10 exact, 3 adjacent, 0 otherwise.
- Match-specific realtime chat, five messages per user per ten seconds, AI moderation, blocked content returns HTTP 422.
- One-line AI commentary for each ball, generated from ball data only and never blocking the live feed.
- Ask the Match answers from stored match data and refuses when data cannot answer.
- Responsive, accessible product UI with loading, empty, and error states.

### Good-to-have goals

- Redis Pub/Sub for multi-instance WebSocket fan-out.
- AI innings summary with three highlights.
- Push notifications for wickets.
- Offline-capable PWA.
- Voice Ask the Match.

Good-to-haves are deferred until every mandatory acceptance test passes.

## 3. Users and roles

### Fan

A registered user who can:
- Browse matches and open match centre routes.
- View scoreboard and ball feed.
- Submit one prediction for an eligible upcoming over.
- View leaderboard.
- Send and receive match chat messages.
- Ask questions about stored match facts.

### Admin

A registered user with the `admin` role who can:
- Access protected admin controls.
- Start, stop, or inspect simulation where supported.
- Trigger the required simulation endpoint.
- View simulator health/status.

Role enforcement is server-side. Hiding controls in the frontend is not authorization.

## 4. Information architecture and routes

Recommended routes:

- `/` — match listing / landing page.
- `/matches/:matchId` — match overview and live scoreboard.
- `/matches/:matchId/commentary` — ball-by-ball feed.
- `/matches/:matchId/predictions` — current/upcoming over prediction.
- `/matches/:matchId/leaderboard` — match leaderboard.
- `/matches/:matchId/chat` — authenticated fan chat.
- `/login` — login.
- `/signup` — registration.
- `/admin` — protected admin dashboard.

A shared match navigation component links the match-specific routes. Routes must work on direct refresh and on mobile.

## 5. Core user journeys

### Signup and login
1. User submits name, email, password.
2. Backend validates input and password policy.
3. Password is hashed using bcrypt; plaintext is never stored or logged.
4. Backend returns a JWT and safe user profile.
5. Frontend stores token using a documented strategy and sends it to protected APIs.
6. Server derives role from verified token/database state, never from a client-supplied role.

### Follow a live match
1. User opens match route.
2. Frontend fetches match metadata and current score snapshot.
3. Frontend opens WebSocket with match ID and last known sequence.
4. Server replays missed events and then streams live deliveries.
5. Client applies events idempotently and updates scoreboard/feed.

### Make a prediction
1. Fan selects a bucket for the upcoming eligible over.
2. Server checks identity, match state, innings/over eligibility, and duplicate constraint.
3. Prediction is accepted only before the over begins.
4. When the over starts, submissions are locked.
5. After the over completes, settlement calculates points once.
6. Leaderboard reflects settled points.

### Send chat
1. Authenticated fan submits a message.
2. Backend validates, rate-limits, and moderates it.
3. Blocked messages return HTTP 422 and are not persisted or broadcast.
4. Allowed messages are persisted and broadcast to the match room.

### Ask the Match
1. User submits a question.
2. Backend extracts a supported intent or builds a constrained query plan.
3. Backend retrieves relevant facts from PostgreSQL.
4. LLM receives only verified facts and is instructed not to add unsupported numbers.
5. If facts are insufficient, the response says it cannot determine the answer.

## 6. Functional requirements and acceptance criteria

### Authentication and roles
- Signup and login work against the live deployment.
- Duplicate email is rejected.
- Invalid credentials return a generic authentication error.
- Fan cannot access admin endpoints.
- Admin can access admin endpoints.
- Password hash is never returned.

### Live feed and scoring
- Every delivery is persisted before it is broadcast.
- Sequence is strictly increasing per match.
- Overs count legal balls only.
- Wides/no-balls do not increment legal-ball count.
- Scorecard updates from persisted delivery data.
- Match snapshot and ball replay are consistent.

### Realtime
- WebSocket path is exactly `/ws?matchId=<id>&since=<seq>`.
- Every ball event includes `type: "ball"` and increasing integer `seq`.
- A client reconnecting from sequence N receives every later committed event in order.
- Replay/live handoff has no gap.
- 50 connected test clients receive each event within one second under the evaluator test conditions.
- Duplicate delivery events are ignored by clients.

### Predictions
- Only authenticated fans can predict.
- Allowed bucket values are exactly `0-5`, `6-10`, `11+` (wire representation to be frozen in API spec).
- One prediction per user/match/innings/over, enforced by database uniqueness.
- Prediction is locked once the target over begins.
- Scoring is 10 exact, 3 adjacent, 0 otherwise.
- Settlement is idempotent.

### Chat
- Only authenticated users can chat.
- Limit is five messages per user per rolling ten-second window.
- Blocked messages return 422.
- Blocked messages are not saved or broadcast.
- Accepted messages are persisted before broadcast.

### AI
- Commentary is attempted for every delivery and is generated only from that delivery's structured facts.
- AI latency or provider outage never delays score persistence or WebSocket ball delivery.
- A deterministic fallback commentary is available if AI fails; it must be clearly distinguishable internally from model-generated commentary.
- Ask the Match uses database-derived facts.
- Unsupported questions receive an explicit insufficient-data response.
- Moderation has a deterministic safety fallback if provider unavailable.

### Product quality
- Mobile-first responsive layouts.
- Loading, empty, and error states.
- Keyboard navigation and visible focus.
- Semantic labels and screen-reader basics.
- No secrets in client bundle or repository.

## 7. Non-goals

- Real-world cricket data provider integration.
- Betting, money, or cash prizes.
- Full fantasy-league player auction.
- Native Android/iOS application.
- Microservice decomposition.
- Multi-region infrastructure.
- Redis unless multi-instance scaling is actually required.

## 8. Product quality principles

- Accuracy before visual decoration.
- Fast initial match rendering.
- No full-page refresh for live events.
- Clear stale/reconnecting indicators.
- Honest AI answers and visible error handling.
- Consistent design language across routes.
