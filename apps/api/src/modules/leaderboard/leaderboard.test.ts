import { describe, expect, it } from "vitest";

import type { PrismaClient } from "../../../generated/prisma/client.js";
import { LeaderboardService } from "./leaderboard.service.js";

function createPrismaDouble(): PrismaClient {
  return {
    $queryRaw: async (): Promise<unknown[]> => {
      return [];
    },
  } as unknown as PrismaClient;
}

describe("leaderboard service", () => {
  it("match leaderboard returns empty array when no settled predictions", async () => {
    const prisma = createPrismaDouble();
    const service = new LeaderboardService(prisma);
    const entries = await service.matchLeaderboard("match-1");
    expect(entries).toEqual([]);
  });

  it("global leaderboard returns empty array when no settled predictions", async () => {
    const prisma = createPrismaDouble();
    const service = new LeaderboardService(prisma);
    const entries = await service.globalLeaderboard();
    expect(entries).toEqual([]);
  });
});
