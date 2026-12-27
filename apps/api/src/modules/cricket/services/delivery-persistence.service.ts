import {
  ExtraType,
  InningsStatus,
  MatchOverStatus,
  type Prisma,
  type PrismaClient,
} from "../../../../generated/prisma/client.js";

import { lockCurrentMatchOver, lockMatchForCurrentCycle } from "./match-locks.js";
import { PersistenceError } from "./persistence-errors.js";
import { computeStrikeAffectingRuns } from "../engine/strike-manager.js";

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
  nextStrikerId: string | null;
  nextNonStrikerId: string | null;
  nextLastOverBowlerId: string | null;
}

/**
 * Persists a server-validated delivery attempt. It intentionally derives
 * sequence, total runs, legality, legal-ball ordinal, cycle, innings, and over
 * identity from locked database state instead of accepting them from callers.
 *
 * Strike state (currentStrikerId, currentNonStrikerId, lastOverBowlerId) is
 * treated as authoritative: it is read from the locked Innings row, validated
 * against caller-supplied batter IDs, and updated atomically with the delivery.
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

      // ---- Strike state authority ----
      // DB state is authoritative. Validate caller-supplied batter IDs against it.
      let nextStrikerId = locked.currentStrikerId;
      let nextNonStrikerId = locked.currentNonStrikerId;

      // If strike state is uninitialized (fresh innings or legacy data),
      // initialize from the batting squad's batting order.
      if (nextStrikerId === null || nextNonStrikerId === null) {
        const squad = await tx.matchSquad.findMany({
          where: {
            matchId: locked.matchId,
            isPlaying: true,
            player: {
              teamId: locked.battingTeamId,
            },
          },
          select: { playerId: true, battingOrder: true },
        });
        if (squad.length < 2) {
          throw new PersistenceError(
            "VALIDATION",
            "Innings cannot start: batting team has fewer than 2 eligible players.",
          );
        }
        squad.sort((a, b) => (a.battingOrder ?? 0) - (b.battingOrder ?? 0));
        nextStrikerId = squad[0].playerId;
        nextNonStrikerId = squad[1].playerId;
      }

      // Reject stale or mismatched caller-supplied batter IDs.
      if (input.strikerId !== nextStrikerId || input.nonStrikerId !== nextNonStrikerId) {
        throw new PersistenceError(
          "VALIDATION",
          "Striker/non-striker do not match the innings strike state.",
        );
      }

      // ---- Bowler validation ----
      // Reuse the current over's bowler if deliveries exist; otherwise enforce
      // no consecutive overs by excluding lastOverBowlerId.
      const overDeliveries = await tx.delivery.findMany({
        where: { inningsId: locked.inningsId, overNumber: input.overNumber },
        select: { bowlerId: true },
        take: 1,
      });
      if (overDeliveries.length > 0) {
        if (input.bowlerId !== overDeliveries[0].bowlerId) {
          throw new PersistenceError(
            "VALIDATION",
            "Bowler does not match the current over's bowler.",
          );
        }
      } else if (
        locked.lastOverBowlerId !== null &&
        input.bowlerId === locked.lastOverBowlerId
      ) {
        throw new PersistenceError(
          "VALIDATION",
          "The same bowler cannot bowl consecutive overs.",
        );
      }

      // ---- Delivery outcome computation ----
      const isLegal = input.extraType !== ExtraType.WIDE && input.extraType !== ExtraType.NO_BALL;
      const legalBallNumber = isLegal ? locked.overLegalBalls + 1 : null;
      const totalRuns = input.batRuns + input.extraRuns;
      const nextOverRuns = locked.overTotalRuns + totalRuns;
      const nextOverLegalBalls = locked.overLegalBalls + Number(isLegal);
      const nextInningsRuns = locked.inningsTotalRuns + totalRuns;
      const nextInningsWickets = locked.inningsWickets + Number(input.isWicket === true);
      const nextInningsLegalBalls = locked.inningsLegalBalls + Number(isLegal);

      const isWicket = input.isWicket === true;
      const strikeAffectingRuns = computeStrikeAffectingRuns(
        input.batRuns,
        input.extraRuns,
        input.extraType,
      );

      // ---- Strike rotation (applied exactly once) ----
      if (!isWicket) {
        // Non-wicket: rotate on odd completed runs.
        if (strikeAffectingRuns % 2 !== 0) {
          [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
        }
      } else {
        // Wicket: validate dismissed player is at one of the two ends.
        const dismissedId = input.dismissedPlayerId;
        if (!dismissedId) {
          throw new PersistenceError("VALIDATION", "Wicket without dismissed player.");
        }
        if (dismissedId !== nextStrikerId && dismissedId !== nextNonStrikerId) {
          throw new PersistenceError(
            "VALIDATION",
            "Dismissed player is not at either end.",
          );
        }

        // RUN_OUT: rotate on odd runs BEFORE validating dismissedEnd.
        // Non-run-out wickets: no pre-dismissal rotation (spec carve-out).
        if (input.wicketType === "RUN_OUT" && strikeAffectingRuns % 2 !== 0) {
          [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
        }

        // Validate dismissedEnd against post-rotation positions.
        if (input.dismissedEnd) {
          const dismissedAtStriker = dismissedId === nextStrikerId;
          const dismissedAtNonStriker = dismissedId === nextNonStrikerId;
          if (input.dismissedEnd === "STRIKER" && !dismissedAtStriker) {
            throw new PersistenceError(
              "VALIDATION",
              "Run-out dismissedEnd does not match the striker's end.",
            );
          }
          if (input.dismissedEnd === "NON_STRIKER" && !dismissedAtNonStriker) {
            throw new PersistenceError(
              "VALIDATION",
              "Run-out dismissedEnd does not match the non-striker's end.",
            );
          }
        }

        // Wicket replacement: replacement comes to the dismissed batter's end;
        // surviving batter stays. Select from the playing squad, excluding
        // dismissed batters and batters currently at the crease.
        const dismissedEnd = dismissedId === nextStrikerId ? "STRIKER" : "NON_STRIKER";
        const replacementId = await this.selectReplacementBatter(
          tx,
          locked.inningsId,
          locked.matchId,
          locked.battingTeamId,
          dismissedId,
          [nextStrikerId, nextNonStrikerId],
        );

        if (replacementId === null) {
          // No eligible replacement: innings is complete (all out).
          // The innings terminal state prevents further deliveries.
        } else if (dismissedEnd === "STRIKER") {
          nextStrikerId = replacementId;
        } else {
          nextNonStrikerId = replacementId;
        }
      }

      // ---- Over and innings completion ----
      const inningsCompleted =
        nextInningsLegalBalls >= locked.oversLimit * 6
        || nextInningsWickets >= 10
        || (locked.inningsNumber === 2
          && locked.targetRuns !== null
          && nextInningsRuns >= locked.targetRuns);

      const overCompletedGenuinely = nextOverLegalBalls === 6;
      const overCompleted = overCompletedGenuinely || inningsCompleted;

      // End-of-over strike swap only after a genuine six-legal-ball over,
      // and only if the innings is not already complete.
      if (overCompletedGenuinely && !inningsCompleted) {
        [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
      }

      // lastOverBowlerId updated only on genuine over completion.
      const nextLastOverBowlerId = overCompletedGenuinely
        ? input.bowlerId
        : locked.lastOverBowlerId;

      const now = new Date();

      // ---- Sequence allocation ----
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

      // ---- Persist delivery ----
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
          isWicket,
          wicketType: input.wicketType ?? null,
          dismissedPlayerId: input.dismissedPlayerId ?? null,
          dismissedEnd: input.dismissedEnd ?? null,
        },
      });

      // ---- Update MatchOver ----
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

      // Emit over.completed only when an over transitions to COMPLETED.
      // (locked.overStatus is known non-COMPLETED here due to the early throw above.)
      if (overCompleted) {
        await tx.outboxEvent.create({
          data: {
            matchId: input.matchId,
            eventType: "over.completed",
            aggregateId: locked.overId,
            payload: {
              matchId: input.matchId,
              matchOverId: locked.overId,
            },
          },
        });
      }

      // ---- Update Innings with strike state ----
      await tx.innings.update({
        where: { id: locked.inningsId },
        data: {
          totalRuns: nextInningsRuns,
          wickets: nextInningsWickets,
          legalBalls: nextInningsLegalBalls,
          status: inningsCompleted ? InningsStatus.COMPLETED : InningsStatus.LIVE,
          completedAt: inningsCompleted ? now : null,
          currentStrikerId: nextStrikerId,
          currentNonStrikerId: nextNonStrikerId,
          lastOverBowlerId: nextLastOverBowlerId,
        },
      });

      // ---- Outbox event ----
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
        nextStrikerId,
        nextNonStrikerId,
        nextLastOverBowlerId,
      };
    });
  }

  /**
   * Select a replacement batter from the playing squad, excluding dismissed
   * batters and batters currently at the crease. Returns null if no eligible
   * replacement exists (all out).
   */
  private async selectReplacementBatter(
    tx: Prisma.TransactionClient,
    inningsId: string,
    matchId: string,
    battingTeamId: string,
    dismissedPlayerId: string,
    atCreaseIds: string[],
  ): Promise<string | null> {
    // Get all dismissed batter IDs from the delivery ledger for this innings.
    const dismissedDeliveries = await tx.delivery.findMany({
      where: {
        inningsId,
        isWicket: true,
      },
      select: { dismissedPlayerId: true },
    });
    const dismissedIds = new Set(
      dismissedDeliveries.map((d) => d.dismissedPlayerId).filter((id): id is string => id !== null),
    );

    // Get player IDs on the batting team.
    const teamPlayers = await tx.player.findMany({
      where: { teamId: battingTeamId },
      select: { id: true },
    });
    const teamPlayerIds = new Set(teamPlayers.map((p) => p.id));

    // Get eligible squad members: on the batting team, playing, not dismissed,
    // not at the crease. Sort by batting order for deterministic selection.
    const squad = await tx.matchSquad.findMany({
      where: {
        matchId,
        isPlaying: true,
      },
      select: { playerId: true, battingOrder: true },
    });

    const eligible = squad
      .filter((s) => teamPlayerIds.has(s.playerId))
      .filter((s) => !dismissedIds.has(s.playerId))
      .filter((s) => !atCreaseIds.includes(s.playerId))
      .sort((a, b) => (a.battingOrder ?? 0) - (b.battingOrder ?? 0));

    return eligible.length > 0 ? eligible[0].playerId : null;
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
