import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { PrismaClient } from "../../../../generated/prisma/client.js";
import { SimulatorService } from "./simulator.service.js";
import { DeliveryPersistenceService } from "./delivery-persistence.service.js";
import { CycleTransitionService } from "./cycle-transition.service.js";

interface MockPrismaClient {
  simulatorLease: {
    findUnique: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  match: {
    findUnique: ReturnType<typeof vi.fn>;
  };
  matchCycle: {
    findUnique: ReturnType<typeof vi.fn>;
  };
  innings: {
    findFirst: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
  };
  matchOver: {
    findFirst: ReturnType<typeof vi.fn>;
  };
  delivery: {
    findMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
  };
  matchSquad: {
    findMany: ReturnType<typeof vi.fn>;
  };
  player: {
    findMany: ReturnType<typeof vi.fn>;
  };
}

function createMockPrisma(): MockPrismaClient {
  return {
    simulatorLease: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn().mockResolvedValue({}),
    },
    match: {
      findUnique: vi.fn(),
    },
    matchCycle: {
      findUnique: vi.fn(),
    },
    innings: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    matchOver: {
      findFirst: vi.fn(),
    },
    delivery: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    matchSquad: {
      findMany: vi.fn(),
    },
    player: {
      findMany: vi.fn(),
    },
  } as unknown as MockPrismaClient;
}

function createMockDeliveryService(): DeliveryPersistenceService & {
  persist: ReturnType<typeof vi.fn>;
} {
  return {
    persist: vi.fn(),
  } as unknown as DeliveryPersistenceService & {
    persist: ReturnType<typeof vi.fn>;
  };
}

function makeMockInnings(overrides: any = {}): any {
  return {
    id: "innings-1",
    inningsNumber: 1,
    status: "LIVE",
    currentStrikerId: "striker-1",
    currentNonStrikerId: "nonstriker-1",
    lastOverBowlerId: null,
    ...overrides,
  };
}

describe("SimulatorService", () => {
  let prisma: MockPrismaClient;
  let deliveries: DeliveryPersistenceService & {
    persist: ReturnType<typeof vi.fn>;
  };
  let cycleTransition: {
    createSecondInnings: ReturnType<typeof vi.fn>;
    transition: ReturnType<typeof vi.fn>;
  };
  let simulator: SimulatorService;

  beforeEach(() => {
    prisma = createMockPrisma();
    deliveries = createMockDeliveryService();

    cycleTransition = {
      createSecondInnings: vi.fn().mockResolvedValue({ inningsId: "innings-2", cycleNumber: 1 }),
      transition: vi.fn().mockResolvedValue({
        completedCycleId: "cycle-1",
        nextCycleId: "cycle-2",
        firstInningsId: "innings-3",
        cycleNumber: 2,
      }),
    };

    simulator = new SimulatorService(prisma as unknown as PrismaClient, deliveries, cycleTransition as unknown as CycleTransitionService, {
      matchId: "match-1",
      strikerTeamId: "team-1",
      bowlerTeamId: "team-2",
      deliveryIntervalMs: 100,
    });

    // Default mock responses for seedStrikeStateFromDb
    prisma.match.findUnique.mockResolvedValue({
      currentCycleNumber: 1,
    });
    prisma.innings.findFirst.mockResolvedValue(makeMockInnings());
    prisma.innings.findUnique.mockResolvedValue(makeMockInnings());
    prisma.matchOver.findFirst.mockResolvedValue(null); // no OPEN over
    prisma.delivery.findMany.mockResolvedValue([]); // no deliveries, fresh innings
    prisma.matchSquad.findMany.mockResolvedValue([
      { playerId: "striker-1", battingOrder: 1 },
      { playerId: "nonstriker-1", battingOrder: 2 },
    ]);
    prisma.player.findMany.mockResolvedValue([
      { id: "team-2-bowler-1", teamId: "team-2", name: "Bowler 1", role: "BOWLER" },
      { id: "team-2-bowler-2", teamId: "team-2", name: "Bowler 2", role: "BOWLER" },
    ]);
  });

  afterEach(async () => {
    await simulator.stop().catch(() => undefined);
    vi.restoreAllMocks();
  });

  it("starts and stops cleanly", async () => {
    await simulator.start();
    expect(simulator["running"]).toBe(true);

    await simulator.stop();
    expect(simulator["running"]).toBe(false);
    expect(simulator["timer"]).toBeNull();
  });

  it("seeds strike state from DB on start", async () => {
    prisma.innings.findFirst.mockResolvedValue(
      makeMockInnings({
        currentStrikerId: "striker-1",
        currentNonStrikerId: "nonstriker-1",
        lastOverBowlerId: null,
      }),
    );
    // No OPEN over, no deliveries - bowler will be selected
    prisma.matchOver.findFirst.mockResolvedValue(null);

    await simulator.start();

    expect(simulator["currentStrikerId"]).toBe("striker-1");
    expect(simulator["currentNonStrikerId"]).toBe("nonstriker-1");
    // Bowler is selected for the first over (lastOverBowlerId is null)
    expect(simulator["currentBowlerId"]).toBeDefined();
    expect(simulator["currentBowlerId"]).not.toBeNull();
  });

  it("uses cached striker/non-striker/bowler on tick and refreshes from result", async () => {
    // Set up state as if already seeded
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).inningsNumber = 1;
    (simulator as any).overNumber = 1;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: false,
      inningsCompleted: false,
      nextStrikerId: "nonstriker-1",
      nextNonStrikerId: "striker-1",
      nextLastOverBowlerId: null,
    });

    await simulator["tick"]();

    expect(deliveries.persist).toHaveBeenCalledTimes(1);
    const callArgs = deliveries.persist.mock.calls[0][0];
    expect(callArgs.strikerId).toBe("striker-1");
    expect(callArgs.nonStrikerId).toBe("nonstriker-1");
    expect(callArgs.bowlerId).toBe("team-2-bowler-1");

    // State refreshed from result
    expect(simulator["currentStrikerId"]).toBe("nonstriker-1");
    expect(simulator["currentNonStrikerId"]).toBe("striker-1");
  });

  it("does not update in-memory state when persist fails", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).inningsNumber = 1;
    (simulator as any).overNumber = 1;
    (simulator as any).running = true;

    deliveries.persist.mockRejectedValue(new Error("DB error"));

    await simulator["tick"]();

    // State unchanged after failure
    expect(simulator["currentStrikerId"]).toBe("striker-1");
    expect(simulator["currentNonStrikerId"]).toBe("nonstriker-1");
    expect(simulator["currentBowlerId"]).toBe("team-2-bowler-1");
  });

  it("advances to next over when over completed", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).inningsNumber = 1;
    (simulator as any).overNumber = 1;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: true,
      inningsCompleted: false,
      nextStrikerId: "nonstriker-1",
      nextNonStrikerId: "striker-1",
      nextLastOverBowlerId: "team-2-bowler-1",
    });

    await simulator["tick"]();

    expect(simulator["overNumber"]).toBe(2);
    // Bowler selected for next over (different from bowler-1 who bowled over 1)
    expect(simulator["currentBowlerId"]).toBe("team-2-bowler-2");
  });

  it("moves to second innings when innings completed", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).currentInningsId = "innings-1";
    (simulator as any).currentCycleNumber = 1;
    (simulator as any).inningsNumber = 1;
    (simulator as any).overNumber = 20;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: true,
      inningsCompleted: true,
      nextStrikerId: null,
      nextNonStrikerId: null,
      nextLastOverBowlerId: null,
    });

    // Mock seedStrikeStateFromDb to return innings 2 state
    prisma.innings.findFirst.mockResolvedValue(
      makeMockInnings({
        inningsNumber: 2,
        currentStrikerId: "striker-2",
        currentNonStrikerId: "nonstriker-2",
        lastOverBowlerId: null,
      }),
    );
    prisma.matchOver.findFirst.mockResolvedValue(null);
    prisma.delivery.findMany.mockResolvedValue([]);

    await simulator["tick"]();

    expect(simulator["inningsNumber"]).toBe(2);
    expect(simulator["overNumber"]).toBe(1);
    expect(simulator["running"]).toBe(true);
  });

  it("stops simulator when second innings completed", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).inningsNumber = 2;
    (simulator as any).overNumber = 20;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: true,
      inningsCompleted: true,
      nextStrikerId: null,
      nextNonStrikerId: null,
      nextLastOverBowlerId: null,
    });

    await simulator["tick"]();

    expect(simulator["running"]).toBe(false);
  });

  it("transitions without winnerTeamId when second innings ends in a tie", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).currentInningsId = "innings-2";
    (simulator as any).currentCycleNumber = 1;
    (simulator as any).inningsNumber = 2;
    (simulator as any).overNumber = 20;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: true,
      inningsCompleted: true,
      nextStrikerId: null,
      nextNonStrikerId: null,
      nextLastOverBowlerId: null,
    });

    // selectBowlerForCurrentOver (innings 2, bowling team 1) then transition (innings 1).
    prisma.innings.findFirst.mockImplementation(({ where }: any) => {
      if (where.inningsNumber === 2) {
        return { id: "innings-2", bowlingTeamId: "team-1" };
      }
      return { totalRuns: 100 };
    });
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.player.findMany.mockResolvedValue([
      { id: "team-1-bowler-1", teamId: "team-1", name: "Bowler 1", role: "BOWLER" },
    ]);
    // Innings 2: team 2 batting, team 1 bowling, both scored 100 (tie).
    prisma.innings.findUnique.mockResolvedValue({
      totalRuns: 100,
      battingTeamId: "team-2",
      bowlingTeamId: "team-1",
    });

    await simulator["tick"]();

    expect(cycleTransition.transition).toHaveBeenCalledTimes(1);
    const input = cycleTransition.transition.mock.calls[0][0];
    expect(input.matchId).toBe("match-1");
    expect(input.firstInningsBattingTeamId).toBe("team-2");
    expect(input.firstInningsBowlingTeamId).toBe("team-1");
    // Tie: winnerTeamId property must be absent entirely.
    expect("winnerTeamId" in input).toBe(false);
    expect(input.winnerTeamId).toBeUndefined();
    expect(simulator["running"]).toBe(false);
  });

  it("passes the winning team ID when the second-innings batting team wins", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).currentInningsId = "innings-2";
    (simulator as any).currentCycleNumber = 1;
    (simulator as any).inningsNumber = 2;
    (simulator as any).overNumber = 20;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: true,
      inningsCompleted: true,
      nextStrikerId: null,
      nextNonStrikerId: null,
      nextLastOverBowlerId: null,
    });

    prisma.innings.findFirst.mockImplementation(({ where }: any) => {
      if (where.inningsNumber === 2) {
        return { id: "innings-2", bowlingTeamId: "team-1" };
      }
      return { totalRuns: 100 };
    });
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.player.findMany.mockResolvedValue([
      { id: "team-1-bowler-1", teamId: "team-1", name: "Bowler 1", role: "BOWLER" },
    ]);
    // Innings 2: team 2 batting, team 1 bowling; team 2 scored 101 (reached target 101).
    prisma.innings.findUnique.mockResolvedValue({
      totalRuns: 101,
      battingTeamId: "team-2",
      bowlingTeamId: "team-1",
    });

    await simulator["tick"]();

    expect(cycleTransition.transition).toHaveBeenCalledTimes(1);
    const input = cycleTransition.transition.mock.calls[0][0];
    expect(input.winnerTeamId).toBe("team-2"); // chasing side wins
    expect(simulator["running"]).toBe(false);
  });

  it("passes the winning team ID when the defending team wins the second innings", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).currentInningsId = "innings-2";
    (simulator as any).currentCycleNumber = 1;
    (simulator as any).inningsNumber = 2;
    (simulator as any).overNumber = 20;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: true,
      inningsCompleted: true,
      nextStrikerId: null,
      nextNonStrikerId: null,
      nextLastOverBowlerId: null,
    });

    prisma.innings.findFirst.mockImplementation(({ where }: any) => {
      if (where.inningsNumber === 2) {
        return { id: "innings-2", bowlingTeamId: "team-1" };
      }
      return { totalRuns: 100 };
    });
    prisma.delivery.findMany.mockResolvedValue([]);
    prisma.player.findMany.mockResolvedValue([
      { id: "team-1-bowler-1", teamId: "team-1", name: "Bowler 1", role: "BOWLER" },
    ]);
    // Innings 2: team 2 batting, team 1 bowling; team 2 scored 99 (< 100), defending team 1 wins.
    prisma.innings.findUnique.mockResolvedValue({
      totalRuns: 99,
      battingTeamId: "team-2",
      bowlingTeamId: "team-1",
    });

    await simulator["tick"]();

    expect(cycleTransition.transition).toHaveBeenCalledTimes(1);
    const input = cycleTransition.transition.mock.calls[0][0];
    expect(input.winnerTeamId).toBe("team-1"); // defending side wins
    expect(simulator["running"]).toBe(false);
  });

  it("stops safely when first innings completes but no second innings exists yet", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).inningsNumber = 1;
    (simulator as any).overNumber = 20;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: true,
      inningsCompleted: true,
      nextStrikerId: null,
      nextNonStrikerId: null,
      nextLastOverBowlerId: null,
    });

    // Innings 1 completed, but no innings 2 exists yet (cycle transition not yet run)
    prisma.innings.findFirst.mockResolvedValue(null);

    await simulator["tick"]();

    // Simulator should stop safely, not attempt to load a non-existent innings 2
    expect(simulator["running"]).toBe(false);
    expect(simulator["timer"]).toBeNull();
  });

  it("reuses current over's bowler when deliveries exist in over", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).inningsNumber = 1;
    (simulator as any).overNumber = 1;
    (simulator as any).running = true;

    // Over 1 already has deliveries by bowler-1
    prisma.delivery.findMany.mockResolvedValue([
      { bowlerId: "team-2-bowler-1" },
    ]);

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: false,
      inningsCompleted: false,
      nextStrikerId: "striker-1",
      nextNonStrikerId: "nonstriker-1",
      nextLastOverBowlerId: null,
    });

    await simulator["tick"]();

    const callArgs = deliveries.persist.mock.calls[0][0];
    expect(callArgs.bowlerId).toBe("team-2-bowler-1");
  });

  it("selects different bowler for new over (no consecutive overs)", async () => {
    // Set up state as if over 1 just completed with bowler-1, and bowler-2
    // selected for over 2 (no consecutive overs)
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-2";
    (simulator as any).inningsNumber = 1;
    (simulator as any).overNumber = 2;
    (simulator as any).running = true;

    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: false,
      inningsCompleted: false,
      nextStrikerId: "striker-1",
      nextNonStrikerId: "nonstriker-1",
      nextLastOverBowlerId: null,
    });

    await simulator["tick"]();

    const callArgs = deliveries.persist.mock.calls[0][0];
    expect(callArgs.bowlerId).toBe("team-2-bowler-2"); // different from bowler-1
  });

  it("stops safely when strike state reconstruction fails", async () => {
    prisma.innings.findFirst.mockResolvedValue(
      makeMockInnings({
        currentStrikerId: null,
        currentNonStrikerId: null,
      }),
    );
    // delivery.findMany throws - reconstructStrikeStateFromLedger catches it
    prisma.delivery.findMany.mockRejectedValue(new Error("DB connection lost"));

    await simulator.start();

    expect(simulator["running"]).toBe(false);
  });

  it("refreshes strike state from DB after conflict error", async () => {
    (simulator as any).currentStrikerId = "striker-1";
    (simulator as any).currentNonStrikerId = "nonstriker-1";
    (simulator as any).currentBowlerId = "team-2-bowler-1";
    (simulator as any).inningsNumber = 1;
    (simulator as any).overNumber = 1;
    (simulator as any).running = true;

    const conflictError = new Error("conflict");
    (conflictError as any).code = "CONFLICT";
    deliveries.persist.mockRejectedValue(conflictError);

    prisma.innings.findFirst.mockResolvedValue(
      makeMockInnings({
        currentStrikerId: "refreshed-striker",
        currentNonStrikerId: "refreshed-nonstriker",
        lastOverBowlerId: null,
      }),
    );

    await simulator["tick"]();

    // State refreshed from DB after conflict
    expect(simulator["currentStrikerId"]).toBe("refreshed-striker");
    expect(simulator["currentNonStrikerId"]).toBe("refreshed-nonstriker");
  });
});
