import {
  InningsStatus,
  MatchCycleStatus,
  MatchStatus,
  type Prisma,
  type PrismaClient,
} from "../../../../generated/prisma/client.js";

import { PersistenceError } from "./persistence-errors.js";

export interface TransitionCycleInput {
  matchId: string;
  firstInningsBattingTeamId: string;
  firstInningsBowlingTeamId: string;
  winnerTeamId?: string;
  resultText?: string;
}

export interface CycleTransitionResult {
  completedCycleId: string;
  nextCycleId: string;
  firstInningsId: string;
  cycleNumber: number;
}

/** Creates the next demo cycle without changing its stable Match ID or current sequence. */
export class CycleTransitionService {
  constructor(private readonly prisma: PrismaClient) {}

  async transition(input: TransitionCycleInput): Promise<CycleTransitionResult> {
    if (input.firstInningsBattingTeamId === input.firstInningsBowlingTeamId) {
      throw new PersistenceError("VALIDATION", "Batting and bowling teams must differ.");
    }

    return this.prisma.$transaction(async (tx) => {
      // Cycle transitions begin with Match, so a second transition waits and re-checks state.
      const match = await this.lockMatch(tx, input.matchId);
      if (!match.isDemo) {
        throw new PersistenceError("CONFLICT", "Only the permanent demo match cycles automatically.");
      }
      if (match.status !== MatchStatus.LIVE) {
        throw new PersistenceError("CONFLICT", "Only a live demo match can transition cycles.");
      }
      if (![match.homeTeamId, match.awayTeamId].includes(input.firstInningsBattingTeamId)
        || ![match.homeTeamId, match.awayTeamId].includes(input.firstInningsBowlingTeamId)
        || (input.winnerTeamId !== undefined
          && ![match.homeTeamId, match.awayTeamId].includes(input.winnerTeamId))) {
        throw new PersistenceError("VALIDATION", "Cycle teams must belong to the match.");
      }

      const currentCycle = await tx.matchCycle.findUnique({
        where: {
          matchId_cycleNumber: {
            matchId: input.matchId,
            cycleNumber: match.currentCycleNumber,
          },
        },
        include: {
          innings: { where: { inningsNumber: 2 }, select: { status: true } },
        },
      });
      if (!currentCycle) {
        throw new PersistenceError("INTEGRITY", "Current match cycle is missing.");
      }
      if (currentCycle.status === MatchCycleStatus.COMPLETED) {
        throw new PersistenceError("CONFLICT", "The current cycle was already transitioned.");
      }
      if (currentCycle.innings[0]?.status !== InningsStatus.COMPLETED) {
        throw new PersistenceError("CONFLICT", "The second innings must complete first.");
      }

      const completedAt = new Date();
      const nextCycleNumber = match.currentCycleNumber + 1;
      await tx.matchCycle.update({
        where: { id: currentCycle.id },
        data: {
          status: MatchCycleStatus.COMPLETED,
          completedAt,
          winnerTeamId: input.winnerTeamId ?? null,
          resultText: input.resultText ?? null,
        },
      });
      const nextCycle = await tx.matchCycle.create({
        data: {
          matchId: input.matchId,
          cycleNumber: nextCycleNumber,
          status: MatchCycleStatus.LIVE,
          startedAt: completedAt,
        },
      });
      const firstInnings = await tx.innings.create({
        data: {
          cycleId: nextCycle.id,
          inningsNumber: 1,
          battingTeamId: input.firstInningsBattingTeamId,
          bowlingTeamId: input.firstInningsBowlingTeamId,
          status: InningsStatus.LIVE,
        },
      });
      await tx.match.update({
        where: { id: input.matchId },
        data: { currentCycleNumber: nextCycleNumber },
      });

      return {
        completedCycleId: currentCycle.id,
        nextCycleId: nextCycle.id,
        firstInningsId: firstInnings.id,
        cycleNumber: nextCycleNumber,
      };
    });
  }

  private async lockMatch(
    tx: Prisma.TransactionClient,
    matchId: string,
  ): Promise<{
    currentCycleNumber: number;
    homeTeamId: string;
    awayTeamId: string;
    isDemo: boolean;
    status: MatchStatus;
  }> {
    const rows = await tx.$queryRaw<{
      currentCycleNumber: number;
      homeTeamId: string;
      awayTeamId: string;
      isDemo: boolean;
      status: MatchStatus;
    }[]>`
      SELECT "currentCycleNumber", "homeTeamId", "awayTeamId", "isDemo", "status"
      FROM "Match"
      WHERE "id" = ${matchId}::uuid
      FOR UPDATE
    `;
    if (!rows[0]) throw new PersistenceError("NOT_FOUND", "Match not found.");
    return rows[0];
  }
}
