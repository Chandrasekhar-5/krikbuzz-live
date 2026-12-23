# Prisma database foundation

Prisma uses `apps/api/prisma.config.ts`. Set `DATABASE_URL` in the deployment
environment; it is intentionally not committed. The generated Prisma 7 client
is written to `apps/api/generated/prisma` and is ignored by Git.

## Migration-level invariants

The initial migration adds checks for lowercase normalized email, non-negative
score values, run arithmetic, legal-ball and extra-type agreement, wicket
metadata, prediction settlement values, a single permanent demo match, and
basic lifecycle ranges. It also uses PostgreSQL triggers to require that a
delivery's match, innings, over, and over number agree, and that an AI output's
delivery belongs to its match.

The following invariants are implemented by the persistence services in
`src/modules/cricket/services`; neither Prisma's schema DSL nor a standalone
check constraint can make them race-free:

- Atomically increment `Match.currentSeq` (which locks the match) and insert
  the delivery with its returned sequence in the same transaction. The
  migration prevents either counter from decreasing and requires an inserted
  delivery sequence to equal the allocated match counter.
- Lock `MatchOver` for both prediction insertion and the first delivery
  attempt; change its status from `PENDING` to `OPEN` in that transaction.
- Lock a completed `MatchOver` while calculating and inserting settlements.
  The unique `PredictionSettlement.predictionId` is the idempotency guard.
- Create the next cycle and its first innings together while updating the
  match's current cycle number. Existing cycles and deliveries are never
  deleted.

Apply migrations only against PostgreSQL using the normal Prisma deployment
workflow, for example `pnpm --filter @krikbuzz/api exec prisma migrate deploy
--config prisma.config.ts` with `DATABASE_URL` supplied by the environment.

## PostgreSQL integration tests

The persistence integration suite is deliberately opt-in because it creates
and removes fixture rows and a temporary trigger. First deploy migrations to a
dedicated disposable test database, then run:

```powershell
$env:RUN_POSTGRES_INTEGRATION = "1"
$env:DATABASE_URL = "postgresql://.../krikbuzz_test"
pnpm --filter @krikbuzz/api run test
```

The suite covers concurrent delivery writes, duplicate prediction submission,
the prediction/first-delivery race, idempotent settlement, rollback on outbox
failure, and duplicate cycle transitions. It must never target a production
database.
