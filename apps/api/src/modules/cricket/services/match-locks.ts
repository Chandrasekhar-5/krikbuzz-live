import {
  MatchOverStatus,
  type Prisma,
} from "../../../../generated/prisma/client.js";

import { PersistenceError } from "./persistence-errors.js";

export interface LockedCurrentOver {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
  oversLimit: number;
  currentCycleNumber: number;
  cycleId: string;
  inningsId: string;
  inningsNumber: number;
  inningsStatus: string;
  inningsTotalRuns: number;
  inningsWickets: number;
  inningsLegalBalls: number;
  targetRuns: number | null;
  currentStrikerId: string | null;
  currentNonStrikerId: string | null;
  lastOverBowlerId: string | null;
  battingTeamId: string;
  bowlingTeamId: string;
  overId: string;
  overNumber: number;
  overStatus: MatchOverStatus;
  overTotalRuns: number;
  overLegalBalls: number;
  overStartedAt: Date | null;
}

/**
 * Locks exactly the MatchOver used by prediction submission and delivery
 * persistence. A later match-row lock verifies that this cycle is still current.
 */
export async function lockCurrentMatchOver(
  tx: Prisma.TransactionClient,
  matchId: string,
  inningsNumber: number,
  overNumber: number,
): Promise<LockedCurrentOver> {
  const rows = await tx.$queryRaw<LockedCurrentOver[]>`
    SELECT
      m."id" AS "matchId",
      m."homeTeamId",
      m."awayTeamId",
      m."oversLimit",
      m."currentCycleNumber",
      mc."id" AS "cycleId",
      i."id" AS "inningsId",
      i."inningsNumber",
      i."status"::text AS "inningsStatus",
      i."totalRuns" AS "inningsTotalRuns",
      i."wickets" AS "inningsWickets",
      i."legalBalls" AS "inningsLegalBalls",
      i."targetRuns",
      i."currentStrikerId",
      i."currentNonStrikerId",
      i."lastOverBowlerId",
      i."battingTeamId",
      i."bowlingTeamId",
      mo."id" AS "overId",
      mo."overNumber",
      mo."status" AS "overStatus",
      mo."totalRuns" AS "overTotalRuns",
      mo."legalBalls" AS "overLegalBalls",
      mo."startedAt" AS "overStartedAt"
    FROM "Match" AS m
    JOIN "MatchCycle" AS mc
      ON mc."matchId" = m."id"
      AND mc."cycleNumber" = m."currentCycleNumber"
    JOIN "Innings" AS i
      ON i."cycleId" = mc."id"
      AND i."inningsNumber" = ${inningsNumber}
    JOIN "MatchOver" AS mo
      ON mo."inningsId" = i."id"
      AND mo."overNumber" = ${overNumber}
    WHERE m."id" = ${matchId}::uuid
    FOR UPDATE OF mo
  `;

  const locked = rows[0];
  if (!locked) {
    throw new PersistenceError(
      "NOT_FOUND",
      "The requested over is not part of the active match cycle.",
    );
  }

  return locked;
}

/** Lock the parent match after the shared over lock, then verify active-cycle identity. */
export async function lockMatchForCurrentCycle(
  tx: Prisma.TransactionClient,
  matchId: string,
  cycleNumber: number,
): Promise<void> {
  const rows = await tx.$queryRaw<{ currentCycleNumber: number }[]>`
    SELECT "currentCycleNumber"
    FROM "Match"
    WHERE "id" = ${matchId}::uuid
    FOR UPDATE
  `;

  if (!rows[0]) {
    throw new PersistenceError("NOT_FOUND", "Match not found.");
  }
  if (rows[0].currentCycleNumber !== cycleNumber) {
    throw new PersistenceError(
      "CONFLICT",
      "The match advanced to another cycle while this operation was waiting.",
    );
  }
}
