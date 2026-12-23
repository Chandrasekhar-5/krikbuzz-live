# Database Design — Krikbuzz Live

## 1. Conventions

- PostgreSQL is authoritative.
- UUID primary keys.
- Timestamps stored as `timestamptz` in UTC.
- Prisma migrations committed to Git.
- Use integer types for runs, wickets, points and sequence values.
- Do not store derived totals as the only source of truth; deliveries remain auditable.
- Store `seq` as a bigint in the database if desired; serialize as a safe JSON integer/string consistently. For this challenge, keep it within JavaScript safe integer range.

## 2. Core entities

### User
- `id`
- `name`
- `email` (unique, normalized lowercase)
- `passwordHash`
- `role` enum: `FAN | ADMIN`
- `createdAt`, `updatedAt`

Never return `passwordHash`.

### Match
- `id`
- `slug` (unique, optional)
- `title`
- `status`: `SCHEDULED | LIVE | COMPLETED | PAUSED`
- `isDemo`
- `homeTeamId`, `awayTeamId`
- `currentInnings`
- `currentSeq` (default 0)
- `createdAt`, `updatedAt`

Enforce at most one active always-live demo match through application logic plus a suitable partial unique index migration if supported.

### Team
- `id`, `name`, `shortName`, `createdAt`

### Player
- `id`, `teamId`, `name`, `role`, optional jersey number.

### MatchSquad
- `matchId`, `playerId`, `isPlaying`, `battingOrder`
- Composite unique `(matchId, playerId)`.

### Innings
- `id`, `matchId`, `inningsNumber`, `battingTeamId`, `bowlingTeamId`
- `totalRuns`, `wickets`, `legalBalls`, `status`
- Composite unique `(matchId, inningsNumber)`.

### Delivery
- `id`, `matchId`, `inningsId`, `seq`
- `overNumber` (zero-based internally or one-based; choose one convention and document it)
- `ballNumber` (legal-ball ordinal within over)
- `strikerId`, `nonStrikerId`, `bowlerId`
- `batRuns`, `extraRuns`, `extraType`
- `totalRuns`, `isLegal`, `isWicket`, `wicketType`, `dismissedPlayerId`
- `createdAt`
- Unique `(matchId, seq)`.
- Index `(matchId, seq)` and `(inningsId, overNumber)`.

Store enough event detail to reconstruct score and stats. Define whether `overNumber` is zero- or one-based in code and API consistently; recommended API is one-based display over with `ballNumber` 1–6 for legal deliveries.

### Prediction
- `id`, `userId`, `matchId`, `inningsNumber`, `overNumber`
- `bucket` enum/string constrained to `0-5 | 6-10 | 11+`
- `points` default 0
- `status`: `SUBMITTED | LOCKED | SETTLED`
- `createdAt`, `settledAt`
- Unique `(userId, matchId, inningsNumber, overNumber)`.
- Index `(matchId, inningsNumber, overNumber, points)`.

### ChatMessage
- `id`, `matchId`, `userId`, `text`, `createdAt`
- `moderationStatus`: `ALLOWED | BLOCKED` if moderation audit is persisted; blocked message content should generally not be retained unless necessary.
- Index `(matchId, createdAt)`.

### MatchEvent / OutboxEvent
- `id`, `matchId`, `seq` or event sequence reference, `eventType`, `payload` JSON, `createdAt`, `publishedAt`.
- Unique event identity.
- Use for reliable post-commit publication if needed. For a single backend process, an in-memory post-commit publish plus database replay may suffice; outbox is more robust and recommended if implementation time allows.

### SimulatorLease
- `matchId` primary/unique, `ownerId`, `leaseUntil`, `updatedAt`.
- Used to prevent two simulator workers from running the same demo match.

### UserMatchScore (optional derived aggregate)
- `id`, `userId`, `matchId`, `points`, `correctPredictions`, `updatedAt`.
- Unique `(userId, matchId)`.
- Treat as a projection updated transactionally during settlement; leaderboard can alternatively aggregate predictions for the small challenge dataset.

### AIOutput (optional)
- `id`, `matchId`, `deliveryId` nullable, `kind`, `provider`, `model`, `content`, `status`, `createdAt`.
- Unique `(deliveryId, kind)` where appropriate.
- Track generated vs fallback content.

## 3. Relationships

- Team has many players.
- Match references two teams and has many innings.
- MatchSquad links players to matches.
- Innings has many deliveries.
- Delivery references striker, non-striker, bowler and optionally dismissed player.
- User has many predictions and chat messages.
- Match has many predictions, chat messages and events.

## 4. Critical invariants

1. `(matchId, seq)` is unique.
2. Sequence increases monotonically for each match.
3. `(matchId, inningsNumber)` is unique.
4. `(userId, matchId, inningsNumber, overNumber)` prediction is unique.
5. A delivery belongs to the match and innings referenced.
6. A prediction is accepted only for an eligible, not-yet-started over.
7. Settlement is idempotent.
8. Match totals agree with delivery ledger.
9. Overs use legal balls only.
10. A single active simulator lease exists for the demo match.

## 5. Scoring derivation

- Total runs = bat runs + all extras.
- Legal-ball count increments only when `isLegal = true`.
- Overs display = `floor(legalBalls / 6)` plus remainder.
- Run rate = total runs / (legalBalls / 6), with safe handling when legalBalls is zero.
- Wickets increment only for valid dismissals under the cricket rules.

## 6. Transaction boundaries

### Delivery transaction
- Lock/read current innings state.
- Allocate next sequence.
- Validate delivery and compute resulting state.
- Insert delivery.
- Update innings and match aggregates/current state.
- Insert event/outbox row if used.
- Commit.
- Broadcast only after commit.

### Prediction settlement transaction
- Lock target over settlement record/state.
- Determine actual runs from deliveries in the over.
- Map actual bucket.
- Score each prediction.
- Update score projection.
- Mark over settlement complete.
- Commit.
- Publish leaderboard update.

## 7. Seed data

Seed:
- Two fictional teams.
- At least 11 players per team.
- One demo match marked `isDemo=true`, status `LIVE`.
- Match squads and initial innings.
- Optional additional scheduled/completed matches for multi-match UI.

Use clearly fictional names and avoid implying real live fixtures.
