# Cricket Engine Specification

## 1. Purpose

The cricket engine is a deterministic domain module that validates deliveries and calculates match state. The simulator proposes events; the engine decides whether they are valid and what state changes result.

Keep scoring logic independent of HTTP, WebSocket, Prisma, and LLM libraries so it can be unit-tested.

## 2. Delivery model

A delivery records:
- innings and sequence;
- over and legal-ball ordinal;
- striker, non-striker, bowler;
- bat runs;
- extras and extra type;
- total runs;
- legal/illegal status;
- wicket flag, wicket type, dismissed player;
- timestamp.

`totalRuns = batRuns + extraRuns`.

## 3. Legal delivery rules

- Normal delivery: legal; increments legal-ball count.
- Wide: illegal; adds at least one extra; does not increment legal-ball count.
- No-ball: illegal; adds no-ball extra; does not increment legal-ball count.
- Bye: normally legal; adds extras, not batter runs.
- Leg-bye: normally legal; adds extras, not batter runs.
- A no-ball/wide may have additional runs under the rules implemented; represent extras explicitly.
- A wicket on a no-ball is restricted to valid dismissal types. Do not treat every wicket flag as valid.
- Wides/no-balls can cause over to continue beyond six delivery attempts.

For challenge scope, document the supported dismissal types and implement them consistently. Avoid pretending to implement every edge case if not supported.

## 4. Over and strike rules

- Over ends after six legal deliveries, not six attempts.
- Odd completed runs change strike, subject to the type of extra and dismissal rules.
- At the end of an over, striker/non-striker swap.
- Wickets update batting lineup and striker state.
- Bowler changes at over boundaries according to match configuration.
- Over display uses legal-ball count; e.g. 12.3 means 12 completed overs and 3 legal balls.

## 5. Innings transitions

- An innings ends when the configured overs limit is reached, the batting side is all out, or another defined terminal condition occurs.
- Demo match should have a finite innings configuration and transition to the next innings, then repeat a new match cycle or restart the demo match according to a documented product rule.
- Do not reset sequence numbers when innings changes.
- A match can be `LIVE`, `PAUSED`, or `COMPLETED`; simulator loop behaviour after completion must be explicit.

## 6. Scorecard calculations

- Runs: sum of delivery total runs.
- Wickets: count valid wicket events.
- Legal balls: count `isLegal`.
- Overs: `floor(legalBalls / 6).(legalBalls % 6)`.
- Run rate: `totalRuns / (legalBalls / 6)`; display `0.00` if no legal balls.
- Batter runs: sum `batRuns` for deliveries faced by that batter.
- Bowler conceded runs: define extras attribution correctly; byes and leg-byes are not charged to bowler, wides/no-balls are.
- Economy: bowler-conceded runs per completed/six-ball over equivalent.

## 7. Simulator behaviour

- At least one delivery every three seconds while running and healthy.
- A single non-overlapping tick loop.
- Persist before broadcast.
- Never generate two deliveries from the same pre-tick state.
- Use a DB-backed lease to prevent duplicate simulator workers.
- Restore state after process restart.
- Keep a deterministic random seed option for tests.
- Include realistic variety: dots, singles, boundaries, extras, wickets.
- Avoid impossible score transitions and invalid player state.

## 8. Sequence allocation

- One monotonically increasing sequence per match across innings.
- Allocate atomically in the same transaction as delivery insertion.
- Unique `(matchId, seq)` constraint.
- Never use in-memory sequence as authority.

## 9. Prediction settlement hook

At the end of each over:
1. Sum total runs from all deliveries in that over, including extras.
2. Map to `0-5`, `6-10`, or `11+`.
3. Lock and settle predictions for that innings/over.
4. Award 10 for exact, 3 for adjacent, 0 otherwise.
5. Ensure settlement is idempotent.
6. Publish leaderboard update after commit.

## 10. Tests required

- Legal ball increments ball count.
- Wide does not increment legal ball count.
- No-ball does not increment legal ball count.
- Byes/leg-byes update team score but not batter runs.
- Boundary scoring.
- Odd/even strike rotation.
- Over transition after six legal balls.
- Wicket and next batter.
- Innings end.
- Sequence remains increasing across innings.
- Replaying same persisted delivery does not mutate score twice.
- Prediction over total includes extras.
