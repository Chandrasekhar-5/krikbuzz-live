import {
  ExtraType,
  type PrismaClient,
} from "../../../../generated/prisma/client.js";

import { DeliveryPersistenceService } from "./delivery-persistence.service.js";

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
 */
export class SimulatorService {
  private readonly prisma: PrismaClient;
  private readonly deliveries: DeliveryPersistenceService;
  private readonly config: SimulatorConfig;
  private readonly intervalMs: number;

  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private leaseId: string | null = null;

  private inningsNumber: 1 | 2 = 1;
  private overNumber = 1;

  constructor(
    prisma: PrismaClient,
    deliveries: DeliveryPersistenceService,
    config: SimulatorConfig,
  ) {
    this.prisma = prisma;
    this.deliveries = deliveries;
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

  private async tick(): Promise<void> {
    if (!this.running) return;

    try {
      // Resolve player IDs from teams on each tick so the simulator uses
      // players from the correct batting and bowling teams.
      const battingPlayers = await this.prisma.player.findMany({
        where: { teamId: this.config.strikerTeamId },
      });
      const bowlingPlayers = await this.prisma.player.findMany({
        where: { teamId: this.config.bowlerTeamId },
      });

      if (battingPlayers.length < 2 || bowlingPlayers.length === 0) {
        console.error("Simulator: insufficient players in teams.");
        this.scheduleNextTick();
        return;
      }

      const striker = battingPlayers[Math.floor(Math.random() * battingPlayers.length)];
      const nonStriker = battingPlayers.find(p => p.id !== striker.id) || battingPlayers[0];
      const bowler = bowlingPlayers[Math.floor(Math.random() * bowlingPlayers.length)];

      const result = await this.deliveries.persist({
        matchId: this.config.matchId,
        inningsNumber: this.inningsNumber,
        overNumber: this.overNumber,
        strikerId: striker.id,
        nonStrikerId: nonStriker.id,
        bowlerId: bowler.id,
        batRuns: this.nextBatRuns(),
        extraRuns: this.nextExtraRuns(),
        extraType: this.nextExtraType(),
        isWicket: this.nextIsWicket(),
      });

      if (result.overCompleted) {
        this.overNumber += 1;
      }
      if (result.inningsCompleted) {
        // Move to second innings, or stop if already in second innings.
        if (this.inningsNumber === 1) {
          this.inningsNumber = 2;
          this.overNumber = 1;
        } else {
          this.running = false;
          return;
        }
      }
    } catch (error: any) {
      // Over completed or conflict - advance to next over.
      if (error?.code === "CONFLICT" || error?.code === "INTEGRITY") {
        this.overNumber += 1;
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
