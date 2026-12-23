-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('FAN', 'ADMIN');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SCHEDULED', 'LIVE', 'COMPLETED', 'PAUSED');

-- CreateEnum
CREATE TYPE "MatchCycleStatus" AS ENUM ('SCHEDULED', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "InningsStatus" AS ENUM ('PENDING', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "MatchOverStatus" AS ENUM ('PENDING', 'OPEN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ExtraType" AS ENUM ('NONE', 'WIDE', 'NO_BALL', 'BYE', 'LEG_BYE');

-- CreateEnum
CREATE TYPE "PredictionBucket" AS ENUM ('0-5', '6-10', '11+');

-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('PENDING', 'SETTLED');

-- CreateEnum
CREATE TYPE "AIOutputStatus" AS ENUM ('GENERATED', 'FALLBACK', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'FAN',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "battingStyle" TEXT,
    "bowlingStyle" TEXT,
    "jerseyNumber" INTEGER,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "homeTeamId" UUID NOT NULL,
    "awayTeamId" UUID NOT NULL,
    "format" TEXT NOT NULL,
    "oversLimit" INTEGER NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'SCHEDULED',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "currentCycleNumber" INTEGER NOT NULL DEFAULT 1,
    "currentSeq" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchCycle" (
    "id" UUID NOT NULL,
    "matchId" UUID NOT NULL,
    "cycleNumber" INTEGER NOT NULL,
    "status" "MatchCycleStatus" NOT NULL DEFAULT 'SCHEDULED',
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "winnerTeamId" UUID,
    "resultText" TEXT,

    CONSTRAINT "MatchCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchSquad" (
    "matchId" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "isPlaying" BOOLEAN NOT NULL DEFAULT false,
    "battingOrder" INTEGER,

    CONSTRAINT "MatchSquad_pkey" PRIMARY KEY ("matchId","playerId")
);

-- CreateTable
CREATE TABLE "Innings" (
    "id" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "inningsNumber" INTEGER NOT NULL,
    "battingTeamId" UUID NOT NULL,
    "bowlingTeamId" UUID NOT NULL,
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "targetRuns" INTEGER,
    "status" "InningsStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(6),

    CONSTRAINT "Innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchOver" (
    "id" UUID NOT NULL,
    "inningsId" UUID NOT NULL,
    "overNumber" INTEGER NOT NULL,
    "status" "MatchOverStatus" NOT NULL DEFAULT 'PENDING',
    "totalRuns" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),

    CONSTRAINT "MatchOver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" UUID NOT NULL,
    "matchId" UUID NOT NULL,
    "inningsId" UUID NOT NULL,
    "overId" UUID NOT NULL,
    "seq" BIGINT NOT NULL,
    "overNumber" INTEGER NOT NULL,
    "legalBallNumber" INTEGER,
    "strikerId" UUID NOT NULL,
    "nonStrikerId" UUID NOT NULL,
    "bowlerId" UUID NOT NULL,
    "batRuns" INTEGER NOT NULL,
    "extraRuns" INTEGER NOT NULL,
    "extraType" "ExtraType" NOT NULL DEFAULT 'NONE',
    "totalRuns" INTEGER NOT NULL,
    "isLegal" BOOLEAN NOT NULL,
    "isWicket" BOOLEAN NOT NULL DEFAULT false,
    "wicketType" TEXT,
    "dismissedPlayerId" UUID,
    "dismissedEnd" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prediction" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "matchOverId" UUID NOT NULL,
    "predictedBucket" "PredictionBucket" NOT NULL,
    "status" "PredictionStatus" NOT NULL DEFAULT 'PENDING',
    "pointsAwarded" INTEGER NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMPTZ(6),

    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PredictionSettlement" (
    "id" UUID NOT NULL,
    "predictionId" UUID NOT NULL,
    "actualBucket" "PredictionBucket" NOT NULL,
    "actualRuns" INTEGER NOT NULL,
    "pointsAwarded" INTEGER NOT NULL,
    "settledAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PredictionSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" UUID NOT NULL,
    "matchId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "moderationMetadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulatorLease" (
    "matchId" UUID NOT NULL,
    "ownerId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SimulatorLease_pkey" PRIMARY KEY ("matchId")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" UUID NOT NULL,
    "matchId" UUID NOT NULL,
    "eventType" TEXT NOT NULL,
    "aggregateId" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMPTZ(6),
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMPTZ(6),
    "lastError" TEXT,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIOutput" (
    "id" UUID NOT NULL,
    "matchId" UUID NOT NULL,
    "deliveryId" UUID,
    "kind" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "content" TEXT,
    "status" "AIOutputStatus" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIOutput_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Player_teamId_idx" ON "Player"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "Match_slug_key" ON "Match"("slug");

-- CreateIndex
CREATE INDEX "Match_homeTeamId_idx" ON "Match"("homeTeamId");

-- CreateIndex
CREATE INDEX "Match_awayTeamId_idx" ON "Match"("awayTeamId");

-- CreateIndex
CREATE INDEX "Match_status_idx" ON "Match"("status");

-- CreateIndex
CREATE INDEX "MatchCycle_winnerTeamId_idx" ON "MatchCycle"("winnerTeamId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchCycle_matchId_cycleNumber_key" ON "MatchCycle"("matchId", "cycleNumber");

-- CreateIndex
CREATE INDEX "MatchSquad_playerId_idx" ON "MatchSquad"("playerId");

-- CreateIndex
CREATE INDEX "Innings_battingTeamId_idx" ON "Innings"("battingTeamId");

-- CreateIndex
CREATE INDEX "Innings_bowlingTeamId_idx" ON "Innings"("bowlingTeamId");

-- CreateIndex
CREATE UNIQUE INDEX "Innings_cycleId_inningsNumber_key" ON "Innings"("cycleId", "inningsNumber");

-- CreateIndex
CREATE INDEX "MatchOver_status_idx" ON "MatchOver"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MatchOver_inningsId_overNumber_key" ON "MatchOver"("inningsId", "overNumber");

-- CreateIndex
CREATE INDEX "Delivery_overId_seq_idx" ON "Delivery"("overId", "seq");

-- CreateIndex
CREATE INDEX "Delivery_inningsId_overNumber_idx" ON "Delivery"("inningsId", "overNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_matchId_seq_key" ON "Delivery"("matchId", "seq");

-- CreateIndex
CREATE INDEX "Prediction_matchOverId_status_idx" ON "Prediction"("matchOverId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Prediction_userId_matchOverId_key" ON "Prediction"("userId", "matchOverId");

-- CreateIndex
CREATE UNIQUE INDEX "PredictionSettlement_predictionId_key" ON "PredictionSettlement"("predictionId");

-- CreateIndex
CREATE INDEX "ChatMessage_matchId_createdAt_idx" ON "ChatMessage"("matchId", "createdAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_publishedAt_createdAt_idx" ON "OutboxEvent"("publishedAt", "createdAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_matchId_createdAt_idx" ON "OutboxEvent"("matchId", "createdAt");

-- CreateIndex
CREATE INDEX "AIOutput_matchId_createdAt_idx" ON "AIOutput"("matchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AIOutput_deliveryId_kind_key" ON "AIOutput"("deliveryId", "kind");

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_homeTeamId_fkey" FOREIGN KEY ("homeTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_awayTeamId_fkey" FOREIGN KEY ("awayTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchCycle" ADD CONSTRAINT "MatchCycle_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchCycle" ADD CONSTRAINT "MatchCycle_winnerTeamId_fkey" FOREIGN KEY ("winnerTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchSquad" ADD CONSTRAINT "MatchSquad_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchSquad" ADD CONSTRAINT "MatchSquad_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "MatchCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_battingTeamId_fkey" FOREIGN KEY ("battingTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_bowlingTeamId_fkey" FOREIGN KEY ("bowlingTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchOver" ADD CONSTRAINT "MatchOver_inningsId_fkey" FOREIGN KEY ("inningsId") REFERENCES "Innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_inningsId_fkey" FOREIGN KEY ("inningsId") REFERENCES "Innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_overId_fkey" FOREIGN KEY ("overId") REFERENCES "MatchOver"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_strikerId_fkey" FOREIGN KEY ("strikerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_nonStrikerId_fkey" FOREIGN KEY ("nonStrikerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_bowlerId_fkey" FOREIGN KEY ("bowlerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_dismissedPlayerId_fkey" FOREIGN KEY ("dismissedPlayerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_matchOverId_fkey" FOREIGN KEY ("matchOverId") REFERENCES "MatchOver"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PredictionSettlement" ADD CONSTRAINT "PredictionSettlement_predictionId_fkey" FOREIGN KEY ("predictionId") REFERENCES "Prediction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimulatorLease" ADD CONSTRAINT "SimulatorLease_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxEvent" ADD CONSTRAINT "OutboxEvent_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIOutput" ADD CONSTRAINT "AIOutput_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIOutput" ADD CONSTRAINT "AIOutput_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Constraints below are PostgreSQL invariants that Prisma's schema DSL cannot express.
ALTER TABLE "User"
  ADD CONSTRAINT "User_email_normalized_lowercase"
  CHECK ("email" = lower(btrim("email")));

ALTER TABLE "Match"
  ADD CONSTRAINT "Match_distinct_teams" CHECK ("homeTeamId" <> "awayTeamId"),
  ADD CONSTRAINT "Match_positive_overs_limit" CHECK ("oversLimit" > 0),
  ADD CONSTRAINT "Match_positive_current_cycle" CHECK ("currentCycleNumber" > 0),
  ADD CONSTRAINT "Match_nonnegative_current_seq" CHECK ("currentSeq" >= 0);

-- The product has one permanent demo match; its identity is reused across cycles.
CREATE UNIQUE INDEX "Match_single_demo_match_key" ON "Match" ("isDemo") WHERE "isDemo";

-- Sequence and cycle counters must never be reset. Delivery insertion follows
-- an atomic UPDATE ... SET currentSeq = currentSeq + 1 ... RETURNING currentSeq.
CREATE FUNCTION "validate_match_monotonic_counters"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."currentSeq" < OLD."currentSeq" THEN
    RAISE EXCEPTION 'match delivery sequence cannot decrease';
  END IF;
  IF NEW."currentCycleNumber" < OLD."currentCycleNumber" THEN
    RAISE EXCEPTION 'match cycle number cannot decrease';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Match_monotonic_counters_check"
  BEFORE UPDATE OF "currentSeq", "currentCycleNumber" ON "Match"
  FOR EACH ROW EXECUTE FUNCTION "validate_match_monotonic_counters"();

ALTER TABLE "MatchCycle"
  ADD CONSTRAINT "MatchCycle_positive_cycle_number" CHECK ("cycleNumber" > 0);

ALTER TABLE "MatchSquad"
  ADD CONSTRAINT "MatchSquad_positive_batting_order"
  CHECK ("battingOrder" IS NULL OR "battingOrder" > 0);

ALTER TABLE "Innings"
  ADD CONSTRAINT "Innings_number_is_one_or_two" CHECK ("inningsNumber" IN (1, 2)),
  ADD CONSTRAINT "Innings_distinct_teams" CHECK ("battingTeamId" <> "bowlingTeamId"),
  ADD CONSTRAINT "Innings_nonnegative_totals"
  CHECK ("totalRuns" >= 0 AND "wickets" >= 0 AND "legalBalls" >= 0),
  ADD CONSTRAINT "Innings_positive_target" CHECK ("targetRuns" IS NULL OR "targetRuns" > 0);

ALTER TABLE "MatchOver"
  ADD CONSTRAINT "MatchOver_positive_over_number" CHECK ("overNumber" > 0),
  ADD CONSTRAINT "MatchOver_valid_totals" CHECK ("totalRuns" >= 0 AND "legalBalls" BETWEEN 0 AND 6);

ALTER TABLE "Delivery"
  ADD CONSTRAINT "Delivery_nonnegative_runs"
  CHECK ("batRuns" >= 0 AND "extraRuns" >= 0 AND "totalRuns" >= 0),
  ADD CONSTRAINT "Delivery_total_runs_matches_components"
  CHECK ("totalRuns" = "batRuns" + "extraRuns"),
  ADD CONSTRAINT "Delivery_legal_ball_number"
  CHECK (
    ("isLegal" AND "legalBallNumber" BETWEEN 1 AND 6)
    OR (NOT "isLegal" AND "legalBallNumber" IS NULL)
  ),
  ADD CONSTRAINT "Delivery_legal_status_matches_extra_type"
  CHECK (
    ("isLegal" AND "extraType" NOT IN ('WIDE', 'NO_BALL'))
    OR (NOT "isLegal" AND "extraType" IN ('WIDE', 'NO_BALL'))
  ),
  ADD CONSTRAINT "Delivery_wicket_metadata"
  CHECK (
    ("isWicket" AND "wicketType" IS NOT NULL AND "dismissedPlayerId" IS NOT NULL AND "dismissedEnd" IS NOT NULL)
    OR (NOT "isWicket" AND "wicketType" IS NULL AND "dismissedPlayerId" IS NULL AND "dismissedEnd" IS NULL)
  );

ALTER TABLE "Prediction"
  ADD CONSTRAINT "Prediction_settlement_state"
  CHECK (
    ("status" = 'PENDING' AND "pointsAwarded" = 0 AND "settledAt" IS NULL)
    OR ("status" = 'SETTLED' AND "pointsAwarded" IN (0, 3, 10) AND "settledAt" IS NOT NULL)
  );

ALTER TABLE "PredictionSettlement"
  ADD CONSTRAINT "PredictionSettlement_valid_values"
  CHECK ("actualRuns" >= 0 AND "pointsAwarded" IN (0, 3, 10));

ALTER TABLE "OutboxEvent"
  ADD CONSTRAINT "OutboxEvent_nonnegative_attempt_count" CHECK ("attemptCount" >= 0);

-- A delivery's three parent references must describe the same match, innings, and over.
CREATE FUNCTION "validate_delivery_parentage"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "MatchOver" AS mo
    JOIN "Innings" AS i ON i."id" = mo."inningsId"
    JOIN "MatchCycle" AS mc ON mc."id" = i."cycleId"
    WHERE mo."id" = NEW."overId"
      AND i."id" = NEW."inningsId"
      AND mc."matchId" = NEW."matchId"
      AND mo."overNumber" = NEW."overNumber"
  ) THEN
    RAISE EXCEPTION 'delivery parent references must belong to the same match, innings, and over';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Delivery_parentage_check"
  BEFORE INSERT OR UPDATE OF "matchId", "inningsId", "overId", "overNumber" ON "Delivery"
  FOR EACH ROW EXECUTE FUNCTION "validate_delivery_parentage"();

CREATE FUNCTION "validate_delivery_sequence"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Match" AS m
    WHERE m."id" = NEW."matchId" AND m."currentSeq" = NEW."seq"
  ) THEN
    RAISE EXCEPTION 'delivery sequence must equal the atomically allocated match sequence';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Delivery_sequence_check"
  BEFORE INSERT ON "Delivery"
  FOR EACH ROW EXECUTE FUNCTION "validate_delivery_sequence"();

-- Commentary belongs to the same match as its committed delivery when a delivery is present.
CREATE FUNCTION "validate_ai_output_delivery_match"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."deliveryId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Delivery" AS d
    WHERE d."id" = NEW."deliveryId" AND d."matchId" = NEW."matchId"
  ) THEN
    RAISE EXCEPTION 'AI output delivery must belong to the same match';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "AIOutput_delivery_match_check"
  BEFORE INSERT OR UPDATE OF "matchId", "deliveryId" ON "AIOutput"
  FOR EACH ROW EXECUTE FUNCTION "validate_ai_output_delivery_match"();

