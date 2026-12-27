import type { Prisma, PrismaClient } from "../../../../generated/prisma/client.js";

import { PredictionSettlementService } from "./prediction.service.js";

export interface OutboxProcessorConfig {
  pollIntervalMs?: number;
  batchSize?: number;
  onLeaderboardUpdated?: (update: {
    matchId: string;
    matchOverId: string;
    actualRuns: number;
    actualBucket: string;
    settledPredictions: number;
  }) => void;
}

export interface OutboxEventRow {
  id: string;
  matchId: string;
  eventType: string;
  aggregateId: string;
  payload: unknown;
}

/**
 * Reliable outbox event processor.
 *
 * Polls unpublished OutboxEvent rows (publishedAt IS NULL), claims them
 * atomically with FOR UPDATE SKIP LOCKED inside a single database transaction
 * so the row locks are held for the entire duration of processing, dispatches
 * supported event types through explicit handlers, and marks each event
 * published only after successful processing. The claim, processing, and
 * publish-marking all commit or roll back together.
 *
 * Supported event types:
 * - "over.completed": calls PredictionSettlementService.settle() to settle
 *   predictions for the completed over, then marks the event published.
 * - "leaderboard.updated": acknowledges the event only. Settlement already
 *   committed its data (PredictionSettlement records and flipped predictions)
 *   and emitted this event inside the same transaction. This handler must NOT
 *   call settle() again; it merely marks the event published so it is not
 *   retried indefinitely.
 *
 * Failed events are retried: attemptCount and lastAttemptAt are incremented,
 * lastError is stored, and the event remains unpublished for the next poll
 * cycle. Failed events are never permanently discarded.
 *
 * NOTE: The OutboxEvent schema has no nextAttemptAt column, so a true
 * bounded time-based backoff is not possible without a schema change. Failed
 * events are retried on every polling interval instead.
 */
export class OutboxProcessor {
  private readonly prisma: PrismaClient;
  private readonly settlements: PredictionSettlementService;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;

  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private processing = false;
  private readonly config: OutboxProcessorConfig;

  constructor(
    prisma: PrismaClient,
    settlements: PredictionSettlementService,
    config: OutboxProcessorConfig = {},
  ) {
    this.prisma = prisma;
    this.settlements = settlements;
    this.config = config;
    this.pollIntervalMs = config.pollIntervalMs ?? 5_000;
    this.batchSize = config.batchSize ?? 25;
  }

  /** Start polling for unpublished outbox events. No-op if already running. */
  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.scheduleNextTick();
  }

  /** Stop polling and wait for any in-flight processing cycle to finish. */
  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    while (this.processing) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  private scheduleNextTick(): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      void this.processCycle().catch((error: unknown) => {
        console.error("Outbox processor cycle failed.", error);
      });
    }, this.pollIntervalMs);
  }

  private async processCycle(): Promise<void> {
    if (!this.running) return;
    if (this.processing) {
      // A previous cycle is still in flight; skip this tick.
      this.scheduleNextTick();
      return;
    }
    this.processing = true;
    try {
      await this.processBatch();
    } finally {
      this.processing = false;
      if (this.running) {
        this.scheduleNextTick();
      }
    }
  }

  /**
   * Claim a batch of unpublished events and process each one inside a single
   * transaction. FOR UPDATE SKIP LOCKED row locks are held until the
   * transaction commits, so another worker cannot claim the same event while
   * this worker is settling it.
   *
   * Leaderboard broadcast callbacks are invoked only after the transaction
   * commits successfully, so a broadcast failure never undoes committed
   * settlement.
   */
  private async processBatch(): Promise<void> {
    const leaderboardUpdates: Array<{
      matchId: string;
      matchOverId: string;
      actualRuns: number;
      actualBucket: string;
      settledPredictions: number;
    }> = [];

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const claimed = (await tx.$queryRaw<OutboxEventRow[]>`
        SELECT "id", "matchId", "eventType", "aggregateId", "payload"
        FROM "OutboxEvent"
        WHERE "publishedAt" IS NULL
        ORDER BY "createdAt" ASC
        LIMIT ${this.batchSize}
        FOR UPDATE SKIP LOCKED
      `) ?? [];

      if (claimed.length === 0) return;

      for (const event of claimed) {
        if (!this.running) break;
        await this.processEventInTx(tx, event, leaderboardUpdates);
      }
    });

    // Invoke broadcast callbacks only after the transaction commits.
    // Broadcast failures are logged but never undo committed settlement.
    for (const update of leaderboardUpdates) {
      if (!this.running) break;
      try {
        this.config.onLeaderboardUpdated?.(update);
      } catch (error) {
        console.error(
          "Leaderboard broadcast callback failed:",
          error instanceof Error ? error.message : error,
        );
      }
    }
  }

  /**
   * Dispatch a single claimed event and mark it published on success, all
   * within the caller's transaction. On failure, retry metadata is updated
   * within the same transaction and rolled back together with the claim if
   * the surrounding transaction aborts.
   *
   * Collected leaderboard.updated updates are broadcast after the transaction
   * commits, never from inside it.
   */
  private async processEventInTx(
    tx: Prisma.TransactionClient,
    event: OutboxEventRow,
    leaderboardUpdates: Array<{
      matchId: string;
      matchOverId: string;
      actualRuns: number;
      actualBucket: string;
      settledPredictions: number;
    }>,
  ): Promise<void> {
    const payload = event.payload as {
      matchOverId?: string;
      actualRuns?: number;
      actualBucket?: string;
      settledPredictions?: number;
    } | null;

    try {
      switch (event.eventType) {
        case "over.completed": {
          if (!payload?.matchOverId) {
            throw new Error("over.completed event missing matchOverId in payload.");
          }
          await this.settlements.settle(
            {
              matchId: event.matchId,
              matchOverId: payload.matchOverId,
            },
            tx,
          );
          // Settlement creates a leaderboard.updated OutboxEvent in the same
          // transaction. That event will be claimed and processed in a
          // subsequent polling cycle, which is responsible for broadcasting.
          // Do NOT broadcast directly here to avoid duplicate notifications.
          break;
        }
        case "leaderboard.updated": {
          // Settlement already committed its data (PredictionSettlement
          // records and flipped predictions) and emitted this event inside
          // the same transaction. Acknowledge only; do NOT call settle()
          // again. Collect the update for post-commit broadcast.
          if (payload?.matchOverId !== undefined) {
            leaderboardUpdates.push({
              matchId: event.matchId,
              matchOverId: payload.matchOverId,
              actualRuns: payload.actualRuns ?? 0,
              actualBucket: payload.actualBucket ?? "",
              settledPredictions: payload.settledPredictions ?? 0,
            });
          }
          break;
        }
        default: {
          // Unsupported event types are not processed as successful.
          throw new Error(`Unsupported outbox event type: ${event.eventType}`);
        }
      }

      // Mark published only after successful processing, within the same tx.
      await tx.$executeRaw`
        UPDATE "OutboxEvent"
        SET "publishedAt" = NOW()
        WHERE "id" = ${event.id}::uuid
          AND "publishedAt" IS NULL
      `;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await tx.$executeRaw`
        UPDATE "OutboxEvent"
        SET "attemptCount" = "attemptCount" + 1,
            "lastAttemptAt" = NOW(),
            "lastError" = ${message}
        WHERE "id" = ${event.id}::uuid
      `;
    }
  }
}
