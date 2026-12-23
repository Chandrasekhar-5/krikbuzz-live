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

The cross-entity integrity migration adds PostgreSQL trigger checks that an
innings uses its match's home/away teams, a cycle winner is one of those teams,
and squad/delivery participants belong to the relevant teams and playing squad.
It also corrects wicket metadata: only `RUN_OUT` requires `dismissedEnd`
(`STRIKER` or `NON_STRIKER`); other supported wicket types require it to be
null. The migration clears the legacy, meaningless non-run-out end values that
the earlier over-strict check required before installing the corrected rule.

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

## Migration operations

All commands require a PostgreSQL `DATABASE_URL`; never place it in source
control. Use a distinct local, test, staging, and production database.

### Development

1. Set `DATABASE_URL` to a disposable local database.
2. Change `schema.prisma` and create a reviewed migration with:

   ```powershell
   pnpm --filter @krikbuzz/api exec prisma migrate dev --name <descriptive_name> --config prisma.config.ts
   pnpm --filter @krikbuzz/api run prisma:generate
   ```

3. Commit both the schema and generated migration. Do not edit a migration once
   it has been deployed anywhere shared.

### Test database

Deploy the committed migration history to a dedicated, disposable test
database before integration tests:

```powershell
pnpm --filter @krikbuzz/api exec prisma migrate deploy --config prisma.config.ts
$env:RUN_POSTGRES_INTEGRATION = "1"
pnpm --filter @krikbuzz/api run test
```

`prisma migrate reset` is allowed only for an explicitly disposable local/test
database. It must never be pointed at staging or production.

### Production deployment and recovery

1. Check `prisma migrate status` and take a verified logical export (for
   example `pg_dump`) or provider-supported backup before the deployment.
2. Deploy with `prisma migrate deploy`; do not use `migrate dev` in production.
3. Verify migration status, application health, and representative reads before
   allowing workers/simulators to mutate match state.

Prisma migrations are forward-only in this project. If a migration fails,
stop the deployment, inspect `_prisma_migrations`, and use a reviewed
forward-fix migration. Do not edit a migration already recorded in a shared
database. Restore the pre-deploy backup only when the incident plan requires
reverting both database and compatible application version.

For restore verification, restore into a separate PostgreSQL database, run
`prisma migrate status`, verify row counts and representative match/delivery/
prediction records, then exercise a read-only application smoke check. Record
the restore date and result before treating backups as operational.

Use expand/contract releases for schema changes: deploy additive schema first,
then compatible application code, backfill/validate data, and remove old
columns only in a later release. An application must not be deployed against a
schema version that lacks its required migration.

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
