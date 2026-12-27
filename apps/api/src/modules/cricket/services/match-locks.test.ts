import { describe, expect, it } from "vitest";

import { MatchOverStatus, type PrismaClient } from "../../../../generated/prisma/client.js";

import { lockCurrentMatchOver, LockedCurrentOver } from "./match-locks.js";

function createPrismaDouble() {
  let queryRawImpl:
    | ((_query: unknown, ..._params: unknown[]) => unknown[] | Promise<unknown[]>)
    | null = null;

  const prisma = {
    $queryRaw: async (_query: unknown, ..._params: unknown[]): Promise<unknown[]> => {
      if (queryRawImpl) {
        return queryRawImpl(_query, ..._params);
      }
      return [];
    },
  } as unknown as PrismaClient;

  return {
    prisma,
    setQueryRawImpl: (
      fn: (_query: unknown, ..._params: unknown[]) => unknown[] | Promise<unknown[]>,
    ) => {
      queryRawImpl = fn;
    },
  };
}

function makeLockedRow(overrides: Partial<LockedCurrentOver> = {}): LockedCurrentOver {
  return {
    matchId: "match-1",
    homeTeamId: "home-1",
    awayTeamId: "away-1",
    oversLimit: 20,
    currentCycleNumber: 1,
    cycleId: "cycle-1",
    inningsId: "innings-1",
    inningsNumber: 1,
    inningsStatus: "LIVE",
    inningsTotalRuns: 0,
    inningsWickets: 0,
    inningsLegalBalls: 0,
    targetRuns: null,
    currentStrikerId: null,
    currentNonStrikerId: null,
    lastOverBowlerId: null,
    battingTeamId: "home-1",
    bowlingTeamId: "away-1",
    overId: "over-1",
    overNumber: 1,
    overStatus: MatchOverStatus.OPEN,
    overTotalRuns: 0,
    overLegalBalls: 0,
    overStartedAt: null,
    ...overrides,
  };
}

describe("lockCurrentMatchOver", () => {
  it("returns null strike state when innings has no persisted strike data", async () => {
    const { prisma, setQueryRawImpl } = createPrismaDouble();
    setQueryRawImpl(() => [makeLockedRow()]);

    const result = await lockCurrentMatchOver(prisma, "match-1", 1, 1);

    expect(result.currentStrikerId).toBeNull();
    expect(result.currentNonStrikerId).toBeNull();
    expect(result.lastOverBowlerId).toBeNull();
  });

  it("returns populated strike state when innings has strike data", async () => {
    const { prisma, setQueryRawImpl } = createPrismaDouble();
    setQueryRawImpl(() => [
      makeLockedRow({
        currentStrikerId: "player-a",
        currentNonStrikerId: "player-b",
        lastOverBowlerId: "player-c",
      }),
    ]);

    const result = await lockCurrentMatchOver(prisma, "match-1", 1, 1);

    expect(result.currentStrikerId).toBe("player-a");
    expect(result.currentNonStrikerId).toBe("player-b");
    expect(result.lastOverBowlerId).toBe("player-c");
  });

  it("returns partial strike state when only some fields are set", async () => {
    const { prisma, setQueryRawImpl } = createPrismaDouble();
    setQueryRawImpl(() => [
      makeLockedRow({
        currentStrikerId: "player-a",
        currentNonStrikerId: null,
        lastOverBowlerId: null,
      }),
    ]);

    const result = await lockCurrentMatchOver(prisma, "match-1", 1, 1);

    expect(result.currentStrikerId).toBe("player-a");
    expect(result.currentNonStrikerId).toBeNull();
    expect(result.lastOverBowlerId).toBeNull();
  });

  it("throws NOT_FOUND when no matching over exists", async () => {
    const { prisma, setQueryRawImpl } = createPrismaDouble();
    setQueryRawImpl(() => []);

    await expect(
      lockCurrentMatchOver(prisma, "match-1", 1, 1),
    ).rejects.toThrow("The requested over is not part of the active match cycle.");
  });
});
