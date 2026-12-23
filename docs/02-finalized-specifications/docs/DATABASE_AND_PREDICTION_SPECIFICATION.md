# Krikbuzz Live — Database & Prediction Specification

**Status:** Finalized design baseline  
**Confirmed decisions:** PostgreSQL + Prisma; match and global leaderboards; competition ranking; predictions lock on the first delivery attempt of an over.

## 1. Design principles

- PostgreSQL is the source of truth.
- Prisma manages schema, migrations, and application data access.
- Database constraints enforce invariants under concurrency.
- All timestamps are stored in UTC.
- UUIDs are used for entity identifiers.
- Match history, deliveries, predictions, chat, and AI outputs are retained across demo cycles.
- Derived totals may be cached for fast reads, but the delivery ledger remains authoritative.
- Use transactions for every multi-row operation that must be atomic.

## 2. Entity model

### User
Fields:
- `id UUID` primary key
- `name`
- `email` unique, normalized lowercase
- `passwordHash`
- `role` (`FAN | ADMIN`)
- `createdAt`, `updatedAt`

Rules:
- Never store or return plaintext passwords.
- The server assigns `FAN` during public signup.
- Admin role changes are restricted to a trusted administrative process.
- Never trust a role sent by the browser.

### Team
- `id`
- `name`
- `shortName`
- `createdAt`

### Player
- `id`
- `teamId`
- `name`
- `role`
- optional batting/bowling style and jersey number

### Match
- `id`
- `slug` unique
- `homeTeamId`
- `awayTeamId`
- `format` (T20 for demo)
- `oversLimit` (20 for demo)
- `status` (`SCHEDULED | LIVE | COMPLETED | PAUSED`)
- `isDemo`
- `currentCycleNumber`
- `currentSeq` (monotonic per match)
- `createdAt`, `updatedAt`

A stable demo match ID is retained across cycles.

### MatchCycle
- `id`
- `matchId`
- `cycleNumber`
- `status` (`SCHEDULED | LIVE | COMPLETED`)
- `startedAt`
- `completedAt`
- `winnerTeamId` nullable
- `resultText` nullable

Constraint: unique `(matchId, cycleNumber)`.

### MatchSquad
- `matchId`
- `playerId`
- `isPlaying`
- `battingOrder`

Constraint: unique `(matchId, playerId)`.

### Innings
- `id`
- `cycleId`
- `inningsNumber` (1 or 2)
- `battingTeamId`
- `bowlingTeamId`
- `totalRuns`
- `wickets`
- `legalBalls`
- `targetRuns` nullable
- `status` (`PENDING | LIVE | COMPLETED`)
- `createdAt`, `completedAt`

Constraint: unique `(cycleId, inningsNumber)`.

### MatchOver
A persisted over record provides an explicit, lockable prediction target.

- `id`
- `inningsId`
- `overNumber` (one-based)
- `status` (`PENDING | OPEN | COMPLETED`)
- `totalRuns`
- `legalBalls`
- `startedAt`
- `completedAt`

Constraint: unique `(inningsId, overNumber)`.

The over becomes `OPEN` atomically with the first delivery attempt, including a wide or no-ball. It becomes `COMPLETED` after six legal balls or when the innings ends.

### Delivery
- `id`
- `matchId`
- `inningsId`
- `overId`
- `seq` (monotonic per match)
- `overNumber`
- `legalBallNumber` nullable for illegal attempts
- `strikerId`
- `nonStrikerId`
- `bowlerId`
- `batRuns`
- `extraRuns`
- `extraType` (`NONE | WIDE | NO_BALL | BYE | LEG_BYE`)
- `totalRuns`
- `isLegal`
- `isWicket`
- `wicketType` nullable
- `dismissedPlayerId` nullable
- `dismissedEnd` nullable
- `createdAt`

Constraints:
- Unique `(matchId, seq)`.
- Non-negative run values.
- `totalRuns = batRuns + extraRuns`.
- Delivery's match, innings, and over references must be consistent.
- Wicket metadata is required only when `isWicket=true`.
- Legal-ball status must agree with extra type and cricket rules.

### Prediction
- `id`
- `userId`
- `matchOverId`
- `predictedBucket` (`0-5 | 6-10 | 11+`)
- `status` (`PENDING | SETTLED`)
- `pointsAwarded` default 0
- `submittedAt`
- `settledAt` nullable

Constraint: unique `(userId, matchOverId)`.

The explicit `matchOverId` scopes a prediction to a particular innings and demo cycle. A separate `cycleNumber` on Prediction is unnecessary because the MatchOver relationship already identifies it.

### PredictionSettlement
- `id`
- `predictionId` unique
- `actualBucket`
- `actualRuns`
- `pointsAwarded`
- `settledAt`

Unique `predictionId` makes the settlement record idempotent.

### ChatMessage
- `id`
- `matchId`
- `userId`
- `text`
- `createdAt`
- optional moderation metadata

Index `(matchId, createdAt)`.

Blocked messages must not be persisted or broadcast. If moderation audit data is retained, store a minimal decision record without retaining blocked message content unless there is a clear requirement.

### SimulatorLease
- `matchId` unique
- `ownerId`
- `expiresAt`
- `updatedAt`

A lease prevents multiple backend instances from generating deliveries for the same demo match.

### OutboxEvent
- `id`
- `eventType`
- `aggregateId`
- `payload JSON`
- `createdAt`
- `publishedAt` nullable
- optional retry metadata

Outbox events are committed in the same transaction as the state change they represent. A publisher retries unpublished events. Consumers deduplicate using stable event IDs and/or delivery sequence numbers.

### Optional AIOutput
- `id`
- `matchId`
- `deliveryId` nullable
- `kind`
- `provider`
- `model`
- `content`
- `status` (`GENERATED | FALLBACK | FAILED`)
- `createdAt`

Add uniqueness for one commentary output per delivery and kind where appropriate.

## 3. Relationships

- A Match has many MatchCycles.
- A MatchCycle has exactly two Innings when complete.
- An Innings has many MatchOvers and Deliveries.
- A MatchOver has many Deliveries and Predictions.
- A User has many Predictions and ChatMessages.
- A Prediction has at most one PredictionSettlement.
- A Match has many ChatMessages and OutboxEvents.

Use explicit foreign keys and indexes. Where composite consistency matters, use composite foreign keys or database constraints/migrations beyond what Prisma's schema DSL conveniently expresses.

## 4. Prediction submission contract

Required challenge endpoint:

`POST /api/matches/:id/predictions`

Request:

```json
{
  "innings": 1,
  "over": 13,
  "bucket": "6-10"
}
```

The backend:
1. Authenticates the user and confirms fan role.
2. Resolves the active cycle and target MatchOver from match ID, innings and over.
3. Rejects unknown, completed, already-open, or ineligible over targets.
4. Inserts the prediction while holding/participating in the MatchOver concurrency lock.
5. Relies on unique `(userId, matchOverId)` as the final duplicate guard.
6. Returns the saved prediction.

The client must not choose an arbitrary cycle ID or MatchOver ID to bypass the active-cycle policy.

Suggested errors:
- `401` unauthenticated
- `403` role not allowed
- `404` match/over not found
- `409` over already started or duplicate prediction
- `422` invalid bucket or invalid request

## 5. Race-free prediction locking

The first delivery attempt and prediction submission must coordinate on the same `MatchOver` row.

Recommended transaction protocol:

### Prediction transaction
1. Begin transaction.
2. Lock target MatchOver row (`SELECT ... FOR UPDATE`) or use an equivalent serializable/conditional-update strategy.
3. Confirm status is `PENDING`.
4. Insert prediction.
5. Commit.

### First-delivery transaction
1. Begin transaction.
2. Lock the same MatchOver row.
3. Confirm the over is eligible to start.
4. Change status from `PENDING` to `OPEN` and set `startedAt`.
5. Insert the first delivery and update innings state.
6. Commit.
7. Publish committed events.

Whichever transaction obtains the lock first determines the outcome:
- If prediction commits first, it is accepted and then locked by the delivery transaction.
- If the first-delivery transaction commits first, subsequent prediction attempts see `OPEN` and are rejected.

Do not rely on a frontend countdown or a separate in-memory boolean.

## 6. Prediction scoring and settlement

At over completion:
1. Sum `totalRuns` for all delivery attempts belonging to the MatchOver, including wides and no-balls.
2. Map total runs:
   - `0–5` → `0-5`
   - `6–10` → `6-10`
   - `11+` → `11+`
3. Score predictions:
   - Exact bucket: 10 points.
   - Adjacent bucket: 3 points.
   - Non-adjacent bucket: 0 points.
4. Insert one PredictionSettlement per prediction.
5. Update Prediction status and points.
6. Commit settlement and any leaderboard projection atomically.
7. Publish leaderboard updates only after commit.

Adjacency:
- `0-5` is adjacent to `6-10`.
- `6-10` is adjacent to both other buckets.
- `11+` is adjacent to `6-10`.
- `0-5` and `11+` are not adjacent.

Settlement must be idempotent. A retry must not award points twice. Use a transaction, unique settlement constraint, and row locking or conditional state transition. If the transaction fails, no leaderboard event is published.

## 7. Leaderboards

Both leaderboard scopes are required.

### Match leaderboard
Aggregates settled predictions for one match across all its cycles.

### Global leaderboard
Aggregates settled predictions across all eligible matches.

Recommended fields:
- `userId`
- `displayName`
- `totalPoints`
- `correctPredictions`
- `adjacentPredictions`
- `totalSettledPredictions`

Initially compute leaderboards using SQL aggregation over settled predictions. Do not introduce Redis or a separate ranking service for this challenge unless measurements require it.

### Competition ranking

Ranking order:
1. Total points descending.
2. Exact predictions descending.
3. Total settled predictions descending.

Users tied on all three receive the same competition rank: `1, 2, 2, 4`.

Alphabetical display order may make tied rows deterministic, but must not change their competition rank.

Use SQL `RANK()` over the ranking criteria. Do not include username in the rank window ordering.

## 8. Recommended indexes and constraints

| Table | Index / constraint |
|---|---|
| User | Unique normalized email |
| MatchCycle | Unique `(matchId, cycleNumber)` |
| Innings | Unique `(cycleId, inningsNumber)` |
| MatchOver | Unique `(inningsId, overNumber)` |
| Delivery | Unique `(matchId, seq)` |
| Delivery | `(overId, seq)` |
| Prediction | Unique `(userId, matchOverId)` |
| Prediction | `(matchOverId, status)` |
| PredictionSettlement | Unique `(predictionId)` |
| ChatMessage | `(matchId, createdAt)` |
| SimulatorLease | Unique `(matchId)` |
| OutboxEvent | `(publishedAt, createdAt)` for pending event scans |

## 9. Transaction boundaries

### Delivery and over state
- Lock current innings and MatchOver state.
- Open over on first delivery attempt.
- Allocate sequence atomically.
- Insert delivery.
- Update over and innings totals.
- Complete over when six legal balls have been recorded or innings ends.
- Insert outbox event.
- Commit before publishing.

### Prediction
- Lock MatchOver.
- Confirm `PENDING`.
- Insert prediction.
- Commit.

### Settlement
- Lock completed MatchOver.
- Calculate actual bucket from persisted deliveries.
- Insert unique settlements.
- Update prediction records.
- Commit.
- Publish leaderboard update.

### Demo cycle transition
- Complete current cycle.
- Create next cycle and first innings.
- Update Match current cycle pointer.
- Preserve prior cycles and sequence.
- Commit as one transaction.

## 10. Acceptance tests

### Database integrity
- Duplicate email rejected.
- Public signup cannot assign ADMIN.
- Invalid foreign keys rejected.
- Duplicate cycle/innings/over rejected.
- Delivery sequence unique per match.
- Historical cycles remain queryable.

### Prediction concurrency
- One prediction per user per over.
- Concurrent duplicate submissions yield exactly one accepted prediction.
- Prediction before first delivery accepted.
- Prediction racing with first delivery has deterministic lock ordering.
- Prediction after first delivery rejected.
- Prediction for an old or future cycle rejected unless explicitly supported by product policy.

### Settlement
- Exact bucket awards 10.
- Adjacent bucket awards 3.
- Non-adjacent bucket awards 0.
- Extras count toward over total.
- Settlement retry does not award twice.
- Failed settlement transaction publishes no leaderboard event.

### Leaderboards
- Match leaderboard includes all cycles of that match.
- Global leaderboard includes eligible matches.
- Competition ranking produces `1, 2, 2, 4`.
- Alphabetical display ordering does not alter tied rank.

### Recovery and publication
- Simulator lease prevents concurrent ownership.
- Outbox retries unpublished events.
- Duplicate outbox delivery is harmless.
- Database restart does not lose committed predictions or settlements.

## 11. Implementation guidance

Use Prisma models for the main entities and migrations for constraints Prisma cannot express directly. Use parameterized raw SQL for row locks and advanced ranking queries when necessary.

Do not add a denormalized leaderboard table in the first implementation. Add one only if query performance requires it, and then update it transactionally or rebuild it from settled prediction records.

Do not use in-memory locks as the only protection for predictions, sequence allocation, simulator ownership, or settlement.
