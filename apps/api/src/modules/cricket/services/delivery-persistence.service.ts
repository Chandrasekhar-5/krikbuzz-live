import {
  ExtraType,
  InningsStatus,
  MatchOverStatus,
  type Prisma,
  type PrismaClient,
} from "../../../../generated/prisma/client.js";

import { lockCurrentMatchOver, lockMatchForCurrentCycle } from "./match-locks.js";
import { PersistenceError } from "./persistence-errors.js";

export interface PersistDeliveryInput {
  matchId: string;
  inningsNumber: 1 | 2;
  overNumber: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batRuns: number;
  extraRuns: number;
  extraType: ExtraType;
  isWicket?: boolean;
  wicketType?: string;
  dismissedPlayerId?: string;
  dismissedEnd?: string;
}

export interface PersistedDelivery {
  deliveryId: string;
  sequence: bigint;
  overCompleted: boolean;
  inningsCompleted: boolean;
}

/**
 * Persists a server-validated delivery attempt. It intentionally derives
 * sequence, total runs, legality, legal-ball ordinal, cycle, innings, and over
 * identity from locked database state instead of accepting them from callers.
 */
export class DeliveryPersistenceService {
  constructor(private readonly prisma: PrismaClient) {}

  async persist(input: PersistDeliveryInput): Promise<PersistedDelivery> {
    this.validateInput(input);

    return this.prisma.$transaction(async (tx) => {
      // Global lock order: MatchOver -> Innings -> Match.
      const locked = await lockCurrentMatchOver(
        tx,
        input.matchId,
        input.inningsNumber,
        input.overNumber,
      );

      if (locked.overStatus === MatchOverStatus.COMPLETED) {
        throw new PersistenceError("CONFLICT", "The over is already completed.");
      }
      if (locked.inningsStatus !== InningsStatus.LIVE) {
        throw new PersistenceError("CONFLICT", "The innings is not live.");
      }
      if (locked.overLegalBalls >= 6) {
        throw new PersistenceError("INTEGRITY", "A completed over is marked open.");
      }

      // Lock the innings explicitly before updating its cached aggregates.
      const inningsRows = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Innings" WHERE "id" = ${locked.inningsId}::uuid FOR UPDATE
      `;
      if (!inningsRows[0]) {
        throw new PersistenceError("INTEGRITY", "Locked innings disappeared.");
      }

      await lockMatchForCurrentCycle(tx, input.matchId, locked.currentCycleNumber);
      await this.assertParticipants(tx, input, locked);

      const isLegal = input.extraType !== ExtraType.WIDE && input.extraType !== ExtraType.NO_BALL;
      const legalBallNumber = isLegal ? locked.overLegalBalls + 1 : null;
      const totalRuns = input.batRuns + input.extraRuns;
      const nextOverRuns = locked.overTotalRuns + totalRuns;
      const nextOverLegalBalls = locked.overLegalBalls + Number(isLegal);
      const nextInningsRuns = locked.inningsTotalRuns + totalRuns;
      const nextInningsWickets = locked.inningsWickets + Number(input.isWicket === true);
      const nextInningsLegalBalls = locked.inningsLegalBalls + Number(isLegal);
      const inningsCompleted =
        nextInningsLegalBalls >= locked.oversLimit * 6
        || nextInningsWickets >= 10
        || (locked.inningsNumber === 2
          && locked.targetRuns !== null
          && nextInningsRuns >= locked.targetRuns);
      const overCompleted = nextOverLegalBalls === 6 || inningsCompleted;
      const now = new Date();

      // This guarded UPDATE atomically allocates a per-match sequence and locks Match.
      const sequences = await tx.$queryRaw<{ currentSeq: bigint }[]>`
        UPDATE "Match"
        SET "currentSeq" = "currentSeq" + 1
        WHERE "id" = ${input.matchId}::uuid
          AND "currentCycleNumber" = ${locked.currentCycleNumber}
        RETURNING "currentSeq"
      `;
      const sequence = sequences[0]?.currentSeq;
      if (sequence === undefined) {
        throw new PersistenceError("CONFLICT", "The active match cycle changed.");
      }

      const delivery = await tx.delivery.create({
        data: {
          matchId: input.matchId,
          inningsId: locked.inningsId,
          overId: locked.overId,
          seq: sequence,
          overNumber: locked.overNumber,
          legalBallNumber,
          strikerId: input.strikerId,
          nonStrikerId: input.nonStrikerId,
          bowlerId: input.bowlerId,
          batRuns: input.batRuns,
          extraRuns: input.extraRuns,
          extraType: input.extraType,
          totalRuns,
          isLegal,
          isWicket: input.isWicket ?? false,
          wicketType: input.wicketType ?? null,
          dismissedPlayerId: input.dismissedPlayerId ?? null,
          dismissedEnd: input.dismissedEnd ?? null,
        },
      });

      await tx.matchOver.update({
        where: { id: locked.overId },
        data: {
          status: overCompleted ? MatchOverStatus.COMPLETED : MatchOverStatus.OPEN,
          totalRuns: nextOverRuns,
          legalBalls: nextOverLegalBalls,
          startedAt: locked.overStartedAt ?? now,
          completedAt: overCompleted ? now : null,
        },
      });

      await tx.innings.update({
        where: { id: locked.inningsId },
        data: {
          totalRuns: nextInningsRuns,
          wickets: nextInningsWickets,
          legalBalls: nextInningsLegalBalls,
          status: inningsCompleted ? InningsStatus.COMPLETED : InningsStatus.LIVE,
          completedAt: inningsCompleted ? now : null,
        },
      });

      await tx.outboxEvent.create({
        data: {
          matchId: input.matchId,
          eventType: "delivery.committed",
          aggregateId: delivery.id,
          payload: {
            deliveryId: delivery.id,
            sequence: sequence.toString(),
            cycleNumber: locked.currentCycleNumber,
            inningsNumber: locked.inningsNumber,
            overNumber: locked.overNumber,
          },
        },
      });

      return {
        deliveryId: delivery.id,
        sequence,
        overCompleted,
        inningsCompleted,
      };
    });
  }

  private validateInput(input: PersistDeliveryInput): void {
    if (!Number.isInteger(input.overNumber) || input.overNumber < 1) {
      throw new PersistenceError("VALIDATION", "Over number must be one-based.");
    }
    if (!Number.isInteger(input.batRuns) || !Number.isInteger(input.extraRuns)
      || input.batRuns < 0 || input.extraRuns < 0) {
      throw new PersistenceError("VALIDATION", "Run values must be non-negative integers.");
    }
    if (input.strikerId === input.nonStrikerId) {
      throw new PersistenceError("VALIDATION", "Striker and non-striker must differ.");
    }
    if (input.extraType === ExtraType.NONE && input.extraRuns !== 0) {
      throw new PersistenceError("VALIDATION", "Extra runs require an extra type.");
    }
    if ((input.extraType === ExtraType.WIDE || input.extraType === ExtraType.NO_BALL)
      && input.extraRuns < 1) {
      throw new PersistenceError("VALIDATION", "Wides and no-balls include at least one extra run.");
    }
    if ((input.extraType === ExtraType.WIDE
      || input.extraType === ExtraType.BYE
      || input.extraType === ExtraType.LEG_BYE)
      && input.batRuns !== 0) {
      throw new PersistenceError("VALIDATION", "This extra type cannot credit batter runs.");
    }
    const wicket = input.isWicket === true;
    if (wicket && (!input.wicketType || !input.dismissedPlayerId)) {
      throw new PersistenceError("VALIDATION", "Wickets require a type and dismissed player.");
    }
    if (!wicket && [input.wicketType, input.dismissedPlayerId, input.dismissedEnd]
      .some((value) => value !== undefined)) {
      throw new PersistenceError("VALIDATION", "Non-wicket deliveries cannot have dismissal metadata.");
    }
    const wicketTypes = ["BOWLED", "CAUGHT", "LBW", "RUN_OUT", "STUMPED", "HIT_WICKET"];
    if (wicket && !wicketTypes.includes(input.wicketType!)) {
      throw new PersistenceError("VALIDATION", "Unsupported wicket type.");
    }
    if (input.wicketType === "RUN_OUT"
      && input.dismissedEnd !== "STRIKER"
      && input.dismissedEnd !== "NON_STRIKER") {
      throw new PersistenceError("VALIDATION", "A run-out requires the dismissed end.");
    }
    if (wicket && input.wicketType !== "RUN_OUT" && input.dismissedEnd !== undefined) {
      throw new PersistenceError("VALIDATION", "Only run-outs carry a dismissed end.");
    }
    if (wicket && input.dismissedPlayerId !== input.strikerId
      && input.dismissedPlayerId !== input.nonStrikerId) {
      throw new PersistenceError("VALIDATION", "Only a current batter can be dismissed.");
    }
    if (input.extraType === ExtraType.NO_BALL
      && input.wicketType !== undefined
      && ["BOWLED", "CAUGHT", "LBW", "STUMPED", "HIT_WICKET"].includes(input.wicketType)) {
      throw new PersistenceError("VALIDATION", "A no-ball cannot have this dismissal type.");
    }
  }

  private async assertParticipants(
    tx: Prisma.TransactionClient,
    input: PersistDeliveryInput,
    locked: Awaited<ReturnType<typeof lockCurrentMatchOver>>,
  ): Promise<void> {
    const playerIds = [input.strikerId, input.nonStrikerId, input.bowlerId];
    if (input.dismissedPlayerId) playerIds.push(input.dismissedPlayerId);
    const uniqueIds = [...new Set(playerIds)];
    const players = await tx.player.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, teamId: true },
    });
    const teamByPlayerId = new Map(players.map((player) => [player.id, player.teamId]));

    if (players.length !== uniqueIds.length
      || teamByPlayerId.get(input.strikerId) !== locked.battingTeamId
      || teamByPlayerId.get(input.nonStrikerId) !== locked.battingTeamId
      || teamByPlayerId.get(input.bowlerId) !== locked.bowlingTeamId
      || (input.dismissedPlayerId
        && teamByPlayerId.get(input.dismissedPlayerId) !== locked.battingTeamId)) {
      throw new PersistenceError("VALIDATION", "Delivery participants do not match the innings teams.");
    }

    const squadEntries = await tx.matchSquad.findMany({
      where: { matchId: locked.matchId, playerId: { in: uniqueIds }, isPlaying: true },
      select: { playerId: true },
    });
    if (squadEntries.length !== uniqueIds.length) {
      throw new PersistenceError("VALIDATION", "Delivery participants must be in the playing squad.");
    }
  }
}
