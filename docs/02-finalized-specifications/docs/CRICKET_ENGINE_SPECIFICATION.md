# Krikbuzz Live — Cricket Engine & Demo Simulator Specification

**Status:** Finalized design baseline  
**Decision:** Stable demo match ID; new cycle after each completed two-innings match.

## 1. Scope and principles

The cricket engine is a deterministic domain module. It validates deliveries and calculates cricket state independently of HTTP, WebSockets, Prisma, and AI providers.

The simulator proposes a delivery. The engine validates it and computes the resulting state. The persistence service commits the delivery and state atomically. Only after commit may the event publisher broadcast it.

PostgreSQL is authoritative. Scores must be reproducible from the delivery ledger.

## 2. Match format and lifecycle

- Demo format: T20, two innings, maximum 20 overs per innings.
- Each side has an 11-player squad.
- The demo match has one stable `matchId` and stable URL.
- A completed two-innings match starts a new demo cycle under the same match ID.
- `cycleNumber` increments by one; historical cycles and deliveries are retained.
- Delivery `seq` is monotonically increasing per match across all cycles and never resets.
- A cycle has two innings, uniquely identified by `(matchId, cycleNumber, inningsNumber)`.
- The current scoreboard displays the active cycle. Historical cycle data remains queryable.
- Scheduled and completed non-demo matches may also appear in the match listing.

### Cycle transition

1. Mark the second innings and current cycle complete.
2. Persist the result and cycle completion.
3. Create the next cycle and its first innings transactionally.
4. Initialize the new batting/bowling sides and player state.
5. Resume delivery generation without resetting match sequence.
6. Keep the match's public status `LIVE` if the demo is actively cycling.

Do not reset or delete prior deliveries, predictions, chat, or AI outputs when starting a new cycle.

## 3. Domain model

### Delivery

Each delivery attempt records:

- `matchId`, `cycleNumber`, `inningsNumber`, `seq`
- `overNumber` (one-based display over)
- `legalBallNumber` (1–6 for legal balls; null for illegal attempts)
- `strikerId`, `nonStrikerId`, `bowlerId`
- `batRuns`
- `extraRuns`
- `extraType`: `NONE | WIDE | NO_BALL | BYE | LEG_BYE`
- `totalRuns`
- `isLegal`
- `isWicket`
- `wicketType`
- `dismissedPlayerId`
- `dismissedEnd` where required for a run-out
- `createdAt`

`totalRuns = batRuns + extraRuns`.

A delivery attempt is an event, not necessarily a legal ball. An over ends after six legal balls, not six attempts.

### Required constraints

- Unique `(matchId, seq)`.
- Unique `(matchId, cycleNumber, inningsNumber)` for innings.
- Every delivery's match, cycle, and innings references must agree.
- `isLegal` must agree with `extraType`.
- A delivery cannot dismiss more than one batter.
- Wicket metadata is required when `isWicket=true`.
- Non-wicket deliveries cannot carry dismissal metadata.

## 4. Scoring rules

### Legal-ball counting

| Delivery type | Legal ball? | Team score |
|---|---|---|
| Normal | Yes | Bat runs |
| Bye | Yes | Bye extras |
| Leg-bye | Yes | Leg-bye extras |
| Wide | No | Wide penalty plus completed wide runs |
| No-ball | No | No-ball penalty plus any bat runs/eligible completed extras |

Wides and no-balls do not increment the legal-ball count. Byes and leg-byes normally do.

### Team and batter scoring

- Team total is the sum of all delivery `totalRuns`.
- Batter runs are only `batRuns` credited to that batter.
- Byes and leg-byes are not credited to the batter.
- Wide and no-ball penalties are extras.
- Bowler-conceded runs include bat runs, wides and no-ball extras; byes and leg-byes are not charged to the bowler.
- The engine must keep extras attribution explicit rather than infer it from a single total.

### Overs and run rate

- `completedOvers = floor(legalBalls / 6)`.
- `ballsInCurrentOver = legalBalls % 6`.
- Display overs as `completedOvers.ballsInCurrentOver`, e.g. 12.3.
- Run rate is `totalRuns / (legalBalls / 6)`.
- If `legalBalls=0`, display `0.00`.
- Illegal delivery attempts do not appear as legal-ball ordinals.

### Strike rotation

Implement strike changes using completed runs and end-of-over rules:

- Odd completed runs change ends; even completed runs do not.
- For byes and leg-byes, completed runs affect strike.
- Wide/no-ball penalty runs alone do not rotate strike; completed runs do.
- At the end of an over, swap the two batters who remain not out at the crease.
- Apply wicket replacement after determining which batter was dismissed and which batter remains at the crease.
- For simulator-generated caught/bowled/LBW/stumped/hit-wicket dismissals, do not combine the dismissal with completed runs. This keeps those generated cases unambiguous.
- Run-outs must identify the dismissed end/player explicitly. The engine must not guess which batter was dismissed.

The engine should expose a pure function that receives the current state plus a validated delivery and returns the next state and derived events.

## 5. Dismissals

Supported dismissal types for the challenge:

- `BOWLED`
- `CAUGHT`
- `LBW`
- `RUN_OUT`
- `STUMPED`
- `HIT_WICKET`

Rules:

- Bowled, caught, LBW, stumped and hit wicket are not permitted from a no-ball.
- Run-out is permitted from a no-ball and wide.
- A caught dismissal cannot also award completed batter runs on that delivery.
- A run-out must specify the dismissed batter and end; the engine updates the surviving batter's position accordingly.
- The simulator should generate common dismissals conservatively. It need not randomly generate every supported type.
- Unsupported dismissal types must be rejected, not silently approximated.

## 6. Over and innings transitions

### Over

- Six legal balls complete an over.
- Wides and no-balls can cause more than six delivery attempts in an over.
- After the sixth legal ball, mark the over complete and apply end-of-over strike swap to the two batters remaining.
- Prediction settlement is triggered only after the over is complete.

### Innings

An innings ends when any of these conditions is met:

1. The configured overs limit is reached.
2. Ten wickets have fallen (all out).
3. The chase target is reached in the second innings.

The engine must prevent further ordinary deliveries after innings completion.

### Match/cycle

- First innings completion transitions to second innings.
- Second innings completion finalizes the cycle and result.
- The next demo cycle is created under the same match ID.
- Sequence allocation remains continuous across the transition.

## 7. Simulator design

### Weighted outcome generator

Use configurable weighted outcomes as initial tuning, not as claims about real-world cricket probabilities. Example starting distribution:

| Outcome | Weight |
|---|---:|
| Dot | 30 |
| Single | 25 |
| Two | 12 |
| Three | 2 |
| Four | 14 |
| Six | 7 |
| Wide | 4 |
| No-ball | 2 |
| Bye / leg-bye | 2 |
| Wicket | 2 |

Normalize weights in code. Wicket generation must select a valid dismissal type and valid batter. Avoid impossible state transitions.

### Timing and concurrency

- Target one delivery every 2.5 seconds.
- The hard requirement is at least one delivery every three seconds while the simulator is healthy.
- Use a non-overlapping scheduler; a slow tick must not cause concurrent state mutation.
- Do not claim the timing guarantee during database outage, process suspension, or host failure; expose simulator health/last-delivery time.
- Keep AI work outside the delivery tick's critical path.

### Ownership and recovery

- Simulator is backend-owned, never browser-owned.
- Use a database-backed lease/lock so only one worker owns the demo match.
- On startup, acquire/renew the lease and load current state from PostgreSQL.
- Resume from the latest committed delivery and innings state.
- Persist each delivery and state update in one transaction.
- Broadcast only after commit.
- On restart, sequence continues from persisted match state.
- Lease expiry and takeover must not allow two active workers to generate concurrently.

### Deterministic testing

- Inject a seeded random-number generator.
- Keep probability tables configurable.
- Unit tests should not depend on wall-clock timing or live randomness.
- Provide a controlled test mode for generating known delivery sequences.

## 8. Transaction boundary

For each delivery:

1. Acquire the appropriate match/innings lock or perform an atomic conditional update.
2. Read current authoritative innings and batter state.
3. Generate/validate the candidate delivery against that state.
4. Allocate the next per-match sequence atomically.
5. Insert the delivery.
6. Update innings totals, legal balls, wickets, batter/bowler state and match snapshot.
7. If the over ends, settle eligible predictions in the same transaction or create a durable settlement job/outbox record.
8. If the innings/cycle ends, persist the transition.
9. Commit.
10. Publish the committed delivery and derived events.

A rollback must result in no broadcast. Never allocate sequence using an unlocked `MAX(seq)+1`.

## 9. Prediction integration

At the end of each completed over:

1. Sum `totalRuns` across every delivery attempt in that over, including extras.
2. Map the total to `0-5`, `6-10`, or `11+`.
3. Settle predictions for the exact `(matchId, cycleNumber, inningsNumber, overNumber)`.
4. Award 10 points for exact bucket, 3 for an adjacent bucket, and 0 otherwise.
5. Make settlement idempotent.
6. Publish leaderboard updates only after settlement commits.

A prediction's unique key must include `cycleNumber`, so a user may predict the same over number in a later demo cycle.

## 10. Required tests

### Scoring
- Normal legal delivery increments legal-ball count.
- Wide and no-ball do not increment legal-ball count.
- Bye and leg-bye increment legal-ball count.
- Team total and batter runs are distinct and correct.
- Bowler-conceded runs exclude byes/leg-byes.
- Strike rotation for odd/even completed runs.
- End-of-over strike swap.
- Wicket replacement and dismissed-player validation.
- No-ball dismissal restrictions.
- Run-out requires explicit dismissed end/player.
- Over display and run rate.
- Six legal balls complete an over even when extra attempts occurred.

### Lifecycle
- First innings ends at overs limit or all out.
- Second innings ends on target reached.
- Second innings ends at overs limit or all out.
- New cycle is created under the same match ID.
- Cycle number increments.
- Sequence remains increasing across innings and cycles.
- Historical cycle data remains queryable.
- No deliveries accepted after an innings ends.

### Reliability
- No overlapping ticks.
- Only one simulator lease owner.
- Simulator resumes after restart.
- Failed transaction does not broadcast.
- No duplicate delivery from retry.
- Prediction settlement is idempotent.
- AI timeout does not delay delivery persistence or broadcast.

## 11. Correction to an earlier illustrative example

An earlier conversation example listed seven legal deliveries plus one wide, then described the over as `1.0`. That was incorrect: seven legal deliveries would be `1.1`. The authoritative rule is six legal balls per over; delivery-attempt count is not the over count. Tests must follow this rule.

## 12. Implementation guidance

Keep the engine pure and framework-independent. Recommended modules:

```text
modules/cricket/
  engine/
    scoring.ts
    delivery-validator.ts
    strike-manager.ts
    innings-manager.ts
    scorecard-calculator.ts
  simulator/
    delivery-generator.ts
    outcome-probabilities.ts
    simulator-service.ts
    simulator-lease.ts
    simulator-recovery.ts
  services/
    match-service.ts
    innings-service.ts
  types/
    delivery.types.ts
    cricket.types.ts
```

Do not let the simulator directly mutate database totals. It proposes deliveries; the engine validates and calculates; the persistence service commits; the publisher broadcasts.
