import {
  InningsStatus,
  MatchCycleStatus,
  MatchOverStatus,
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

export interface TransitionCycleResult {
  completedCycleId: string;
  nextCycleId: string;
  firstInningsId: string;
  cycleNumber: number;
}

export interface CreateSecondInningsInput {
  matchId: string;
  firstInningsBattingTeamId: string;
  firstInningsBowlingTeamId: string;
  targetRuns: number;
}

export interface CreateSecondInningsResult {
  inningsId: string;
  cycleNumber: number;
}

/** Creates the next demo cycle without changing its stable Match ID or current sequence. */
export class CycleTransitionService {
  constructor(private readonly prisma: PrismaClient) {}

  async transition(input: TransitionCycleInput): Promise<TransitionCycleResult> {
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

  /**
   * Create the second innings of the current cycle after first innings completion.
   * Reverses batting and bowling teams, sets target to first-innings total + 1,
   * and creates MatchOver rows for all overs.
   * Idempotent: returns the existing innings 2 if it already exists.
   */
  async createSecondInnings(input: CreateSecondInningsInput): Promise<CreateSecondInningsResult> {
    return this.prisma.$transaction(async (tx) => {
      const match = await this.lockMatch(tx, input.matchId);
      if (!match.isDemo) {
        throw new PersistenceError("CONFLICT", "Only the permanent demo match can create second innings.");
      }
      if (match.status !== MatchStatus.LIVE) {
        throw new PersistenceError("CONFLICT", "Only a live demo match can create second innings.");
      }

      if (
        ![match.homeTeamId, match.awayTeamId].includes(input.firstInningsBattingTeamId)
        || ![match.homeTeamId, match.awayTeamId].includes(input.firstInningsBowlingTeamId)
      ) {
        throw new PersistenceError("VALIDATION", "Cycle teams must belong to the match.");
      }
      if (input.firstInningsBattingTeamId === input.firstInningsBowlingTeamId) {
        throw new PersistenceError("VALIDATION", "Batting and bowling teams must differ.");
      }

      const currentCycle = await tx.matchCycle.findUnique({
        where: { matchId_cycleNumber: { matchId: input.matchId, cycleNumber: match.currentCycleNumber } },
      });
      if (!currentCycle) {
        throw new PersistenceError("INTEGRITY", "Current match cycle is missing.");
      }

      const innings1 = await tx.innings.findFirst({
        where: { cycleId: currentCycle.id, inningsNumber: 1 },
        select: { id: true, status: true, totalRuns: true },
      });
      if (!innings1 || innings1.status !== InningsStatus.COMPLETED) {
        throw new PersistenceError("CONFLICT", "First innings must be completed before creating second innings.");
      }

      // Idempotent: return existing innings 2 if already created.
      const existingInnings2 = await tx.innings.findFirst({
        where: { cycleId: currentCycle.id, inningsNumber: 2 },
        select: { id: true },
      });
      if (existingInnings2) {
        return { inningsId: existingInnings2.id, cycleNumber: match.currentCycleNumber };
      }

      const innings2 = await tx.innings.create({
        data: {
          cycleId: currentCycle.id,
          inningsNumber: 2,
          battingTeamId: input.firstInningsBattingTeamId,
          bowlingTeamId: input.firstInningsBowlingTeamId,
          targetRuns: input.targetRuns,
          status: InningsStatus.LIVE,
        },
      });

      // Create MatchOver rows for all overs of innings 2.
      for (let overNumber = 1; overNumber <= match.oversLimit; overNumber++) {
        await tx.matchOver.create({
          data: {
            inningsId: innings2.id,
            overNumber,
            status: MatchOverStatus.PENDING,
            totalRuns: 0,
            legalBalls: 0,
          },
        });
      }

      return { inningsId: innings2.id, cycleNumber: match.currentCycleNumber };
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
    oversLimit: number;
  }> {
    const rows = await tx.$queryRaw<{
      currentCycleNumber: number;
      homeTeamId: string;
      awayTeamId: string;
      isDemo: boolean;
      status: MatchStatus;
      oversLimit: number;
    }[]>`
      SELECT "currentCycleNumber", "homeTeamId", "awayTeamId", "isDemo", "status", "oversLimit"
      FROM "Match"
      WHERE "id" = ${matchId}::uuid
      FOR UPDATE
    `;
    if (!rows[0]) throw new PersistenceError("NOT_FOUND", "Match not found.");
    return rows[0];
  }
}
