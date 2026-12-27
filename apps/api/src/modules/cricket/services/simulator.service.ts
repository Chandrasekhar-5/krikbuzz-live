import {
  ExtraType,
  InningsStatus,
  MatchOverStatus,
  type PrismaClient,
} from "../../../../generated/prisma/client.js";

import { CycleTransitionService } from "./cycle-transition.service.js";
import { DeliveryPersistenceService } from "./delivery-persistence.service.js";
import { reconstructStrikeStateFromLedger } from "../engine/innings-state-manager.js";

export interface SimulatorConfig {
  matchId: string;
  deliveryIntervalMs?: number;
  strikerTeamId: string;
  bowlerTeamId: string;
}

/**
 * Backend-owned demo simulator.
 *
 * Generates real persisted deliveries for the demo match using the existing
 * transactional DeliveryPersistenceService. Only one simulator instance may
 * own the lease for a match at a time. Broadcasts happen only after database
 * commit (via the outbox architecture inside persist()).
 *
 * Strike state (striker, non-striker, bowler) is treated as authoritative:
 * it is seeded from the locked Innings DB state on start and refreshed from
 * PersistedDelivery.nextStrikerId/nextNonStrikerId/nextLastOverBowlerId after
 * each successful commit. The simulator never updates in-memory state before
 * persistence succeeds.
 */
export class SimulatorService {
  private readonly prisma: PrismaClient;
  private readonly deliveries: DeliveryPersistenceService;
  private readonly cycleTransition: CycleTransitionService;
  private readonly config: SimulatorConfig;
  private readonly intervalMs: number;

  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private leaseId: string | null = null;

  private inningsNumber: 1 | 2 = 1;
  private overNumber = 1;
  private currentInningsId: string | null = null;
  private currentCycleNumber: number = 1;

  // In-memory cache of strike state, seeded from DB on start and refreshed
  // from PersistedDelivery after each successful commit. Never updated before
  // persistence succeeds.
  private currentStrikerId: string | null = null;
  private currentNonStrikerId: string | null = null;
  private currentBowlerId: string | null = null;

  constructor(
    prisma: PrismaClient,
    deliveries: DeliveryPersistenceService,
    cycleTransition: CycleTransitionService,
    config: SimulatorConfig,
  ) {
    this.prisma = prisma;
    this.deliveries = deliveries;
    this.cycleTransition = cycleTransition;
    this.config = config;
    this.intervalMs = config.deliveryIntervalMs ?? 2500;
  }

  /** Acquire the simulator lease and start generating deliveries. */
  async start(): Promise<void> {
    if (this.running) return;

    // Acquire a database-backed lease so only one simulator owns the match.
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30_000);
    const existing = await this.prisma.simulatorLease.findUnique({
      where: { matchId: this.config.matchId },
    });

    if (existing) {
      // Reuse existing lease if still valid; otherwise take over.
      if (existing.expiresAt > now) {
        throw new Error("Simulator lease already held by another worker.");
      }
      await this.prisma.simulatorLease.update({
        where: { matchId: this.config.matchId },
        data: { expiresAt, updatedAt: now },
      });
    } else {
      await this.prisma.simulatorLease.create({
        data: {
          matchId: this.config.matchId,
          ownerId: "simulator-1",
          expiresAt,
          updatedAt: now,
        },
      });
    }

    this.leaseId = this.config.matchId;
    this.running = true;

    // Seed strike state from persisted DB state on start (restart recovery).
    // seedStrikeStateFromDb sets running = false on failure (inconsistent history).
    await this.seedStrikeStateFromDb();

    if (!this.running) {
      // seedStrikeStateFromDb stopped the simulator; clean up lease and exit.
      await this.stop();
      return;
    }

    this.scheduleNextTick();
  }

  /** Schedule the next tick via setTimeout. */
  private scheduleNextTick(): void {
    if (!this.running) return;
    this.timer = setTimeout(() => this.tick(), this.intervalMs);
  }

  /** Stop the simulator and release the lease. */
  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.leaseId) {
      await this.prisma.simulatorLease.delete({
        where: { matchId: this.leaseId },
      }).catch(() => undefined);
      this.leaseId = null;
    }
  }

  /**
   * Seed in-memory strike state from persisted DB state on start.
   *
   * Reads the current Innings row to get currentStrikerId/currentNonStrikerId/
   * lastOverBowlerId. If strike state is null (fresh innings or legacy data
   * with random strike history), reconstructs from the delivery ledger using
   * reconstructStrikeStateFromLedger. If reconstruction fails, stops safely
   * and does not generate deliveries.
   */
  private async seedStrikeStateFromDb(): Promise<void> {
    // Find the current cycle for this match.
    const match = await this.prisma.match.findUnique({
      where: { id: this.config.matchId },
      select: { currentCycleNumber: true },
    });
    if (!match) {
      throw new Error(`Match ${this.config.matchId} not found.`);
    }

    // Find the current innings (innings 1 if live, otherwise check innings 2).
    let inningsNumber = 1;
    let innings = await this.prisma.innings.findFirst({
      where: {
        cycle: { matchId: this.config.matchId, cycleNumber: match.currentCycleNumber },
        inningsNumber: 1,
      },
      select: {
        id: true,
        inningsNumber: true,
        status: true,
        currentStrikerId: true,
        currentNonStrikerId: true,
        lastOverBowlerId: true,
        battingTeamId: true,
        bowlingTeamId: true,
      },
    });

    if (!innings || innings.status === InningsStatus.COMPLETED) {
      // Check if innings 2 exists and is live.
      innings = await this.prisma.innings.findFirst({
        where: {
          cycle: { matchId: this.config.matchId, cycleNumber: match.currentCycleNumber },
          inningsNumber: 2,
          status: InningsStatus.LIVE,
        },
        select: {
          id: true,
          inningsNumber: true,
          status: true,
          currentStrikerId: true,
          currentNonStrikerId: true,
          lastOverBowlerId: true,
          battingTeamId: true,
          bowlingTeamId: true,
        },
      });
      if (innings) {
        inningsNumber = 2;
      } else {
        // No live innings - nothing to simulate.
        this.running = false;
        return;
      }
    }

    this.inningsNumber = innings.inningsNumber as 1 | 2;
    this.currentInningsId = innings.id;
    this.currentCycleNumber = match.currentCycleNumber;

    // Find the current over number (OPEN over, or latest over if all completed).
    const currentOver = await this.prisma.matchOver.findFirst({
      where: {
        inningsId: innings.id,
        status: MatchOverStatus.OPEN,
      },
      orderBy: { overNumber: "desc" },
      select: { overNumber: true },
    });

    if (currentOver) {
      this.overNumber = currentOver.overNumber;
    } else {
      // No OPEN over - find the latest over to determine the next over number.
      const latestOver = await this.prisma.matchOver.findFirst({
        where: { inningsId: innings.id },
        orderBy: { overNumber: "desc" },
        select: { overNumber: true, status: true },
      });
      if (latestOver && latestOver.status === MatchOverStatus.COMPLETED) {
        this.overNumber = latestOver.overNumber + 1;
      } else {
        this.overNumber = 1;
      }
    }

    // Seed strike state from DB, or reconstruct from delivery ledger if null.
    try {
      if (innings.currentStrikerId && innings.currentNonStrikerId) {
        this.currentStrikerId = innings.currentStrikerId;
        this.currentNonStrikerId = innings.currentNonStrikerId;
        this.currentBowlerId = innings.lastOverBowlerId;
      } else {
        // Reconstruct from delivery ledger.
        const deliveries = await this.prisma.delivery.findMany({
          where: { inningsId: innings.id },
          orderBy: { seq: "asc" },
          select: {
            seq: true,
            overNumber: true,
            strikerId: true,
            nonStrikerId: true,
            batRuns: true,
            extraRuns: true,
            extraType: true,
            isWicket: true,
            wicketType: true,
            dismissedPlayerId: true,
            dismissedEnd: true,
          },
        });

        const squadPlayerIds = new Set(
          (
            await this.prisma.matchSquad.findMany({
              where: {
                matchId: this.config.matchId,
                isPlaying: true,
              },
              select: { playerId: true },
            })
          ).map((s) => s.playerId),
        );

        const reconstructed = reconstructStrikeStateFromLedger(
          deliveries as any,
          squadPlayerIds,
        );
        if (reconstructed) {
          this.currentStrikerId = reconstructed.strikerId;
          this.currentNonStrikerId = reconstructed.nonStrikerId;
        } else {
          // Genuinely fresh innings - initialize from batting order.
          await this.initializeStrikeStateFromSquad(innings.battingTeamId);
        }
      }
    } catch (error) {
      // Inconsistent history or DB error - stop safely, do not guess.
      console.error(
        `Simulator: cannot reconstruct strike state for match ${this.config.matchId}: ${error}`,
      );
      this.running = false;
      return;
    }

    // Select bowler for current over if not set.
    if (!this.currentBowlerId) {
      await this.selectBowlerForCurrentOver();
    }
  }

  /**
   * Initialize strike state from batting squad batting order (fresh innings).
   */
  private async initializeStrikeStateFromSquad(battingTeamId: string): Promise<void> {
    const squad = await this.prisma.matchSquad.findMany({
      where: {
        matchId: this.config.matchId,
        isPlaying: true,
        player: {
          teamId: battingTeamId,
        },
      },
      select: { playerId: true, battingOrder: true },
    });

    if (squad.length < 2) {
      console.error(
        `Simulator: insufficient players in batting team ${battingTeamId}.`,
      );
      this.running = false;
      return;
    }

    squad.sort((a, b) => (a.battingOrder ?? 0) - (b.battingOrder ?? 0));
    this.currentStrikerId = squad[0].playerId;
    this.currentNonStrikerId = squad[1].playerId;
  }

  /**
   * Select a bowler for the current over.
   *
   * If deliveries already exist in the current over, reuse that over's bowler.
   * Otherwise (new over), exclude lastOverBowlerId to prevent consecutive overs.
   */
  private async selectBowlerForCurrentOver(): Promise<void> {
    // We need the inningsId to check for deliveries in the current over.
    const innings = await this.prisma.innings.findFirst({
      where: {
        cycle: { matchId: this.config.matchId, cycleNumber: this.currentCycleNumber },
        inningsNumber: this.inningsNumber,
      },
      select: { id: true, bowlingTeamId: true },
    });
    if (!innings) return;

    const overDeliveries = await this.prisma.delivery.findMany({
      where: { inningsId: innings.id, overNumber: this.overNumber },
      select: { bowlerId: true },
      take: 1,
    });

    if (overDeliveries.length > 0) {
      // Reuse current over's bowler.
      this.currentBowlerId = overDeliveries[0].bowlerId;
      return;
    }

    // New over: select a bowler different from lastOverBowlerId.
    const bowlingPlayers = await this.prisma.player.findMany({
      where: { teamId: innings.bowlingTeamId },
    });

    if (bowlingPlayers.length === 0) {
      console.error(
        `Simulator: no bowlers in team ${innings.bowlingTeamId}.`,
      );
      this.running = false;
      return;
    }

    const eligible = this.currentBowlerId
      ? bowlingPlayers.filter((p) => p.id !== this.currentBowlerId)
      : bowlingPlayers;

    if (eligible.length === 0) {
      console.error(
        "Simulator: no eligible bowlers - consecutive-over constraint unsatisfiable.",
      );
      this.running = false;
      return;
    }

    // Deterministic selection: lowest index in array (database order).
    this.currentBowlerId = eligible[0].id;
  }

  private async tick(): Promise<void> {
    if (!this.running) return;

    try {
      // Pass cached strike state to persist. The persistence service validates
      // caller-supplied batter IDs against locked DB state and returns the
      // next strike state after commit.
      const result = await this.deliveries.persist({
        matchId: this.config.matchId,
        inningsNumber: this.inningsNumber,
        overNumber: this.overNumber,
        strikerId: this.currentStrikerId!,
        nonStrikerId: this.currentNonStrikerId!,
        bowlerId: this.currentBowlerId!,
        batRuns: this.nextBatRuns(),
        extraRuns: this.nextExtraRuns(),
        extraType: this.nextExtraType(),
        isWicket: this.nextIsWicket(),
      });

      // Only update in-memory state AFTER successful commit.
      this.currentStrikerId = result.nextStrikerId;
      this.currentNonStrikerId = result.nextNonStrikerId;
      this.currentBowlerId = result.nextLastOverBowlerId;

      if (result.overCompleted) {
        this.overNumber += 1;
        // Select a new bowler for the next over (no consecutive overs).
        await this.selectBowlerForCurrentOver();
      }

      if (result.inningsCompleted) {
        if (!this.currentInningsId) {
          this.running = false;
          return;
        }

        if (this.inningsNumber === 1) {
          // First innings completed: transition to second innings.
          // Teams reverse: innings 2 batting = innings 1 bowling, and vice versa.
          // Target = first-innings total + 1.
          const currentInnings = await this.prisma.innings.findUnique({
            where: { id: this.currentInningsId },
            select: { totalRuns: true, battingTeamId: true, bowlingTeamId: true },
          });
          if (!currentInnings) {
            this.running = false;
            return;
          }

          await this.cycleTransition.createSecondInnings({
            matchId: this.config.matchId,
            firstInningsBattingTeamId: currentInnings.bowlingTeamId!,
            firstInningsBowlingTeamId: currentInnings.battingTeamId!,
            targetRuns: currentInnings.totalRuns + 1,
          });

          // Seed strike state for innings 2 from DB.
          this.inningsNumber = 2 as 1 | 2;
          this.overNumber = 1;
          await this.seedStrikeStateFromDb();
        } else {
          // Second innings completed: finalize cycle and stop.
          const currentInnings = await this.prisma.innings.findUnique({
            where: { id: this.currentInningsId },
            select: { totalRuns: true, battingTeamId: true, bowlingTeamId: true },
          });

          const firstInnings = await this.prisma.innings.findFirst({
            where: {
              cycle: {
                matchId: this.config.matchId,
                cycleNumber: this.currentCycleNumber,
              },
              inningsNumber: 1,
            },
            select: { totalRuns: true },
          });

          const firstInningsRuns = firstInnings?.totalRuns ?? 0;
          const secondInningsRuns = currentInnings?.totalRuns ?? 0;
          let winnerTeamId: string | undefined;
          if (secondInningsRuns >= firstInningsRuns + 1) {
            // Chasing side (second-innings batting team) reached the target.
            winnerTeamId = currentInnings?.battingTeamId ?? undefined;
          } else if (secondInningsRuns === firstInningsRuns) {
            // Tie - transition without a winnerTeamId property.
            winnerTeamId = undefined;
          } else {
            // Defending side (first-innings batting team, bowling in second innings) wins.
            winnerTeamId = currentInnings?.bowlingTeamId ?? undefined;
          }

          await this.cycleTransition.transition({
            matchId: this.config.matchId,
            firstInningsBattingTeamId: currentInnings?.battingTeamId!,
            firstInningsBowlingTeamId: currentInnings?.bowlingTeamId!,
            ...(winnerTeamId !== undefined ? { winnerTeamId } : {}),
          });

          this.running = false;
          return;
        }
      }
    } catch (error: any) {
      // Do NOT update in-memory state on failure.
      if (error?.code === "CONFLICT" || error?.code === "INTEGRITY") {
        // Over completed or conflict - advance to next over and refresh state.
        this.overNumber += 1;
        // Refresh strike state from DB in case of stale cache.
        await this.refreshStrikeStateFromDb();
      } else {
        // Unexpected error - log and retry on next tick.
        console.error("Simulator tick error:", error);
      }
    }

    // Renew the lease on each tick.
    if (this.running && this.leaseId) {
      await this.prisma.simulatorLease.update({
        where: { matchId: this.leaseId },
        data: {
          expiresAt: new Date(Date.now() + 30_000),
          updatedAt: new Date(),
        },
      }).catch(() => undefined);
    }

    if (this.running) {
      this.timer = setTimeout(() => this.tick(), this.intervalMs);
    }
  }

  /**
   * Refresh strike state from DB after a conflict or stale cache.
   */
  private async refreshStrikeStateFromDb(): Promise<void> {
    const match = await this.prisma.match.findUnique({
      where: { id: this.config.matchId },
      select: { currentCycleNumber: true },
    });
    if (!match) {
      this.running = false;
      return;
    }

    const innings = await this.prisma.innings.findFirst({
      where: {
        cycle: { matchId: this.config.matchId, cycleNumber: match.currentCycleNumber },
        inningsNumber: this.inningsNumber,
      },
      select: {
        currentStrikerId: true,
        currentNonStrikerId: true,
        lastOverBowlerId: true,
      },
    });

    if (innings) {
      if (innings.currentStrikerId && innings.currentNonStrikerId) {
        this.currentStrikerId = innings.currentStrikerId;
        this.currentNonStrikerId = innings.currentNonStrikerId;
      }
      this.currentBowlerId = innings.lastOverBowlerId;
    }
  }

  // ---- Weighted outcome generator (configurable, not production claims) ----

  private readonly outcomes: Array<{
    batRuns: number;
    extraRuns: number;
    extraType: ExtraType;
    isWicket: boolean;
    weight: number;
  }> = [
    { batRuns: 0, extraRuns: 0, extraType: ExtraType.NONE, isWicket: false, weight: 30 }, // dot
    { batRuns: 1, extraRuns: 0, extraType: ExtraType.NONE, isWicket: false, weight: 25 }, // single
    { batRuns: 2, extraRuns: 0, extraType: ExtraType.NONE, isWicket: false, weight: 12 }, // two
    { batRuns: 3, extraRuns: 0, extraType: ExtraType.NONE, isWicket: false, weight: 2 },  // three
    { batRuns: 4, extraRuns: 0, extraType: ExtraType.NONE, isWicket: false, weight: 14 }, // four
    { batRuns: 6, extraRuns: 0, extraType: ExtraType.NONE, isWicket: false, weight: 7 },  // six
    { batRuns: 0, extraRuns: 1, extraType: ExtraType.WIDE, isWicket: false, weight: 4 },  // wide
    { batRuns: 0, extraRuns: 1, extraType: ExtraType.NO_BALL, isWicket: false, weight: 2 }, // no-ball
    { batRuns: 0, extraRuns: 1, extraType: ExtraType.BYE, isWicket: false, weight: 2 },   // bye
    { batRuns: 0, extraRuns: 0, extraType: ExtraType.NONE, isWicket: true, weight: 2 },   // wicket
  ];

  private weightedPick<T>(items: Array<T & { weight: number }>): T {
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    let random = Math.random() * total;
    for (const item of items) {
      random -= item.weight;
      if (random <= 0) return item;
    }
    return items[items.length - 1];
  }

  private nextBatRuns(): number {
    return this.weightedPick(this.outcomes).batRuns;
  }

  private nextExtraRuns(): number {
    return this.weightedPick(this.outcomes).extraRuns;
  }

  private nextExtraType(): ExtraType {
    return this.weightedPick(this.outcomes).extraType;
  }

  private nextIsWicket(): boolean {
    return this.weightedPick(this.outcomes).isWicket;
  }
}
