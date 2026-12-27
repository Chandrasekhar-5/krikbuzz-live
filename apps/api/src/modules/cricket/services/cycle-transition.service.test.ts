import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import {
  InningsStatus,
  MatchCycleStatus,
  MatchOverStatus,
  MatchStatus,
  type PrismaClient,
} from "../../../../generated/prisma/client.js";

import { CycleTransitionService } from "./cycle-transition.service.js";
import { PersistenceError } from "./persistence-errors.js";

interface MockPrismaClient {
  $transaction: ReturnType<typeof vi.fn>;
  $queryRaw: ReturnType<typeof vi.fn>;
  match: {
    findUnique: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  matchCycle: {
    findUnique: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  innings: {
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  matchOver: {
    create: ReturnType<typeof vi.fn>;
  };
  prediction: {
    create: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  predictionSettlement: {
    create: ReturnType<typeof vi.fn>;
  };
}

function createMockPrisma(): MockPrismaClient {
  // A single shared $queryRaw mock backs both the top-level client and the
  // transaction client, because CycleTransitionService.lockMatch queries the
  // transaction client (tx.$queryRaw) to acquire the match lock.
  const queryRaw = vi.fn().mockResolvedValue([makeMockMatch()]);

  const txClient = {
    $queryRaw: queryRaw,
    matchCycle: {
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    innings: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    matchOver: {
      create: vi.fn(),
    },
    match: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    prediction: {
      create: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    predictionSettlement: {
      create: vi.fn(),
    },
  };

  const prisma = {
    $transaction: vi.fn(async (callback: (tx: typeof txClient) => Promise<any>) => {
      return callback(txClient);
    }),
    $queryRaw: queryRaw,
    match: txClient.match,
    matchCycle: txClient.matchCycle,
    innings: txClient.innings,
    matchOver: txClient.matchOver,
    prediction: txClient.prediction,
    predictionSettlement: txClient.predictionSettlement,
  } as unknown as MockPrismaClient;

  return prisma;
}

function makeMockMatch(overrides: any = {}): any {
  return {
    id: "match-1",
    homeTeamId: "team-1",
    awayTeamId: "team-2",
    isDemo: true,
    status: MatchStatus.LIVE,
    oversLimit: 20,
    currentCycleNumber: 1,
    ...overrides,
  };
}

function makeMockCycle(overrides: any = {}): any {
  return {
    id: "cycle-1",
    matchId: "match-1",
    cycleNumber: 1,
    status: MatchCycleStatus.LIVE,
    innings: [{ inningsNumber: 1, status: InningsStatus.COMPLETED, totalRuns: 211 }],
    ...overrides,
  };
}

describe("CycleTransitionService.createSecondInnings", () => {
  let prisma: MockPrismaClient;
  let service: CycleTransitionService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new CycleTransitionService(prisma as unknown as PrismaClient);

    // Default mocks
    prisma.$queryRaw.mockResolvedValue([makeMockMatch()]);
    prisma.matchCycle.findUnique.mockResolvedValue(makeMockCycle());

    // Innings 1 is completed with 211 runs; innings 2 doesn't exist yet
    prisma.innings.findFirst.mockImplementation(({ where }: any) => {
      if (where.inningsNumber === 2) {
        return null; // innings 2 doesn't exist yet
      }
      return { id: "innings-1", inningsNumber: 1, status: InningsStatus.COMPLETED, totalRuns: 211 };
    });

    prisma.matchCycle.update.mockResolvedValue({});
    prisma.matchCycle.create.mockResolvedValue({
      id: "cycle-2",
      matchId: "match-1",
      cycleNumber: 2,
      status: MatchCycleStatus.LIVE,
    });
    prisma.innings.create.mockResolvedValue({
      id: "innings-2",
      cycleId: "cycle-1",
      inningsNumber: 2,
    });
    prisma.matchOver.create.mockResolvedValue({});
    prisma.match.update.mockResolvedValue({});
    prisma.prediction.create.mockResolvedValue({});
    prisma.prediction.findMany.mockResolvedValue([]);
    prisma.prediction.update.mockResolvedValue({});
    prisma.predictionSettlement.create.mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates second innings with reversed teams and target = first innings runs + 1", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-2",
      firstInningsBowlingTeamId: "team-1",
      targetRuns: 212,
    };

    const result = await service.createSecondInnings(input);

    expect(result.inningsId).toBe("innings-2");
    expect(result.cycleNumber).toBe(1);

    const inningsCreateCall = prisma.innings.create.mock.calls[0][0];
    expect(inningsCreateCall.data.cycleId).toBe("cycle-1");
    expect(inningsCreateCall.data.inningsNumber).toBe(2);
    expect(inningsCreateCall.data.battingTeamId).toBe("team-2");
    expect(inningsCreateCall.data.bowlingTeamId).toBe("team-1");
    expect(inningsCreateCall.data.targetRuns).toBe(212);
    expect(inningsCreateCall.data.status).toBe(InningsStatus.LIVE);
  });

  it("creates MatchOver rows for all overs", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
      targetRuns: 212,
    };

    await service.createSecondInnings(input);

    expect(prisma.matchOver.create).toHaveBeenCalledTimes(20);
    expect(prisma.matchOver.create.mock.calls[0][0].data).toMatchObject({
      inningsId: "innings-2",
      overNumber: 1,
      status: MatchOverStatus.PENDING,
      totalRuns: 0,
      legalBalls: 0,
    });
    expect(prisma.matchOver.create.mock.calls[19][0].data).toMatchObject({
      inningsId: "innings-2",
      overNumber: 20,
      status: MatchOverStatus.PENDING,
      totalRuns: 0,
      legalBalls: 0,
    });
  });

  it("is idempotent: returns existing innings 2 on retry without duplicates", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
      targetRuns: 212,
    };

    // Mock existing innings 2
    prisma.innings.findFirst.mockImplementation(({ where }: any) => {
      if (where.inningsNumber === 2) {
        return { id: "innings-2", inningsNumber: 2, status: InningsStatus.LIVE };
      }
      return { id: "innings-1", inningsNumber: 1, status: InningsStatus.COMPLETED, totalRuns: 211 };
    });

    const result1 = await service.createSecondInnings(input);
    const result2 = await service.createSecondInnings(input);

    expect(result1.inningsId).toBe("innings-2");
    expect(result2.inningsId).toBe("innings-2");
    expect(prisma.innings.create).not.toHaveBeenCalled();
    expect(prisma.matchOver.create).not.toHaveBeenCalled();
  });

  it("serializes concurrent calls through the match lock", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
      targetRuns: 212,
    };

    const events: string[] = [];
    let acquisitions = 0;
    let oversPersisted = 0;
    let releaseFirst: (() => void) | undefined;
    const firstTransactionComplete = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    // CycleTransitionService.lockMatch acquires the match row via
    // tx.$queryRaw ... FOR UPDATE. The second concurrent call must block on
    // that lock until the first transaction completes.
    prisma.$queryRaw.mockImplementation(async () => {
      const n = ++acquisitions;
      events.push(`lock-requested-${n}`);
      if (n === 2) {
        await firstTransactionComplete;
      }
      events.push(`lock-acquired-${n}`);
      return [makeMockMatch()];
    });

    // createSecondInnings's final write is the last MatchOver row of innings 2;
    // releasing there models the match lock being released at transaction end.
    prisma.matchOver.create.mockImplementation(async () => {
      oversPersisted += 1;
      if (oversPersisted === 20) {
        releaseFirst?.();
      }
      return {};
    });
    prisma.innings.create.mockImplementation(async () => {
      events.push("innings-create");
      return { id: "innings-2", cycleId: "cycle-1", inningsNumber: 2 };
    });

    const [first, second] = await Promise.all([
      service.createSecondInnings(input),
      service.createSecondInnings(input),
    ]);

    expect(first.inningsId).toBeDefined();
    expect(second.inningsId).toBeDefined();
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.innings.create).toHaveBeenCalledTimes(2);
    expect(prisma.matchOver.create).toHaveBeenCalledTimes(40);

    // The second call must acquire the match lock only after the first
    // transaction's final write (its 20th MatchOver row).
    const secondLockAcquired = events.indexOf("lock-acquired-2");
    const firstLastOver = events.lastIndexOf(
      "match-over-create",
      secondLockAcquired,
    );
    expect(secondLockAcquired).toBeGreaterThan(firstLastOver);
  });

  it("rolls back innings and MatchOver creation together on failure", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
      targetRuns: 212,
    };

    const dbError = new Error("MatchOver creation failed.");
    prisma.matchOver.create.mockRejectedValueOnce(dbError);

    let caught: unknown;
    try {
      await service.createSecondInnings(input);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(dbError);

    // The transaction boundary was entered, innings creation began, and the
    // failure at the first MatchOver write aborted the whole operation: no
    // further writes happened and the original error propagated unchanged.
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.innings.create).toHaveBeenCalledTimes(1);
    expect(prisma.matchOver.create).toHaveBeenCalledTimes(1);
  });

  it("rejects when first innings is not completed", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
      targetRuns: 212,
    };

    prisma.innings.findFirst.mockResolvedValue({
      id: "innings-1",
      inningsNumber: 1,
      status: InningsStatus.LIVE,
      totalRuns: 100,
    });

    await expect(service.createSecondInnings(input)).rejects.toThrow(
      "First innings must be completed before creating second innings.",
    );
  });

  it("rejects when batting and bowling teams are the same", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-1",
      targetRuns: 212,
    };

    await expect(service.createSecondInnings(input)).rejects.toThrow(
      "Batting and bowling teams must differ.",
    );
  });

  it("rejects when teams do not belong to the match", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-3",
      firstInningsBowlingTeamId: "team-4",
      targetRuns: 212,
    };

    await expect(service.createSecondInnings(input)).rejects.toThrow(
      "Cycle teams must belong to the match.",
    );
  });
});

describe("CycleTransitionService.transition", () => {
  let prisma: MockPrismaClient;
  let service: CycleTransitionService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new CycleTransitionService(prisma as unknown as PrismaClient);

    prisma.$queryRaw.mockResolvedValue([makeMockMatch()]);
    prisma.matchCycle.findUnique.mockResolvedValue(makeMockCycle());
    prisma.innings.findFirst.mockResolvedValue({
      id: "innings-1",
      inningsNumber: 1,
      status: InningsStatus.COMPLETED,
      totalRuns: 211,
    });
    prisma.matchCycle.update.mockResolvedValue({});
    prisma.matchCycle.create.mockResolvedValue({
      id: "cycle-2",
      matchId: "match-1",
      cycleNumber: 2,
      status: MatchCycleStatus.LIVE,
    });
    prisma.innings.create.mockResolvedValue({
      id: "innings-3",
      cycleId: "cycle-2",
      inningsNumber: 1,
    });
    prisma.match.update.mockResolvedValue({});
    prisma.prediction.create.mockResolvedValue({});
    prisma.prediction.findMany.mockResolvedValue([]);
    prisma.prediction.update.mockResolvedValue({});
    prisma.predictionSettlement.create.mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("completes cycle with winner when second innings team wins", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
      winnerTeamId: "team-2",
      resultText: "Team 2 won by 5 wickets",
    };

    const result = await service.transition(input);

    expect(result.completedCycleId).toBe("cycle-1");
    expect(result.nextCycleId).toBe("cycle-2");
    expect(result.firstInningsId).toBe("innings-3");
    expect(result.cycleNumber).toBe(2);

    const matchCycleUpdateCall = prisma.matchCycle.update.mock.calls[0][0];
    expect(matchCycleUpdateCall.where.id).toBe("cycle-1");
    expect(matchCycleUpdateCall.data.status).toBe(MatchCycleStatus.COMPLETED);
    expect(matchCycleUpdateCall.data.winnerTeamId).toBe("team-2");
    expect(matchCycleUpdateCall.data.resultText).toBe("Team 2 won by 5 wickets");

    const matchCycleCreateCall = prisma.matchCycle.create.mock.calls[0][0];
    expect(matchCycleCreateCall.data.cycleNumber).toBe(2);
    expect(matchCycleCreateCall.data.status).toBe(MatchCycleStatus.LIVE);

    const matchUpdateCall = prisma.match.update.mock.calls[0][0];
    expect(matchUpdateCall.where.id).toBe("match-1");
    expect(matchUpdateCall.data.currentCycleNumber).toBe(2);
  });

  it("handles tie correctly (winnerTeamId stored as null)", async () => {
    // A tie is expressed by omitting winnerTeamId; the service persists null.
    // Explicitly passing null is rejected by the service's team-membership
    // validation (null is not homeTeamId or awayTeamId).
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
    };

    const result = await service.transition(input);

    expect(result.completedCycleId).toBe("cycle-1");
    expect(result.nextCycleId).toBe("cycle-2");
    expect(result.firstInningsId).toBe("innings-3");
    expect(result.cycleNumber).toBe(2);

    const matchCycleUpdateCall = prisma.matchCycle.update.mock.calls[0][0];
    expect(matchCycleUpdateCall.where.id).toBe("cycle-1");
    expect(matchCycleUpdateCall.data.status).toBe(MatchCycleStatus.COMPLETED);
    expect(matchCycleUpdateCall.data.winnerTeamId).toBeNull();
    expect(matchCycleUpdateCall.data.resultText).toBeNull();
  });

  it("rejects an explicitly null winnerTeamId (not a valid match team)", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
      winnerTeamId: null as unknown as string,
    };

    await expect(service.transition(input)).rejects.toThrow(
      "Cycle teams must belong to the match.",
    );
  });

  it("rejects when cycle already completed", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
    };

    prisma.matchCycle.findUnique.mockResolvedValue({
      id: "cycle-1",
      matchId: "match-1",
      cycleNumber: 1,
      status: MatchCycleStatus.COMPLETED,
      innings: [],
    });

    await expect(service.transition(input)).rejects.toThrow(
      "The current cycle was already transitioned.",
    );
  });

  it("rejects when first innings not completed", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
    };

    prisma.matchCycle.findUnique.mockResolvedValue({
      id: "cycle-1",
      matchId: "match-1",
      cycleNumber: 1,
      status: MatchCycleStatus.LIVE,
      innings: [
        { inningsNumber: 1, status: InningsStatus.LIVE },
      ],
    });

    await expect(service.transition(input)).rejects.toThrow(
      "The second innings must complete first.",
    );
  });

  it("does not settle predictions; prediction settlement owns the MatchOver lifecycle", async () => {
    const input = {
      matchId: "match-1",
      firstInningsBattingTeamId: "team-1",
      firstInningsBowlingTeamId: "team-2",
      winnerTeamId: "team-2",
    };

    await service.transition(input);

    expect(prisma.prediction.create).not.toHaveBeenCalled();
    expect(prisma.prediction.findMany).not.toHaveBeenCalled();
    expect(prisma.prediction.update).not.toHaveBeenCalled();
    expect(prisma.predictionSettlement.create).not.toHaveBeenCalled();
  });
});
