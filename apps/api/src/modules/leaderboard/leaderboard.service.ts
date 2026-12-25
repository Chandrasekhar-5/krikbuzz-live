import {
  PredictionBucket,
  PredictionStatus,
  type PrismaClient,
} from "../../../generated/prisma/client.js";

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  totalPoints: number;
  correctPredictions: number;
  adjacentPredictions: number;
  totalSettledPredictions: number;
  rank: number;
}

/** Read-only leaderboard aggregation over settled predictions. */
export class LeaderboardService {
  constructor(private readonly prisma: PrismaClient) {}

  async matchLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const rows = await this.prisma.$queryRaw<
      {
        userId: string;
        name: string;
        totalPoints: bigint;
        correctPredictions: bigint;
        adjacentPredictions: bigint;
        totalSettledPredictions: bigint;
        rank: bigint;
      }[]
    >`
      WITH ranked AS (
        SELECT
          p."userId" AS "userId",
          u."name" AS "name",
          COALESCE(SUM(ps."pointsAwarded"), 0)::integer AS "totalPoints",
          COALESCE(SUM(CASE WHEN ps."pointsAwarded" = 10 THEN 1 ELSE 0 END), 0)::integer AS "correctPredictions",
          COALESCE(SUM(CASE WHEN ps."pointsAwarded" = 3 THEN 1 ELSE 0 END), 0)::integer AS "adjacentPredictions",
          COUNT(*)::integer AS "totalSettledPredictions"
        FROM "Prediction" AS p
        JOIN "PredictionSettlement" AS ps ON ps."predictionId" = p."id"
        JOIN "User" AS u ON u."id" = p."userId"
        JOIN "MatchOver" AS mo ON mo."id" = p."matchOverId"
        JOIN "Innings" AS i ON i."id" = mo."inningsId"
        JOIN "MatchCycle" AS mc ON mc."id" = i."cycleId"
        WHERE mc."matchId" = ${matchId}::uuid
          AND p."status" = ${PredictionStatus.SETTLED}
        GROUP BY p."userId", u."name"
      ),
      ranked_with_position AS (
        SELECT
          *,
          RANK() OVER (
            ORDER BY "totalPoints" DESC, "correctPredictions" DESC, "totalSettledPredictions" DESC
          ) AS "rank"
        FROM ranked
      )
      SELECT
        "userId",
        "name",
        "totalPoints",
        "correctPredictions",
        "adjacentPredictions",
        "totalSettledPredictions",
        "rank"
      FROM ranked_with_position
      ORDER BY "rank" ASC, "name" ASC
    `;

    return rows.map((row) => ({
      userId: row.userId,
      displayName: row.name,
      totalPoints: Number(row.totalPoints),
      correctPredictions: Number(row.correctPredictions),
      adjacentPredictions: Number(row.adjacentPredictions),
      totalSettledPredictions: Number(row.totalSettledPredictions),
      rank: Number(row.rank),
    }));
  }

  async globalLeaderboard(): Promise<LeaderboardEntry[]> {
    const rows = await this.prisma.$queryRaw<
      {
        userId: string;
        name: string;
        totalPoints: bigint;
        correctPredictions: bigint;
        adjacentPredictions: bigint;
        totalSettledPredictions: bigint;
        rank: bigint;
      }[]
    >`
      WITH ranked AS (
        SELECT
          p."userId" AS "userId",
          u."name" AS "name",
          COALESCE(SUM(ps."pointsAwarded"), 0)::integer AS "totalPoints",
          COALESCE(SUM(CASE WHEN ps."pointsAwarded" = 10 THEN 1 ELSE 0 END), 0)::integer AS "correctPredictions",
          COALESCE(SUM(CASE WHEN ps."pointsAwarded" = 3 THEN 1 ELSE 0 END), 0)::integer AS "adjacentPredictions",
          COUNT(*)::integer AS "totalSettledPredictions"
        FROM "Prediction" AS p
        JOIN "PredictionSettlement" AS ps ON ps."predictionId" = p."id"
        JOIN "User" AS u ON u."id" = p."userId"
        WHERE p."status" = ${PredictionStatus.SETTLED}
        GROUP BY p."userId", u."name"
      ),
      ranked_with_position AS (
        SELECT
          *,
          RANK() OVER (
            ORDER BY "totalPoints" DESC, "correctPredictions" DESC, "totalSettledPredictions" DESC
          ) AS "rank"
        FROM ranked
      )
      SELECT
        "userId",
        "name",
        "totalPoints",
        "correctPredictions",
        "adjacentPredictions",
        "totalSettledPredictions",
        "rank"
      FROM ranked_with_position
      ORDER BY "rank" ASC, "name" ASC
    `;

    return rows.map((row) => ({
      userId: row.userId,
      displayName: row.name,
      totalPoints: Number(row.totalPoints),
      correctPredictions: Number(row.correctPredictions),
      adjacentPredictions: Number(row.adjacentPredictions),
      totalSettledPredictions: Number(row.totalSettledPredictions),
      rank: Number(row.rank),
    }));
  }
}
