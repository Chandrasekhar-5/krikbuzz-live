import {
  MatchOverStatus,
  PredictionStatus,
  UserRole,
  type Prisma,
  type PrismaClient,
} from "../../../../generated/prisma/client.js";

import { lockCurrentMatchOver, lockMatchForCurrentCycle } from "./match-locks.js";
import { isUniqueConstraintError, PersistenceError } from "./persistence-errors.js";
import {
  bucketForRuns,
  predictionBucketFromRequest,
  predictionPoints,
} from "./prediction-scoring.js";

export interface SubmitPredictionInput {
  matchId: string;
  userId: string;
  inningsNumber: 1 | 2;
  overNumber: number;
  bucket: "0-5" | "6-10" | "11+";
}

/** Persists a prediction only while its server-resolved active MatchOver is pending. */
export class PredictionService {
  constructor(private readonly prisma: PrismaClient) {}

  async submit(input: SubmitPredictionInput) {
    if (!Number.isInteger(input.overNumber) || input.overNumber < 1) {
      throw new PersistenceError("VALIDATION", "Over number must be one-based.");
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Same lock order as the first delivery: MatchOver -> Match.
        const locked = await lockCurrentMatchOver(
          tx,
          input.matchId,
          input.inningsNumber,
          input.overNumber,
        );
        await lockMatchForCurrentCycle(tx, input.matchId, locked.currentCycleNumber);

        if (locked.overStatus !== MatchOverStatus.PENDING) {
          throw new PersistenceError("CONFLICT", "Predictions close when the over starts.");
        }

        const user = await tx.user.findUnique({
          where: { id: input.userId },
          select: { role: true },
        });
        if (!user) throw new PersistenceError("NOT_FOUND", "User not found.");
        if (user.role !== UserRole.FAN) {
          throw new PersistenceError("FORBIDDEN", "Only fans can submit predictions.");
        }

        return tx.prediction.create({
          data: {
            userId: input.userId,
            matchOverId: locked.overId,
            predictedBucket: predictionBucketFromRequest(input.bucket),
            status: PredictionStatus.PENDING,
          },
        });
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new PersistenceError("CONFLICT", "A prediction already exists for this over.");
      }
      throw error;
    }
  }
}

export interface SettleMatchOverInput {
  matchId: string;
  matchOverId: string;
}

export interface SettlementResult {
  alreadySettled: boolean;
  actualRuns: number;
  settledPredictions: number;
}

/** Settles one completed persisted over; retries become no-ops after the first committed settlement. */
export class PredictionSettlementService {
  constructor(private readonly prisma: PrismaClient) {}

  async settle(
    input: SettleMatchOverInput,
    tx?: Prisma.TransactionClient,
  ): Promise<SettlementResult> {
    const run = async (txClient: Prisma.TransactionClient): Promise<SettlementResult> => {
      // Lock the exact over before reading deliveries or predictions.
      const over = await this.lockCompletedOver(txClient, input);
      await this.lockMatch(txClient, input.matchId);

      if (over.status !== MatchOverStatus.COMPLETED) {
        throw new PersistenceError("CONFLICT", "Only completed overs can be settled.");
      }

      const totals = await txClient.$queryRaw<{ actualRuns: number }[]>`
        SELECT COALESCE(SUM("totalRuns"), 0)::integer AS "actualRuns"
        FROM "Delivery"
        WHERE "overId" = ${input.matchOverId}::uuid
      `;
      const actualRuns = totals[0]?.actualRuns ?? 0;
      const actualBucket = bucketForRuns(actualRuns);

      const predictions = await txClient.prediction.findMany({
        where: { matchOverId: input.matchOverId },
        include: { settlement: true },
      });

      const settled = predictions.filter(
        (prediction) => prediction.status === PredictionStatus.SETTLED && prediction.settlement !== null,
      );
      if (settled.length === predictions.length) {
        return { alreadySettled: true, actualRuns, settledPredictions: 0 };
      }
      if (settled.length > 0 || predictions.some((prediction) => prediction.settlement !== null)) {
        throw new PersistenceError("INTEGRITY", "Over has a partial settlement state.");
      }

      const settledAt = new Date();
      for (const prediction of predictions) {
        const pointsAwarded = predictionPoints(prediction.predictedBucket, actualBucket);
        await txClient.predictionSettlement.create({
          data: {
            predictionId: prediction.id,
            actualBucket,
            actualRuns,
            pointsAwarded,
            settledAt,
          },
        });
        await txClient.prediction.update({
          where: { id: prediction.id },
          data: { status: PredictionStatus.SETTLED, pointsAwarded, settledAt },
        });
      }

      await txClient.outboxEvent.create({
        data: {
          matchId: input.matchId,
          eventType: "leaderboard.updated",
          aggregateId: input.matchOverId,
          payload: {
            matchOverId: input.matchOverId,
            actualRuns,
            actualBucket,
            settledPredictions: predictions.length,
          },
        },
      });

      return {
        alreadySettled: false,
        actualRuns,
        settledPredictions: predictions.length,
      };
    };

    if (tx) {
      return run(tx);
    }
    return this.prisma.$transaction(run);
  }

  private async lockCompletedOver(
    tx: Prisma.TransactionClient,
    input: SettleMatchOverInput,
  ): Promise<{ status: MatchOverStatus }> {
    const rows = await tx.$queryRaw<{ status: MatchOverStatus }[]>`
      SELECT mo."status"
      FROM "MatchOver" AS mo
      JOIN "Innings" AS i ON i."id" = mo."inningsId"
      JOIN "MatchCycle" AS mc ON mc."id" = i."cycleId"
      WHERE mo."id" = ${input.matchOverId}::uuid
        AND mc."matchId" = ${input.matchId}::uuid
      FOR UPDATE OF mo
    `;
    if (!rows[0]) {
      throw new PersistenceError("NOT_FOUND", "Match over not found for this match.");
    }
    return rows[0];
  }

  private async lockMatch(tx: Prisma.TransactionClient, matchId: string): Promise<void> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Match" WHERE "id" = ${matchId}::uuid FOR UPDATE
    `;
    if (!rows[0]) throw new PersistenceError("NOT_FOUND", "Match not found.");
  }
}
