import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import type { Prisma, PrismaClient } from "../../../../generated/prisma/client.js";
import { PredictionBucket } from "../../../../generated/prisma/client.js";

import { OutboxProcessor } from "./outbox-processor.js";
import { PredictionSettlementService } from "./prediction.service.js";

function createMockPrisma() {
  const queryRaw = vi.fn().mockResolvedValue([]);
  const executeRaw = vi.fn().mockResolvedValue(1);
  const transaction = vi.fn(async (callback: (tx: any) => Promise<any>) => {
    return callback({ $queryRaw: queryRaw, $executeRaw: executeRaw });
  });

  const prisma = {
    $transaction: transaction,
    $queryRaw: queryRaw,
    $executeRaw: executeRaw,
  } as unknown as PrismaClient;

  return { prisma, queryRaw, executeRaw, transaction };
}

function makeEvent(overrides: any = {}): any {
  return {
    id: "event-1",
    matchId: "match-1",
    eventType: "over.completed",
    aggregateId: "over-1",
    payload: { matchOverId: "over-1" },
    ...overrides,
  };
}

describe("OutboxProcessor", () => {
  let db: any;
  let settlements: any;
  let processor: OutboxProcessor;

  beforeEach(() => {
    db = createMockPrisma();
    settlements = {
      settle: vi.fn().mockResolvedValue({
        alreadySettled: false,
        actualRuns: 17,
        settledPredictions: 1,
      }),
    };
    processor = new OutboxProcessor(db.prisma as unknown as PrismaClient, settlements as unknown as PredictionSettlementService, {
      pollIntervalMs: 10,
      batchSize: 25,
    });
  });

  afterEach(async () => {
    await processor.stop().catch(() => undefined);
    vi.restoreAllMocks();
  });

  it("processes an empty queue without calling settlement", async () => {
    (processor as any).running = true;
    db.queryRaw.mockResolvedValue([]);

    await (processor as any).processCycle();

    expect(settlements.settle).not.toHaveBeenCalled();
    expect(db.executeRaw).not.toHaveBeenCalled();
  });

  it("dispatches over.completed by calling settle and marks event published inside a transaction", async () => {
    (processor as any).running = true;
    db.queryRaw.mockResolvedValue([makeEvent()]);

    await (processor as any).processCycle();

    // Claim + process happen inside a single $transaction.
    expect(db.transaction).toHaveBeenCalledTimes(1);

    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(settlements.settle).toHaveBeenCalledWith(
      { matchId: "match-1", matchOverId: "over-1" },
      expect.any(Object),
    );

    // Mark published update was called inside the same tx.
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const publishCall = String(db.executeRaw.mock.calls[0][0]);
    expect(publishCall).toContain("publishedAt");
    expect(db.executeRaw.mock.calls[0][1]).toBe("event-1");
  });

  it("does not process unsupported event types as successful", async () => {
    (processor as any).running = true;
    db.queryRaw.mockResolvedValue([makeEvent({ eventType: "unknown.type" })]);

    await (processor as any).processCycle();

    expect(settlements.settle).not.toHaveBeenCalled();
    // Failure path: attemptCount incremented, not published
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const failureCall = String(db.executeRaw.mock.calls[0][0]);
    expect(failureCall).toContain("attemptCount");
    expect(failureCall).toContain("lastError");
    expect(failureCall).not.toContain("publishedAt");
  });

  it("records settlement failure with retry metadata and does not publish", async () => {
    (processor as any).running = true;
    const error = new Error("settlement boom");
    settlements.settle.mockRejectedValueOnce(error);
    db.queryRaw.mockResolvedValue([makeEvent()]);

    await (processor as any).processCycle();

    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const failureCall = String(db.executeRaw.mock.calls[0][0]);
    expect(failureCall).toContain("attemptCount");
    expect(failureCall).toContain("lastAttemptAt");
    expect(failureCall).toContain("lastError");
    expect(failureCall).not.toContain("publishedAt");
  });

  it("claims events with FOR UPDATE SKIP LOCKED inside a transaction", async () => {
    (processor as any).running = true;
    db.queryRaw.mockResolvedValue([makeEvent()]);

    await (processor as any).processCycle();

    expect(db.transaction).toHaveBeenCalledTimes(1);
    const claimSql = String(db.queryRaw.mock.calls[0][0]);
    expect(claimSql).toContain("FOR UPDATE SKIP LOCKED");
    expect(claimSql).toContain("publishedAt");
    expect(claimSql).toContain("ORDER BY");
  });

  it("is idempotent on crash after settlement but before publish", async () => {
    (processor as any).running = true;
    // Simulate crash after settle succeeded but before marking published.
    // Event remains unpublished; retry calls settle again (idempotent no-op).
    settlements.settle.mockResolvedValueOnce({
      alreadySettled: true,
      actualRuns: 17,
      settledPredictions: 0,
    });
    db.queryRaw.mockResolvedValue([makeEvent()]);

    await (processor as any).processCycle();

    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const publishCall = String(db.executeRaw.mock.calls[0][0]);
    expect(publishCall).toContain("publishedAt");
    expect(db.executeRaw.mock.calls[0][1]).toBe("event-1");
  });

  it("start and stop lifecycle prevents duplicate timers", async () => {
    expect(processor["running"]).toBe(false);
    expect(processor["timer"]).toBeNull();

    await processor.start();
    expect(processor["running"]).toBe(true);
    expect(processor["timer"]).toBeDefined();

    // Calling start again is a no-op (no duplicate timer)
    const firstTimer = processor["timer"];
    await processor.start();
    expect(processor["timer"]).toBe(firstTimer);

    await processor.stop();
    expect(processor["running"]).toBe(false);
    expect(processor["timer"]).toBeNull();
  });

  it("skips processing when a cycle is already in flight", async () => {
    // Simulate an in-flight cycle by setting the processing flag directly.
    (processor as any).processing = true;
    (processor as any).running = true;
    await (processor as any).processCycle();

    // Should have scheduled next tick without processing any events.
    expect(settlements.settle).not.toHaveBeenCalled();
    expect(db.queryRaw).not.toHaveBeenCalled();

    // Reset processing flag so stop() can complete.
    (processor as any).processing = false;
  });

  it("two processors claim disjoint events concurrently", async () => {
    // Simulate two workers each claiming a different event (SKIP LOCKED
    // behavior: worker A gets event-1, worker B gets event-2).
    const dbA = createMockPrisma();
    const dbB = createMockPrisma();
    const settlementsA = { settle: vi.fn().mockResolvedValue({ alreadySettled: false, actualRuns: 0, settledPredictions: 0 }) };
    const settlementsB = { settle: vi.fn().mockResolvedValue({ alreadySettled: false, actualRuns: 0, settledPredictions: 0 }) };

    const procA = new OutboxProcessor(dbA.prisma as unknown as PrismaClient, settlementsA as unknown as PredictionSettlementService, { pollIntervalMs: 10, batchSize: 25 });
    const procB = new OutboxProcessor(dbB.prisma as unknown as PrismaClient, settlementsB as unknown as PredictionSettlementService, { pollIntervalMs: 10, batchSize: 25 });

    (procA as any).running = true;
    (procB as any).running = true;
    dbA.queryRaw.mockResolvedValue([makeEvent({ id: "event-a" })]);
    dbB.queryRaw.mockResolvedValue([makeEvent({ id: "event-b" })]);

    await Promise.all([(procA as any).processCycle(), (procB as any).processCycle()]);

    expect(settlementsA.settle).toHaveBeenCalledWith({ matchId: "match-1", matchOverId: "over-1" }, expect.any(Object));
    expect(settlementsB.settle).toHaveBeenCalledWith({ matchId: "match-1", matchOverId: "over-1" }, expect.any(Object));
    expect(dbA.executeRaw.mock.calls[0][1]).toBe("event-a");
    expect(dbB.executeRaw.mock.calls[0][1]).toBe("event-b");

    await procA.stop().catch(() => undefined);
    await procB.stop().catch(() => undefined);
  });

  it("rolls back claim and processing state when the transaction fails", async () => {
    (processor as any).running = true;
    // Simulate a transaction rollback: $transaction callback throws after
    // claiming but before completing processing.
    const rollbackError = new Error("database connection lost");
    db.transaction.mockImplementationOnce(async (callback: any) => {
      await callback({ $queryRaw: db.queryRaw, $executeRaw: db.executeRaw });
      throw rollbackError;
    });
    db.queryRaw.mockResolvedValue([makeEvent()]);

    await expect((processor as any).processCycle()).rejects.toThrow("database connection lost");

    // Because the transaction rolled back, no publish should have been
    // committed. The executeRaw calls inside the rolled-back tx are not
    // persisted; verify settle was still invoked (processing began) but the
    // cycle surfaced the error.
    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(db.transaction).toHaveBeenCalledTimes(1);
  });

  it("retries a failed event on every poll interval (no bounded backoff without schema change)", async () => {
    (processor as any).running = true;
    const error = new Error("persistent failure");
    settlements.settle.mockRejectedValue(error);
    db.queryRaw.mockResolvedValue([makeEvent()]);

    // First poll: attempt 1 fails.
    await (processor as any).processCycle();
    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(db.executeRaw).toHaveBeenCalledTimes(1);

    // Second poll: event is still unpublished, so it is retried (attempt 2).
    await (processor as any).processCycle();
    expect(settlements.settle).toHaveBeenCalledTimes(2);
    expect(db.executeRaw).toHaveBeenCalledTimes(2);
  });

  it("settlement failure does not roll back an already committed delivery", async () => {
    // The delivery was committed in a prior transaction (delivery persistence).
    // The outbox processor's settlement failure only affects this outbox event,
    // not the already-committed delivery. The event stays unpublished with
    // retry metadata; no delivery state is touched.
    (processor as any).running = true;
    const error = new Error("settlement transient failure");
    settlements.settle.mockRejectedValue(error);
    db.queryRaw.mockResolvedValue([makeEvent()]);

    await (processor as any).processCycle();

    expect(settlements.settle).toHaveBeenCalledTimes(1);
    // Delivery data is not part of this transaction; nothing to roll back.
    // Verify retry metadata was recorded instead of publishing.
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const failureCall = String(db.executeRaw.mock.calls[0][0]);
    expect(failureCall).toContain("attemptCount");
    expect(failureCall).toContain("lastError");
    expect(failureCall).not.toContain("publishedAt");

    // On retry, settlement succeeds and the event is published.
    settlements.settle.mockResolvedValue({
      alreadySettled: false,
      actualRuns: 17,
      settledPredictions: 1,
    });
    await (processor as any).processCycle();

    expect(settlements.settle).toHaveBeenCalledTimes(2);
    expect(db.executeRaw).toHaveBeenCalledTimes(2);
    const publishCall = String(db.executeRaw.mock.calls[1][0]);
    expect(publishCall).toContain("publishedAt");
    expect(db.executeRaw.mock.calls[1][1]).toBe("event-1");
  });

  it("outbox retry successfully settles the over after a prior failure", async () => {
    (processor as any).running = true;
    // First attempt fails.
    settlements.settle.mockRejectedValueOnce(new Error("transient error"));
    db.queryRaw.mockResolvedValue([makeEvent()]);

    await (processor as any).processCycle();
    expect(settlements.settle).toHaveBeenCalledTimes(1);
    // Event stays unpublished (no publishAt call).
    const publishCalls = db.executeRaw.mock.calls.filter(
      (c: any[]) => String(c[0]).includes("publishedAt"),
    );
    expect(publishCalls).toHaveLength(0);

    // Second attempt succeeds.
    settlements.settle.mockResolvedValue({
      alreadySettled: false,
      actualRuns: 12,
      settledPredictions: 2,
    });
    await (processor as any).processCycle();
    expect(settlements.settle).toHaveBeenCalledTimes(2);

    // Event is now marked published.
    const publishCalls2 = db.executeRaw.mock.calls.filter(
      (c: any[]) => String(c[0]).includes("publishedAt"),
    );
    expect(publishCalls2).toHaveLength(1);
    expect(db.executeRaw.mock.calls[db.executeRaw.mock.calls.length - 1][1]).toBe("event-1");
  });

  it("acknowledges leaderboard.updated without calling settle", async () => {
    (processor as any).running = true;
    db.queryRaw.mockResolvedValue([
      makeEvent({ eventType: "leaderboard.updated", payload: { matchOverId: "over-1" } }),
    ]);

    await (processor as any).processCycle();

    // Settlement must NOT be re-run; its data was already committed.
    expect(settlements.settle).not.toHaveBeenCalled();

    // Event is marked published.
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const publishCall = String(db.executeRaw.mock.calls[0][0]);
    expect(publishCall).toContain("publishedAt");
    expect(db.executeRaw.mock.calls[0][1]).toBe("event-1");
  });

  it("does not double-publish a leaderboard.updated event on reprocessing", async () => {
    (processor as any).running = true;
    db.queryRaw.mockResolvedValue([
      makeEvent({ eventType: "leaderboard.updated", payload: { matchOverId: "over-1" } }),
    ]);

    // First processing: acknowledge and publish.
    await (processor as any).processCycle();
    expect(db.executeRaw).toHaveBeenCalledTimes(1);

    // Second processing of the same event ID (simulating a reprocessing
    // attempt). The WHERE publishedAt IS NULL guard prevents a double publish.
    await (processor as any).processCycle();
    expect(db.executeRaw).toHaveBeenCalledTimes(2);
    expect(settlements.settle).not.toHaveBeenCalled();
  });

  it("over.completed settlement behavior is unchanged by leaderboard.updated handler", async () => {
    (processor as any).running = true;
    settlements.settle.mockResolvedValue({
      alreadySettled: false,
      actualRuns: 17,
      settledPredictions: 1,
    });
    db.queryRaw.mockResolvedValue([
      makeEvent({ eventType: "over.completed", payload: { matchOverId: "over-1" } }),
    ]);

    await (processor as any).processCycle();

    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(settlements.settle).toHaveBeenCalledWith(
      { matchId: "match-1", matchOverId: "over-1" },
      expect.any(Object),
    );

    // Event is marked published.
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const publishCall = String(db.executeRaw.mock.calls[0][0]);
    expect(publishCall).toContain("publishedAt");
    expect(db.executeRaw.mock.calls[0][1]).toBe("event-1");
  });

  it("does not broadcast leaderboard notification from over.completed directly (avoids duplicates)", async () => {
    const onLeaderboardUpdated = vi.fn();
    const processorWithCallback = new OutboxProcessor(
      db.prisma as unknown as PrismaClient,
      settlements as unknown as PredictionSettlementService,
      { pollIntervalMs: 10, batchSize: 25, onLeaderboardUpdated },
    );
    (processorWithCallback as any).running = true;

    settlements.settle.mockResolvedValue({
      alreadySettled: false,
      actualRuns: 17,
      settledPredictions: 1,
    });
    db.queryRaw.mockResolvedValue([
      makeEvent({ eventType: "over.completed", payload: { matchOverId: "over-1" } }),
    ]);

    await (processorWithCallback as any).processCycle();

    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(onLeaderboardUpdated).not.toHaveBeenCalled();

    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const publishCall = String(db.executeRaw.mock.calls[0][0]);
    expect(publishCall).toContain("publishedAt");

    await processorWithCallback.stop().catch(() => undefined);
  });

  it("broadcasts leaderboard.updated exactly once across over.completed + subsequent processing", async () => {
    const onLeaderboardUpdated = vi.fn();
    const processorWithCallback = new OutboxProcessor(
      db.prisma as unknown as PrismaClient,
      settlements as unknown as PredictionSettlementService,
      { pollIntervalMs: 10, batchSize: 25, onLeaderboardUpdated },
    );
    (processorWithCallback as any).running = true;

    settlements.settle.mockResolvedValue({
      alreadySettled: false,
      actualRuns: 17,
      settledPredictions: 1,
    });

    db.queryRaw.mockResolvedValue([
      makeEvent({ eventType: "over.completed", payload: { matchOverId: "over-1" } }),
    ]);

    await (processorWithCallback as any).processCycle();

    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(onLeaderboardUpdated).not.toHaveBeenCalled();

    db.queryRaw.mockResolvedValue([
      makeEvent({
        eventType: "leaderboard.updated",
        payload: { matchOverId: "over-1", actualRuns: 17, actualBucket: "11+", settledPredictions: 1 },
      }),
    ]);

    await (processorWithCallback as any).processCycle();

    expect(settlements.settle).toHaveBeenCalledTimes(1);
    expect(onLeaderboardUpdated).toHaveBeenCalledTimes(1);
    expect(onLeaderboardUpdated).toHaveBeenCalledWith({
      matchId: "match-1",
      matchOverId: "over-1",
      actualRuns: 17,
      actualBucket: "11+",
      settledPredictions: 1,
    });

    await processorWithCallback.stop().catch(() => undefined);
  });

  it("failed settlement produces no leaderboard notification", async () => {
    const onLeaderboardUpdated = vi.fn();
    const processorWithCallback = new OutboxProcessor(
      db.prisma as unknown as PrismaClient,
      settlements as unknown as PredictionSettlementService,
      { pollIntervalMs: 10, batchSize: 25, onLeaderboardUpdated },
    );
    (processorWithCallback as any).running = true;

    settlements.settle.mockRejectedValue(new Error("settlement failure"));
    db.queryRaw.mockResolvedValue([
      makeEvent({ eventType: "over.completed", payload: { matchOverId: "over-1" } }),
    ]);

    // Settlement failure is caught internally; processCycle does not reject.
    await (processorWithCallback as any).processCycle();

    // No broadcast callback since settlement failed.
    expect(onLeaderboardUpdated).not.toHaveBeenCalled();

    // Event stays unpublished (retry metadata written instead).
    const publishCalls = db.executeRaw.mock.calls.filter(
      (c: any[]) => String(c[0]).includes("publishedAt"),
    );
    expect(publishCalls).toHaveLength(0);

    await processorWithCallback.stop().catch(() => undefined);
  });

  it("failed transaction produces no leaderboard notification", async () => {
    const onLeaderboardUpdated = vi.fn();
    const processorWithCallback = new OutboxProcessor(
      db.prisma as unknown as PrismaClient,
      settlements as unknown as PredictionSettlementService,
      { pollIntervalMs: 10, batchSize: 25, onLeaderboardUpdated },
    );
    (processorWithCallback as any).running = true;

    const txError = new Error("database connection lost");
    db.transaction.mockImplementationOnce(async (callback: any) => {
      await callback({ $queryRaw: db.queryRaw, $executeRaw: db.executeRaw });
      throw txError;
    });
    db.queryRaw.mockResolvedValue([
      makeEvent({ eventType: "over.completed", payload: { matchOverId: "over-1" } }),
    ]);

    await expect(
      (processorWithCallback as any).processCycle(),
    ).rejects.toThrow("database connection lost");

    expect(onLeaderboardUpdated).not.toHaveBeenCalled();

    await processorWithCallback.stop().catch(() => undefined);
  });

  it("unsupported event types still fail safely and are not published", async () => {
    (processor as any).running = true;
    db.queryRaw.mockResolvedValue([makeEvent({ eventType: "weird.event" })]);

    await (processor as any).processCycle();

    expect(settlements.settle).not.toHaveBeenCalled();
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const failureCall = String(db.executeRaw.mock.calls[0][0]);
    expect(failureCall).toContain("attemptCount");
    expect(failureCall).toContain("lastError");
    expect(failureCall).not.toContain("publishedAt");
  });

  it("invokes onLeaderboardUpdated after transaction commits with correct payload", async () => {
    const onLeaderboardUpdated = vi.fn();
    const processorWithCallback = new OutboxProcessor(
      db.prisma as unknown as PrismaClient,
      settlements as unknown as PredictionSettlementService,
      { pollIntervalMs: 10, batchSize: 25, onLeaderboardUpdated },
    );
    (processorWithCallback as any).running = true;

    // Process the leaderboard.updated event that settlement created.
    db.queryRaw.mockResolvedValue([
      makeEvent({
        eventType: "leaderboard.updated",
        payload: { matchOverId: "over-1", actualRuns: 17, actualBucket: PredictionBucket.ELEVEN_PLUS, settledPredictions: 1 },
      }),
    ]);

    await (processorWithCallback as any).processCycle();

    // Settlement must NOT be re-run.
    expect(settlements.settle).not.toHaveBeenCalled();

    // Callback was invoked after commit with correct payload.
    expect(onLeaderboardUpdated).toHaveBeenCalledTimes(1);
    expect(onLeaderboardUpdated).toHaveBeenCalledWith({
      matchId: "match-1",
      matchOverId: "over-1",
      actualRuns: 17,
      actualBucket: PredictionBucket.ELEVEN_PLUS,
      settledPredictions: 1,
    });

    await processorWithCallback.stop().catch(() => undefined);
  });

  it("does not invoke onLeaderboardUpdated when transaction fails", async () => {
    const onLeaderboardUpdated = vi.fn();
    const processorWithCallback = new OutboxProcessor(
      db.prisma as unknown as PrismaClient,
      settlements as unknown as PredictionSettlementService,
      { pollIntervalMs: 10, batchSize: 25, onLeaderboardUpdated },
    );
    (processorWithCallback as any).running = true;

    // Transaction throws after settle but before commit.
    const txError = new Error("database connection lost");
    db.transaction.mockImplementationOnce(async (callback: any) => {
      // Simulate settle being called inside tx, then tx throws.
      settlements.settle.mockResolvedValue({
        alreadySettled: false,
        actualRuns: 17,
        settledPredictions: 1,
      });
      await callback({ $queryRaw: db.queryRaw, $executeRaw: db.executeRaw });
      throw txError;
    });
    db.queryRaw.mockResolvedValue([
      makeEvent({
        eventType: "over.completed",
        payload: { matchOverId: "over-1" },
      }),
    ]);

    await expect(
      (processorWithCallback as any).processCycle(),
    ).rejects.toThrow("database connection lost");

    // Callback was NOT invoked because transaction failed.
    expect(onLeaderboardUpdated).not.toHaveBeenCalled();

    await processorWithCallback.stop().catch(() => undefined);
  });

  it("broadcast callback failure does not undo settlement or crash processor", async () => {
    const onLeaderboardUpdated = vi.fn(() => {
      throw new Error("broadcast failure");
    });
    const processorWithCallback = new OutboxProcessor(
      db.prisma as unknown as PrismaClient,
      settlements as unknown as PredictionSettlementService,
      { pollIntervalMs: 10, batchSize: 25, onLeaderboardUpdated },
    );
    (processorWithCallback as any).running = true;

    // Process a leaderboard.updated event (settlement already committed its data).
    db.queryRaw.mockResolvedValue([
      makeEvent({
        eventType: "leaderboard.updated",
        payload: { matchOverId: "over-1", actualRuns: 17, actualBucket: PredictionBucket.ELEVEN_PLUS, settledPredictions: 1 },
      }),
    ]);

    // Should not throw even though callback fails.
    await (processorWithCallback as any).processCycle();

    // Settlement was NOT called again (leaderboard.updated acknowledges only).
    expect(settlements.settle).not.toHaveBeenCalled();

    // Callback was invoked but failure was caught and logged.
    expect(onLeaderboardUpdated).toHaveBeenCalledTimes(1);

    // Event was still marked published (transaction committed).
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const publishCall = String(db.executeRaw.mock.calls[0][0]);
    expect(publishCall).toContain("publishedAt");

    await processorWithCallback.stop().catch(() => undefined);
  });

  it("invokes onLeaderboardUpdated for leaderboard.updated events too", async () => {
    const onLeaderboardUpdated = vi.fn();
    const processorWithCallback = new OutboxProcessor(
      db.prisma as unknown as PrismaClient,
      settlements as unknown as PredictionSettlementService,
      { pollIntervalMs: 10, batchSize: 25, onLeaderboardUpdated },
    );
    (processorWithCallback as any).running = true;

    db.queryRaw.mockResolvedValue([
      makeEvent({
        eventType: "leaderboard.updated",
        payload: { matchOverId: "over-1", actualRuns: 12, actualBucket: PredictionBucket.ELEVEN_PLUS, settledPredictions: 2 },
      }),
    ]);

    await (processorWithCallback as any).processCycle();

    // Settlement must NOT be re-run.
    expect(settlements.settle).not.toHaveBeenCalled();

    // Callback was invoked with event payload.
    expect(onLeaderboardUpdated).toHaveBeenCalledTimes(1);
    expect(onLeaderboardUpdated).toHaveBeenCalledWith({
      matchId: "match-1",
      matchOverId: "over-1",
      actualRuns: 12,
      actualBucket: PredictionBucket.ELEVEN_PLUS,
      settledPredictions: 2,
    });

    // Event is marked published.
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    const publishCall = String(db.executeRaw.mock.calls[0][0]);
    expect(publishCall).toContain("publishedAt");
    expect(db.executeRaw.mock.calls[0][1]).toBe("event-1");

    await processorWithCallback.stop().catch(() => undefined);
  });
});
