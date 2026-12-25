import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

import type { PrismaClient } from "../../../generated/prisma/client.js";
import { createApiApp } from "../../app/api-app.js";
import { MatchService } from "./matches.service.js";
import { createMatchesRouter } from "./matches.routes.js";

const jwtConfig = { secret: "a".repeat(32), expiresIn: "1h" };

interface StoredMatch {
  id: string;
  slug: string;
  status: string;
  isDemo: boolean;
  currentCycleNumber: number;
  format: string;
  oversLimit: number;
  homeTeamId: string;
  awayTeamId: string;
  homeTeamName: string;
  homeTeamShortName: string;
  awayTeamName: string;
  awayTeamShortName: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredDelivery {
  id: string;
  matchId: string;
  inningsId: string;
  overId: string;
  seq: bigint;
  overNumber: number;
  legalBallNumber: number | null;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batRuns: number;
  extraRuns: number;
  extraType: string;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  createdAt: Date;
}

interface StoredInnings {
  id: string;
  cycleId: string;
  inningsNumber: number;
}

interface StoredCycle {
  id: string;
  cycleNumber: number;
}

function createPrismaDouble() {
  const matches = new Map<string, StoredMatch>();
  const deliveries = new Map<string, StoredDelivery[]>();
  const inningsById = new Map<string, StoredInnings>();
  const cyclesById = new Map<string, StoredCycle>();

  const prisma = {
    match: {
      findMany: async () => {
        return [...matches.values()].map((m) => ({
          id: m.id,
          slug: m.slug,
          status: m.status,
          isDemo: m.isDemo,
          currentCycleNumber: m.currentCycleNumber,
          format: m.format,
          oversLimit: m.oversLimit,
          homeTeam: {
            id: m.homeTeamId,
            name: m.homeTeamName,
            shortName: m.homeTeamShortName,
          },
          awayTeam: {
            id: m.awayTeamId,
            name: m.awayTeamName,
            shortName: m.awayTeamShortName,
          },
          createdAt: m.createdAt,
        }));
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const m = matches.get(where.id);
        if (!m) return null;
        return {
          id: m.id,
          slug: m.slug,
          status: m.status,
          isDemo: m.isDemo,
          currentCycleNumber: m.currentCycleNumber,
          format: m.format,
          oversLimit: m.oversLimit,
          homeTeamId: m.homeTeamId,
          awayTeamId: m.awayTeamId,
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
        };
      },
    },
    delivery: {
      findMany: async ({ where, orderBy, include }: any) => {
        const matchId = where?.matchId;
        const since = where?.seq?.gt ?? 0n;
        const all = deliveries.get(matchId) ?? [];
        const filtered = all.filter((d) => d.seq > since);
        if (orderBy?.seq === "asc") {
          filtered.sort((a, b) => (a.seq < b.seq ? -1 : a.seq > b.seq ? 1 : 0));
        }
        return filtered.map((d) => {
          const innings = inningsById.get(d.inningsId);
          const cycle = innings ? cyclesById.get(innings.cycleId) : undefined;
          return {
            id: d.id,
            matchId: d.matchId,
            inningsId: d.inningsId,
            overId: d.overId,
            seq: d.seq,
            overNumber: d.overNumber,
            legalBallNumber: d.legalBallNumber,
            strikerId: d.strikerId,
            nonStrikerId: d.nonStrikerId,
            bowlerId: d.bowlerId,
            batRuns: d.batRuns,
            extraRuns: d.extraRuns,
            totalRuns: d.totalRuns,
            isLegal: d.isLegal,
            isWicket: d.isWicket,
            createdAt: d.createdAt,
            innings: {
              inningsNumber: innings?.inningsNumber ?? 0,
              cycle: { cycleNumber: cycle?.cycleNumber ?? 0 },
            },
          };
        });
      },
    },
  } as unknown as PrismaClient;

  return {
    prisma,
    matches,
    deliveries,
    inningsById,
    cyclesById,
  };
}

async function start(app: express.Express): Promise<{ baseUrl: string; server: Server }> {
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}`, server };
}

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  })));
});

describe("match listing", () => {
  it("returns public match summaries including demo match", async () => {
    const { prisma, matches } = createPrismaDouble();
    matches.set("demo-1", {
      id: "demo-1",
      slug: "demo-match",
      status: "LIVE",
      isDemo: true,
      currentCycleNumber: 1,
      format: "T20",
      oversLimit: 20,
      homeTeamId: "team-home",
      awayTeamId: "team-away",
      homeTeamName: "Home",
      homeTeamShortName: "HM",
      awayTeamName: "Away",
      awayTeamShortName: "AW",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    });
    matches.set("match-2", {
      id: "match-2",
      slug: "league-match",
      status: "SCHEDULED",
      isDemo: false,
      currentCycleNumber: 1,
      format: "T20",
      oversLimit: 20,
      homeTeamId: "team-home",
      awayTeamId: "team-away",
      homeTeamName: "Home",
      homeTeamShortName: "HM",
      awayTeamName: "Away",
      awayTeamShortName: "AW",
      createdAt: new Date("2026-01-02T00:00:00Z"),
      updatedAt: new Date("2026-01-02T00:00:00Z"),
    });

    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/matches`);
    expect(response.status).toBe(200);
    const body = await response.json() as { matches: Array<{ slug: string; isDemo: boolean; homeTeam: { name: string; shortName: string }; awayTeam: { name: string; shortName: string } }> };
    expect(body.matches).toHaveLength(2);
    // Demo match first
    expect(body.matches[0].slug).toBe("demo-match");
    expect(body.matches[0].isDemo).toBe(true);
    expect(body.matches[1].slug).toBe("league-match");
    expect(body.matches[1].isDemo).toBe(false);
    expect(body.matches[0].homeTeam).toMatchObject({ name: "Home", shortName: "HM" });
    expect(body.matches[0].awayTeam).toMatchObject({ name: "Away", shortName: "AW" });
  });

  it("returns empty list when no matches exist", async () => {
    const { prisma } = createPrismaDouble();
    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/matches`);
    expect(response.status).toBe(200);
    const body = await response.json() as { matches: Array<{ slug: string; isDemo: boolean; homeTeam: { name: string; shortName: string }; awayTeam: { name: string; shortName: string } }> };
    expect(body.matches).toEqual([]);
  });
});

describe("ball replay", () => {
  it("returns committed balls after since in ascending sequence order", async () => {
    const { prisma, deliveries, inningsById, cyclesById, matches } = createPrismaDouble();
    matches.set("match-1", {
      id: "match-1",
      slug: "test-match",
      status: "LIVE",
      isDemo: true,
      currentCycleNumber: 1,
      format: "T20",
      oversLimit: 20,
      homeTeamId: "team-home",
      awayTeamId: "team-away",
      homeTeamName: "Home",
      homeTeamShortName: "HM",
      awayTeamName: "Away",
      awayTeamShortName: "AW",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    cyclesById.set("cycle-1", { id: "cycle-1", cycleNumber: 1 });
    inningsById.set("innings-1", { id: "innings-1", cycleId: "cycle-1", inningsNumber: 1 });

    deliveries.set("match-1", [
      {
        id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 1n, overNumber: 1, legalBallNumber: 1, strikerId: "s1", nonStrikerId: "s2",
        bowlerId: "b1", batRuns: 4, extraRuns: 0, extraType: "NONE", totalRuns: 4,
        isLegal: true, isWicket: false, createdAt: new Date(),
      },
      {
        id: "d2", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 2n, overNumber: 1, legalBallNumber: null, strikerId: "s1", nonStrikerId: "s2",
        bowlerId: "b1", batRuns: 0, extraRuns: 1, extraType: "WIDE", totalRuns: 1,
        isLegal: false, isWicket: false, createdAt: new Date(),
      },
      {
        id: "d3", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 3n, overNumber: 1, legalBallNumber: 2, strikerId: "s1", nonStrikerId: "s2",
        bowlerId: "b1", batRuns: 1, extraRuns: 0, extraType: "NONE", totalRuns: 1,
        isLegal: true, isWicket: false, createdAt: new Date(),
      },
    ]);

    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/matches/match-1/balls?since=0`);
    expect(response.status).toBe(200);
    const body = await response.json() as { balls: Array<{ seq: number; matchId: string; ball: unknown; type: string }> };
    expect(body.balls).toHaveLength(3);
    expect(body.balls[0].seq).toBe(1);
    expect(body.balls[1].seq).toBe(2);
    expect(body.balls[2].seq).toBe(3);
    // Ball numbers within over count all deliveries including wides
    expect(body.balls[0].ball).toMatchObject({ innings: 1, over: 1, ball: 1, batRuns: 4, isLegal: true, cycleNumber: 1 });
    expect(body.balls[1].ball).toMatchObject({ innings: 1, over: 1, ball: 2, batRuns: 0, extraRuns: 1, isLegal: false, cycleNumber: 1 });
    expect(body.balls[2].ball).toMatchObject({ innings: 1, over: 1, ball: 3, batRuns: 1, isLegal: true, cycleNumber: 1 });
    expect(body.balls[0].type).toBe("ball");
    expect(body.balls[0].matchId).toBe("match-1");
  });

  it("returns empty array when since is at or beyond the latest sequence", async () => {
    const { prisma, deliveries, inningsById, cyclesById, matches } = createPrismaDouble();
    matches.set("match-1", {
      id: "match-1", slug: "test-match", status: "LIVE", isDemo: true,
      currentCycleNumber: 1, format: "T20", oversLimit: 20,
      homeTeamId: "team-home", awayTeamId: "team-away",
      homeTeamName: "Home", homeTeamShortName: "HM",
      awayTeamName: "Away", awayTeamShortName: "AW",
      createdAt: new Date(), updatedAt: new Date(),
    });
    cyclesById.set("cycle-1", { id: "cycle-1", cycleNumber: 1 });
    inningsById.set("innings-1", { id: "innings-1", cycleId: "cycle-1", inningsNumber: 1 });
    deliveries.set("match-1", [
      {
        id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 1n, overNumber: 1, legalBallNumber: 1, strikerId: "s1", nonStrikerId: "s2",
        bowlerId: "b1", batRuns: 0, extraRuns: 0, extraType: "NONE", totalRuns: 0,
        isLegal: true, isWicket: false, createdAt: new Date(),
      },
    ]);

    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/matches/match-1/balls?since=1`);
    expect(response.status).toBe(200);
    const body = await response.json() as { balls: Array<{ seq: number; matchId: string; ball: unknown; type: string }> };
    expect(body.balls).toEqual([]);
  });

  it("defaults since to 0 when not provided", async () => {
    const { prisma, deliveries, inningsById, cyclesById, matches } = createPrismaDouble();
    matches.set("match-1", {
      id: "match-1", slug: "test-match", status: "LIVE", isDemo: true,
      currentCycleNumber: 1, format: "T20", oversLimit: 20,
      homeTeamId: "team-home", awayTeamId: "team-away",
      homeTeamName: "Home", homeTeamShortName: "HM",
      awayTeamName: "Away", awayTeamShortName: "AW",
      createdAt: new Date(), updatedAt: new Date(),
    });
    cyclesById.set("cycle-1", { id: "cycle-1", cycleNumber: 1 });
    inningsById.set("innings-1", { id: "innings-1", cycleId: "cycle-1", inningsNumber: 1 });
    deliveries.set("match-1", [
      {
        id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 1n, overNumber: 1, legalBallNumber: 1, strikerId: "s1", nonStrikerId: "s2",
        bowlerId: "b1", batRuns: 0, extraRuns: 0, extraType: "NONE", totalRuns: 0,
        isLegal: true, isWicket: false, createdAt: new Date(),
      },
    ]);

    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/matches/match-1/balls`);
    expect(response.status).toBe(200);
    const body = await response.json() as { balls: Array<{ seq: number; matchId: string; ball: unknown; type: string }> };
    expect(body.balls).toHaveLength(1);
  });

  it("returns 422 for invalid since parameter", async () => {
    const { prisma } = createPrismaDouble();
    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/matches/match-1/balls?since=abc`);
    expect(response.status).toBe(422);
    const body = await response.json() as { error: { code: string } };
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 for non-existent match", async () => {
    const { prisma } = createPrismaDouble();
    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/matches/nonexistent/balls`);
    expect(response.status).toBe(404);
  });

  it("preserves absolute ball numbers when replay resumes within an over", async () => {
    const { prisma, deliveries, inningsById, cyclesById, matches } = createPrismaDouble();
    matches.set("match-1", {
      id: "match-1",
      slug: "test-match",
      status: "LIVE",
      isDemo: true,
      currentCycleNumber: 1,
      format: "T20",
      oversLimit: 20,
      homeTeamId: "team-home",
      awayTeamId: "team-away",
      homeTeamName: "Home",
      homeTeamShortName: "HM",
      awayTeamName: "Away",
      awayTeamShortName: "AW",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    cyclesById.set("cycle-1", { id: "cycle-1", cycleNumber: 1 });
    inningsById.set("innings-1", { id: "innings-1", cycleId: "cycle-1", inningsNumber: 1 });

    // Five deliveries in the same innings and same over, including a wide.
    deliveries.set("match-1", [
      { id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1", seq: 1n, overNumber: 1, legalBallNumber: 1, strikerId: "s1", nonStrikerId: "s2", bowlerId: "b1", batRuns: 0, extraRuns: 0, extraType: "NONE", totalRuns: 0, isLegal: true, isWicket: false, createdAt: new Date() },
      { id: "d2", matchId: "match-1", inningsId: "innings-1", overId: "over-1", seq: 2n, overNumber: 1, legalBallNumber: 2, strikerId: "s1", nonStrikerId: "s2", bowlerId: "b1", batRuns: 0, extraRuns: 0, extraType: "NONE", totalRuns: 0, isLegal: true, isWicket: false, createdAt: new Date() },
      { id: "d3", matchId: "match-1", inningsId: "innings-1", overId: "over-1", seq: 3n, overNumber: 1, legalBallNumber: null, strikerId: "s1", nonStrikerId: "s2", bowlerId: "b1", batRuns: 0, extraRuns: 1, extraType: "WIDE", totalRuns: 1, isLegal: false, isWicket: false, createdAt: new Date() },
      { id: "d4", matchId: "match-1", inningsId: "innings-1", overId: "over-1", seq: 4n, overNumber: 1, legalBallNumber: 3, strikerId: "s1", nonStrikerId: "s2", bowlerId: "b1", batRuns: 4, extraRuns: 0, extraType: "NONE", totalRuns: 4, isLegal: true, isWicket: false, createdAt: new Date() },
      { id: "d5", matchId: "match-1", inningsId: "innings-1", overId: "over-1", seq: 5n, overNumber: 1, legalBallNumber: 4, strikerId: "s1", nonStrikerId: "s2", bowlerId: "b1", batRuns: 1, extraRuns: 0, extraType: "NONE", totalRuns: 1, isLegal: true, isWicket: false, createdAt: new Date() },
    ]);

    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    // Replay resumes after seq=2.
    const response = await fetch(`${started.baseUrl}/api/matches/match-1/balls?since=2`);
    expect(response.status).toBe(200);
    const body = await response.json() as { balls: Array<{ seq: number; matchId: string; ball: unknown; type: string }> };
    expect(body.balls).toHaveLength(3);
    expect(body.balls[0].seq).toBe(3);
    expect(body.balls[1].seq).toBe(4);
    expect(body.balls[2].seq).toBe(5);
    // Absolute ball numbers: every delivery counts, including the wide.
    expect(body.balls[0].ball).toMatchObject({ innings: 1, over: 1, ball: 3, extraRuns: 1, isLegal: false });
    expect(body.balls[1].ball).toMatchObject({ innings: 1, over: 1, ball: 4, batRuns: 4, isLegal: true });
    expect(body.balls[2].ball).toMatchObject({ innings: 1, over: 1, ball: 5, batRuns: 1, isLegal: true });
  });

  it("detects unsafe sequence values instead of returning corrupted numbers", async () => {
    const { prisma, deliveries, inningsById, cyclesById, matches } = createPrismaDouble();
    matches.set("match-1", {
      id: "match-1",
      slug: "test-match",
      status: "LIVE",
      isDemo: true,
      currentCycleNumber: 1,
      format: "T20",
      oversLimit: 20,
      homeTeamId: "team-home",
      awayTeamId: "team-away",
      homeTeamName: "Home",
      homeTeamShortName: "HM",
      awayTeamName: "Away",
      awayTeamShortName: "AW",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    cyclesById.set("cycle-1", { id: "cycle-1", cycleNumber: 1 });
    inningsById.set("innings-1", { id: "innings-1", cycleId: "cycle-1", inningsNumber: 1 });

    // Number.MAX_SAFE_INTEGER + 1 is not a safe integer.
    const unsafeSeq = BigInt(Number.MAX_SAFE_INTEGER) + 1n;
    deliveries.set("match-1", [
      {
        id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: unsafeSeq, overNumber: 1, legalBallNumber: 1, strikerId: "s1", nonStrikerId: "s2",
        bowlerId: "b1", batRuns: 0, extraRuns: 0, extraType: "NONE", totalRuns: 0,
        isLegal: true, isWicket: false, createdAt: new Date(),
      },
    ]);

    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/matches/match-1/balls?since=0`);
    expect(response.status).toBe(500);
  });
});
