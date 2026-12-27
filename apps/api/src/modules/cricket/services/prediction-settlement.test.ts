import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import {
  MatchOverStatus,
  PredictionBucket,
  PredictionStatus,
  type PrismaClient,
} from "../../../../generated/prisma/client.js";

import { PredictionSettlementService } from "./prediction.service.js";

// ---- Test helpers ----

interface PrismaDouble {
  prisma: PrismaClient;
  predictions: any[];
  settlements: any[];
  outboxEvents: any[];
  queryRawResults: any[];
  queryRawIndex: number;
  queryRawCalls: Array<any[]>;
  setQueryRawResults: (results: any[]) => void;
  reset: () => void;
}

function createPrismaDouble(): PrismaDouble {
  const predictions: any[] = [];
  const settlements: any[] = [];
  const outboxEvents: any[] = [];
  const queryRawResults: any[] = [];
  const queryRawCalls: Array<any[]> = [];
  let queryRawIndex = 0;

  let snapshotPredictions: any[] = [];
  let snapshotSettlements: any[] = [];
  let snapshotOutboxEvents: any[] = [];

  const prisma = {
    $transaction: async (callback: (tx: typeof prisma) => Promise<any>): Promise<any> => {
      snapshotPredictions = [...predictions];
      snapshotSettlements = [...settlements];
      snapshotOutboxEvents = [...outboxEvents];
      try {
        return await callback(prisma);
      } catch (e) {
        // Restore snapshot on transaction failure (rollback semantics)
        predictions.length = 0;
        predictions.push(...snapshotPredictions);
        settlements.length = 0;
        settlements.push(...snapshotSettlements);
        outboxEvents.length = 0;
        outboxEvents.push(...snapshotOutboxEvents);
        throw e;
      }
    },
    $queryRaw: async (...args: any[]): Promise<any[]> => {
      queryRawCalls.push(args);
      if (queryRawIndex >= queryRawResults.length) {
        throw new Error(`Unexpected $queryRaw call at index ${queryRawIndex}`);
      }
      const result = queryRawResults[queryRawIndex++];
      if (result instanceof Error) throw result;
      return result;
    },
    prediction: {
      findMany: async (args: any): Promise<any[]> => {
        return predictions.filter((p) => p.matchOverId === args.where.matchOverId);
      },
      update: async (args: any): Promise<any> => {
        const idx = predictions.findIndex((p) => p.id === args.where.id);
        if (idx === -1) throw new Error(`Prediction ${args.where.id} not found`);
        predictions[idx] = { ...predictions[idx], ...args.data };
        return predictions[idx];
      },
    },
    predictionSettlement: {
      create: async (args: any): Promise<any> => {
        const settlement = { id: `settlement-${settlements.length + 1}`, ...args.data };
        settlements.push(settlement);
        // Link settlement back to its prediction (simulating Prisma relation).
        const prediction = predictions.find((p) => p.id === args.data.predictionId);
        if (prediction) prediction.settlement = settlement;
        return settlement;
      },
    },
    outboxEvent: {
      create: async (args: any): Promise<any> => {
        const event = { id: `outbox-${outboxEvents.length + 1}`, ...args.data };
        outboxEvents.push(event);
        return event;
      },
    },
  } as unknown as PrismaClient;

  return {
    prisma,
    predictions,
    settlements,
    outboxEvents,
    queryRawResults,
    queryRawIndex: 0,
    queryRawCalls,
    setQueryRawResults: (results: any[]) => {
      queryRawResults.length = 0;
      queryRawResults.push(...results);
      queryRawIndex = 0;
      queryRawCalls.length = 0;
    },
    reset: () => {
      predictions.length = 0;
      settlements.length = 0;
      outboxEvents.length = 0;
      queryRawResults.length = 0;
      queryRawIndex = 0;
      queryRawCalls.length = 0;
    },
  };
}

function makePrediction(overrides: any = {}): any {
  return {
    id: `prediction-${predictionsCounter++}`,
    userId: "user-1",
    matchOverId: "over-1",
    predictedBucket: PredictionBucket.SIX_TO_TEN,
    status: PredictionStatus.PENDING,
    pointsAwarded: 0,
    settledAt: null,
    settlement: null,
    ...overrides,
  };
}

let predictionsCounter = 0;

describe("PredictionSettlementService.settle", () => {
  let db: PrismaDouble;
  let service: PredictionSettlementService;

  beforeEach(() => {
    predictionsCounter = 0;
    db = createPrismaDouble();
    service = new PredictionSettlementService(db.prisma);

    // Default mocks: lockCompletedOver returns COMPLETED over, lockMatch succeeds, SUM returns 17.
    db.setQueryRawResults([
      [{ status: MatchOverStatus.COMPLETED }], // lockCompletedOver
      [{ id: "match-1" }], // lockMatch
      [{ actualRuns: 17 }], // SUM(Delivery.totalRuns)
    ]);

    // One settled-eligible prediction in bucket 6-10, actual runs 17 -> bucket 11+, adjacent (3 pts).
    db.predictions.push(makePrediction());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.reset();
  });

  it("settles a completed over using Delivery.totalRuns including extras", async () => {
    const result = await service.settle({ matchId: "match-1", matchOverId: "over-1" });

    expect(result.alreadySettled).toBe(false);
    expect(result.actualRuns).toBe(17);
    expect(result.settledPredictions).toBe(1);

    // $queryRaw was called for lockCompletedOver, lockMatch, and SUM.
    expect(db.queryRawCalls.length).toBe(3);
  });

  it("creates correct PredictionSettlement records and pointsAwarded", async () => {
    await service.settle({ matchId: "match-1", matchOverId: "over-1" });

    expect(db.settlements).toHaveLength(1);
    const settlement = db.settlements[0];
    expect(settlement.predictionId).toBe(db.predictions[0].id);
    expect(settlement.actualRuns).toBe(17);
    expect(settlement.actualBucket).toBe(PredictionBucket.ELEVEN_PLUS);
    expect(settlement.pointsAwarded).toBe(3); // 6-10 vs 11+ is adjacent
    expect(settlement.settledAt).toBeDefined();

    const prediction = db.predictions[0];
    expect(prediction.status).toBe(PredictionStatus.SETTLED);
    expect(prediction.pointsAwarded).toBe(3);
    expect(prediction.settledAt).toBeDefined();
  });

  it("emits a leaderboard.updated outbox event on settlement", async () => {
    await service.settle({ matchId: "match-1", matchOverId: "over-1" });

    expect(db.outboxEvents).toHaveLength(1);
    const event = db.outboxEvents[0];
    expect(event.eventType).toBe("leaderboard.updated");
    expect(event.aggregateId).toBe("over-1");
    expect(event.payload.matchOverId).toBe("over-1");
    expect(event.payload.actualRuns).toBe(17);
    expect(event.payload.settledPredictions).toBe(1);
  });

  it("repeated settlement returns alreadySettled without duplicates", async () => {
    const first = await service.settle({ matchId: "match-1", matchOverId: "over-1" });
    expect(first.alreadySettled).toBe(false);

    // Refresh queryRaw results for the second settle call (lockCompletedOver,
    // lockMatch, and SUM are all $queryRaw calls).
    db.setQueryRawResults([
      [{ status: MatchOverStatus.COMPLETED }],
      [{ id: "match-1" }],
      [{ actualRuns: 17 }],
    ]);

    const second = await service.settle({ matchId: "match-1", matchOverId: "over-1" });
    expect(second.alreadySettled).toBe(true);
    expect(second.settledPredictions).toBe(0);

    // No additional settlement records or outbox events were created.
    expect(db.settlements).toHaveLength(1);
    expect(db.outboxEvents).toHaveLength(1);
  });

  it("throws INTEGRITY when over has a partial settlement state", async () => {
    // Add a second prediction; mark the first as already settled to simulate
    // partial state (some settled, some not).
    predictionsCounter = 0;
    db.predictions.length = 0;
    db.predictions.push(
      makePrediction({
        id: "prediction-settled",
        status: PredictionStatus.SETTLED,
        settlement: { id: "existing-settlement" },
      }),
    );
    db.predictions.push(
      makePrediction({
        id: "prediction-pending",
        status: PredictionStatus.PENDING,
      }),
    );

    await expect(
      service.settle({ matchId: "match-1", matchOverId: "over-1" }),
    ).rejects.toMatchObject({ code: "INTEGRITY" });

    // No new settlement records or outbox events created.
    expect(db.settlements).toHaveLength(0);
    expect(db.outboxEvents).toHaveLength(0);
  });

  it("preserves existing behavior when an over has no predictions", async () => {
    db.predictions.length = 0;

    const result = await service.settle({ matchId: "match-1", matchOverId: "over-1" });

    expect(result.alreadySettled).toBe(true);
    expect(result.settledPredictions).toBe(0);
    expect(result.actualRuns).toBe(17);

    // No settlement records or outbox events created for an empty prediction set.
    expect(db.settlements).toHaveLength(0);
    expect(db.outboxEvents).toHaveLength(0);
  });

  it("propagates outbox insertion failure and rolls back transaction state", async () => {
    // Fail the outboxEvent.create inside the transaction.
    const originalCreate = db.prisma.outboxEvent.create;
    (db.prisma.outboxEvent.create as any) = async () => {
      throw new Error("outbox failure");
    };

    await expect(
      service.settle({ matchId: "match-1", matchOverId: "over-1" }),
    ).rejects.toThrow("outbox failure");

    // Restore
    (db.prisma.outboxEvent.create as any) = originalCreate;

    // Rollback: prediction status and settlement records must be restored to
    // their pre-transaction state even though some writes executed.
    const prediction = db.predictions[0];
    expect(prediction.status).toBe(PredictionStatus.PENDING);
    expect(prediction.pointsAwarded).toBe(0);
    expect(prediction.settledAt).toBeNull();
    expect(db.settlements).toHaveLength(0);
    expect(db.outboxEvents).toHaveLength(0);
  });

  it("acquires the MatchOver lock before settling", async () => {
    await service.settle({ matchId: "match-1", matchOverId: "over-1" });

    // lockCompletedOver issues SELECT ... FOR UPDATE OF mo on MatchOver.
    expect(db.queryRawCalls.length).toBeGreaterThanOrEqual(2);
    const firstCall = String(db.queryRawCalls[0][0]);
    expect(firstCall).toContain("FOR UPDATE OF mo");
    expect(firstCall).toContain("MatchOver");
  });

  it("rejects when MatchOver is not COMPLETED", async () => {
    // lockCompletedOver returns PENDING; lockMatch is called before status check,
    // so two $queryRaw results are needed.
    db.setQueryRawResults([
      [{ status: MatchOverStatus.PENDING }], // lockCompletedOver
      [{ id: "match-1" }], // lockMatch (called before status check)
    ]);

    await expect(
      service.settle({ matchId: "match-1", matchOverId: "over-1" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("handles missing MatchOver gracefully", async () => {
    db.setQueryRawResults([[]]); // lockCompletedOver finds no row

    await expect(
      service.settle({ matchId: "match-1", matchOverId: "missing-over" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects when the Match row is missing", async () => {
    db.setQueryRawResults([
      [{ status: MatchOverStatus.COMPLETED }], // lockCompletedOver
      [], // lockMatch finds no Match row
    ]);

    await expect(
      service.settle({ matchId: "missing-match", matchOverId: "over-1" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("calculates points correctly for exact match and miss", async () => {
    // Exact match: prediction 11+, actual 17 -> 11+ bucket -> 10 points.
    db.predictions.length = 0;
    db.predictions.push(
      makePrediction({
        id: "prediction-exact",
        predictedBucket: PredictionBucket.ELEVEN_PLUS,
      }),
    );
    db.setQueryRawResults([
      [{ status: MatchOverStatus.COMPLETED }],
      [{ id: "match-1" }],
      [{ actualRuns: 17 }],
    ]);

    const result = await service.settle({ matchId: "match-1", matchOverId: "over-1" });
    expect(result.settledPredictions).toBe(1);
    expect(db.settlements[0].pointsAwarded).toBe(10);
    expect(db.predictions[0].pointsAwarded).toBe(10);

    // Miss: prediction 0-5, actual 17 -> 2 buckets apart -> 0 points.
    // Reset queryRaw results for the second settle call.
    predictionsCounter = 0;
    db.predictions.length = 0;
    db.predictions.push(
      makePrediction({
        id: "prediction-miss",
        predictedBucket: PredictionBucket.ZERO_TO_FIVE,
      }),
    );
    db.setQueryRawResults([
      [{ status: MatchOverStatus.COMPLETED }],
      [{ id: "match-1" }],
      [{ actualRuns: 17 }],
    ]);

    const result2 = await service.settle({ matchId: "match-1", matchOverId: "over-1" });
    expect(result2.settledPredictions).toBe(1);
    expect(db.settlements[1].pointsAwarded).toBe(0);
    expect(db.predictions[0].pointsAwarded).toBe(0);
  });

  it("includes extras in actualRuns when summing Delivery.totalRuns", async () => {
    db.predictions.length = 0;
    db.predictions.push(
      makePrediction({
        id: "prediction-extra",
        predictedBucket: PredictionBucket.ZERO_TO_FIVE,
      }),
    );
    db.setQueryRawResults([
      [{ status: MatchOverStatus.COMPLETED }],
      [{ id: "match-1" }],
      [{ actualRuns: 5 }], // SUM includes extras (e.g. wide + 4)
    ]);

    const result = await service.settle({ matchId: "match-1", matchOverId: "over-1" });
    expect(result.actualRuns).toBe(5);
    expect(db.settlements[0].actualRuns).toBe(5);
  });
});
