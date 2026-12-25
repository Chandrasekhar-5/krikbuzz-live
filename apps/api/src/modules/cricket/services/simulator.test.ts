import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { PrismaClient } from "../../../../generated/prisma/client.js";
import { SimulatorService } from "./simulator.service.js";
import { DeliveryPersistenceService } from "./delivery-persistence.service.js";

interface MockPrismaClient {
  simulatorLease: {
    findUnique: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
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
      delete: vi.fn(),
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

describe("SimulatorService", () => {
  let prisma: MockPrismaClient;
  let deliveries: DeliveryPersistenceService & {
    persist: ReturnType<typeof vi.fn>;
  };
  let simulator: SimulatorService;

  beforeEach(() => {
    prisma = createMockPrisma();
    deliveries = createMockDeliveryService();
    prisma.simulatorLease.findUnique.mockResolvedValue(null);
    prisma.simulatorLease.create.mockResolvedValue({
      matchId: "match-1",
      ownerId: "simulator-1",
      expiresAt: new Date(),
      updatedAt: new Date(),
    });
    prisma.simulatorLease.update.mockResolvedValue({});
    prisma.simulatorLease.delete.mockResolvedValue({});
    const players = [
      { id: "team-1-striker-1", teamId: "team-1", name: "Striker 1", role: "BATTER" },
      { id: "team-1-nonStriker-1", teamId: "team-1", name: "Non Striker 1", role: "BATTER" },
      { id: "team-2-bowler-1", teamId: "team-2", name: "Bowler 1", role: "BOWLER" },
    ];
    prisma.player.findMany.mockImplementation(({ where }: { where: { teamId: string } }) => {
      const teamId = where.teamId;
      return Promise.resolve(
        players.filter((p) => p.teamId === teamId)
      );
    });

    simulator = new SimulatorService(prisma as unknown as PrismaClient, deliveries, {
      matchId: "match-1",
      strikerTeamId: "team-1",
      bowlerTeamId: "team-2",
      deliveryIntervalMs: 100,
    });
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

  it("does not start if already running", async () => {
    await simulator.start();
    await expect(simulator.start()).resolves.toBeUndefined();
    expect(simulator["running"]).toBe(true);
  });

  it("uses DeliveryPersistenceService to persist deliveries on tick", async () => {
    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: false,
      inningsCompleted: false,
    } as any);

    await simulator.start();

    // Manually trigger the tick by calling tick() directly
    await simulator["tick"]();

    expect(deliveries.persist).toHaveBeenCalledTimes(1);
    const callArgs = deliveries.persist.mock.calls[0][0];
    expect(callArgs.matchId).toBe("match-1");
    expect(callArgs.strikerId).toMatch(/^team-1-/);
    expect(callArgs.nonStrikerId).toMatch(/^team-1-/);
    expect(callArgs.nonStrikerId).not.toBe(callArgs.strikerId);
    expect(callArgs.bowlerId).toBe("team-2-bowler-1");

    await simulator.stop();
  });

  it("advances to next over when current over is completed", async () => {
    deliveries.persist
      .mockResolvedValueOnce({
        deliveryId: "delivery-1",
        sequence: 1n,
        overCompleted: true,
        inningsCompleted: false,
      } as any)
      .mockResolvedValueOnce({
        deliveryId: "delivery-2",
        sequence: 2n,
        overCompleted: true,
        inningsCompleted: false,
      } as any);

    await simulator.start();

    // Manually trigger ticks
    await simulator["tick"]();
    await simulator["tick"]();

    await simulator.stop();

    expect(deliveries.persist).toHaveBeenCalledTimes(2);
    const secondCall = deliveries.persist.mock.calls[1][0];
    expect(secondCall.overNumber).toBe(2);
  });

  it("releases lease on stop", async () => {
    await simulator.start();
    await simulator.stop();

    expect(prisma.simulatorLease.delete).toHaveBeenCalledWith({
      where: { matchId: "match-1" },
    });
  });

  it("throws if lease is already held by another worker", async () => {
    const now = new Date();
    prisma.simulatorLease.findUnique.mockResolvedValue({
      matchId: "match-1",
      ownerId: "simulator-2",
      expiresAt: new Date(now.getTime() + 30_000),
      updatedAt: now,
    });

    await expect(simulator.start()).rejects.toThrow(
      "Simulator lease already held by another worker."
    );
  });

  it("takes over expired lease", async () => {
    const now = new Date();
    prisma.simulatorLease.findUnique.mockResolvedValue({
      matchId: "match-1",
      ownerId: "simulator-2",
      expiresAt: new Date(now.getTime() - 1000), // expired
      updatedAt: now,
    });
    deliveries.persist.mockResolvedValue({
      deliveryId: "delivery-1",
      sequence: 1n,
      overCompleted: false,
      inningsCompleted: false,
    } as any);

    await simulator.start();
    expect(simulator["running"]).toBe(true);
    expect(prisma.simulatorLease.update).toHaveBeenCalledWith({
      where: { matchId: "match-1" },
      data: {
        expiresAt: expect.any(Date),
        updatedAt: expect.any(Date),
      },
    });
  });
});
