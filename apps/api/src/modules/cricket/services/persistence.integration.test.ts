import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  ExtraType,
  InningsStatus,
  MatchCycleStatus,
  MatchOverStatus,
  MatchStatus,
} from "../../../../generated/prisma/client.js";
import { createPrismaClient } from "../../../db/prisma.js";

import { CycleTransitionService } from "./cycle-transition.service.js";
import { DeliveryPersistenceService } from "./delivery-persistence.service.js";
import { PredictionService, PredictionSettlementService } from "./prediction.service.js";

const integrationEnabled = process.env.RUN_POSTGRES_INTEGRATION === "1"
  && Boolean(process.env.DATABASE_URL);
const postgresDescribe = integrationEnabled ? describe : describe.skip;

const databaseUrl = process.env.DATABASE_URL ?? "postgresql://unused:unused@localhost:5432/unused";
const prisma = createPrismaClient(databaseUrl);

interface Fixture {
  matchId: string;
  cycleId: string;
  inningsId: string;
  overId: string;
  battingTeamId: string;
  bowlingTeamId: string;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  userId: string;
  otherUserId: string;
  teamIds: string[];
  playerIds: string[];
  userIds: string[];
}

async function createFixture(options: { demo?: boolean; completedSecondInnings?: boolean } = {}): Promise<Fixture> {
  const suffix = crypto.randomUUID();
  const batting = await prisma.team.create({ data: { name: `Batting ${suffix}`, shortName: "BAT" } });
  const bowling = await prisma.team.create({ data: { name: `Bowling ${suffix}`, shortName: "BWL" } });
  const [striker, nonStriker] = await Promise.all([
    prisma.player.create({ data: { teamId: batting.id, name: `Striker ${suffix}`, role: "BATTER" } }),
    prisma.player.create({ data: { teamId: batting.id, name: `Non striker ${suffix}`, role: "BATTER" } }),
  ]);
  const bowler = await prisma.player.create({ data: { teamId: bowling.id, name: `Bowler ${suffix}`, role: "BOWLER" } });
  const [user, otherUser] = await Promise.all([
    prisma.user.create({ data: { name: `User ${suffix}`, email: `user-${suffix}@example.test`, passwordHash: "hash" } }),
    prisma.user.create({ data: { name: `Other ${suffix}`, email: `other-${suffix}@example.test`, passwordHash: "hash" } }),
  ]);
  const match = await prisma.match.create({
    data: {
      slug: `integration-${suffix}`,
      homeTeamId: batting.id,
      awayTeamId: bowling.id,
      format: "T20",
      oversLimit: 20,
      status: MatchStatus.LIVE,
      isDemo: options.demo ?? false,
    },
  });
  await prisma.matchSquad.createMany({
    data: [
      { matchId: match.id, playerId: striker.id, isPlaying: true, battingOrder: 1 },
      { matchId: match.id, playerId: nonStriker.id, isPlaying: true, battingOrder: 2 },
      { matchId: match.id, playerId: bowler.id, isPlaying: true, battingOrder: 1 },
    ],
  });
  const cycle = await prisma.matchCycle.create({
    data: { matchId: match.id, cycleNumber: 1, status: MatchCycleStatus.LIVE, startedAt: new Date() },
  });
  const innings = await prisma.innings.create({
    data: {
      cycleId: cycle.id,
      inningsNumber: 1,
      battingTeamId: batting.id,
      bowlingTeamId: bowling.id,
      status: InningsStatus.LIVE,
    },
  });
  const over = await prisma.matchOver.create({
    data: { inningsId: innings.id, overNumber: 1, status: MatchOverStatus.PENDING },
  });

  if (options.completedSecondInnings) {
    await prisma.innings.create({
      data: {
        cycleId: cycle.id,
        inningsNumber: 2,
        battingTeamId: bowling.id,
        bowlingTeamId: batting.id,
        status: InningsStatus.COMPLETED,
        completedAt: new Date(),
      },
    });
  }

  return {
    matchId: match.id,
    cycleId: cycle.id,
    inningsId: innings.id,
    overId: over.id,
    battingTeamId: batting.id,
    bowlingTeamId: bowling.id,
    strikerId: striker.id,
    nonStrikerId: nonStriker.id,
    bowlerId: bowler.id,
    userId: user.id,
    otherUserId: otherUser.id,
    teamIds: [batting.id, bowling.id],
    playerIds: [striker.id, nonStriker.id, bowler.id],
    userIds: [user.id, otherUser.id],
  };
}

async function destroyFixture(fixture: Fixture): Promise<void> {
  const overIds = (await prisma.matchOver.findMany({
    where: { innings: { cycle: { matchId: fixture.matchId } } },
    select: { id: true },
  })).map(({ id }) => id);
  await prisma.outboxEvent.deleteMany({ where: { matchId: fixture.matchId } });
  await prisma.predictionSettlement.deleteMany({ where: { prediction: { matchOverId: { in: overIds } } } });
  await prisma.prediction.deleteMany({ where: { matchOverId: { in: overIds } } });
  await prisma.delivery.deleteMany({ where: { matchId: fixture.matchId } });
  await prisma.matchOver.deleteMany({ where: { id: { in: overIds } } });
  await prisma.innings.deleteMany({ where: { cycle: { matchId: fixture.matchId } } });
  await prisma.matchCycle.deleteMany({ where: { matchId: fixture.matchId } });
  await prisma.matchSquad.deleteMany({ where: { matchId: fixture.matchId } });
  await prisma.match.delete({ where: { id: fixture.matchId } });
  await prisma.user.deleteMany({ where: { id: { in: fixture.userIds } } });
  await prisma.player.deleteMany({ where: { id: { in: fixture.playerIds } } });
  await prisma.team.deleteMany({ where: { id: { in: fixture.teamIds } } });
}

function deliveryInput(fixture: Fixture) {
  return {
    matchId: fixture.matchId,
    inningsNumber: 1 as const,
    overNumber: 1,
    strikerId: fixture.strikerId,
    nonStrikerId: fixture.nonStrikerId,
    bowlerId: fixture.bowlerId,
    batRuns: 1,
    extraRuns: 0,
    extraType: ExtraType.NONE,
  };
}

postgresDescribe("PostgreSQL cricket persistence", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("serializes concurrent delivery writers and allocates consecutive match sequences", async () => {
    const fixture = await createFixture();
    try {
      const service = new DeliveryPersistenceService(prisma);
      const results = await Promise.all([
        service.persist(deliveryInput(fixture)),
        service.persist(deliveryInput(fixture)),
      ]);
      expect(results.map(({ sequence }) => sequence).sort()).toEqual([1n, 2n]);
      expect(await prisma.delivery.count({ where: { matchId: fixture.matchId } })).toBe(2);
      expect((await prisma.match.findUniqueOrThrow({ where: { id: fixture.matchId } })).currentSeq).toBe(2n);
    } finally {
      await destroyFixture(fixture);
    }
  });

  it("accepts exactly one of two concurrent duplicate predictions", async () => {
    const fixture = await createFixture();
    try {
      const service = new PredictionService(prisma);
      const outcomes = await Promise.allSettled([
        service.submit({ matchId: fixture.matchId, userId: fixture.userId, inningsNumber: 1, overNumber: 1, bucket: "6-10" }),
        service.submit({ matchId: fixture.matchId, userId: fixture.userId, inningsNumber: 1, overNumber: 1, bucket: "6-10" }),
      ]);
      expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
      expect(await prisma.prediction.count({ where: { matchOverId: fixture.overId } })).toBe(1);
    } finally {
      await destroyFixture(fixture);
    }
  });

  it("serializes a prediction race with the first delivery on the same MatchOver row", async () => {
    const fixture = await createFixture();
    try {
      const deliveries = new DeliveryPersistenceService(prisma);
      const predictions = new PredictionService(prisma);
      const outcomes = await Promise.allSettled([
        deliveries.persist(deliveryInput(fixture)),
        predictions.submit({ matchId: fixture.matchId, userId: fixture.userId, inningsNumber: 1, overNumber: 1, bucket: "0-5" }),
      ]);
      expect(outcomes[0]?.status).toBe("fulfilled");
      const over = await prisma.matchOver.findUniqueOrThrow({ where: { id: fixture.overId } });
      expect(over.status).toBe(MatchOverStatus.OPEN);
      const predictionsAfterRace = await prisma.prediction.count({ where: { matchOverId: fixture.overId } });
      expect(predictionsAfterRace).toBeLessThanOrEqual(1);
      await expect(predictions.submit({ matchId: fixture.matchId, userId: fixture.otherUserId, inningsNumber: 1, overNumber: 1, bucket: "0-5" }))
        .rejects.toMatchObject({ code: "CONFLICT" });
    } finally {
      await destroyFixture(fixture);
    }
  });

  it("settles once and turns repeated settlement attempts into no-ops", async () => {
    const fixture = await createFixture();
    try {
      const predictions = new PredictionService(prisma);
      const deliveries = new DeliveryPersistenceService(prisma);
      const settlements = new PredictionSettlementService(prisma);
      await predictions.submit({ matchId: fixture.matchId, userId: fixture.userId, inningsNumber: 1, overNumber: 1, bucket: "6-10" });
      for (let ball = 0; ball < 6; ball += 1) await deliveries.persist(deliveryInput(fixture));

      expect((await settlements.settle({ matchId: fixture.matchId, matchOverId: fixture.overId })).alreadySettled).toBe(false);
      expect((await settlements.settle({ matchId: fixture.matchId, matchOverId: fixture.overId })).alreadySettled).toBe(true);
      expect(await prisma.predictionSettlement.count()).toBeGreaterThanOrEqual(1);
      expect(await prisma.outboxEvent.count({ where: { matchId: fixture.matchId, eventType: "leaderboard.updated" } })).toBe(1);
    } finally {
      await destroyFixture(fixture);
    }
  });

  it("rolls back delivery state if the outbox insert fails", async () => {
    const fixture = await createFixture();
    try {
      await prisma.$executeRaw`
        CREATE OR REPLACE FUNCTION krikbuzz_test_fail_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'test outbox failure'; END; $$;
      `;
      await prisma.$executeRaw`
        CREATE TRIGGER krikbuzz_test_outbox_failure BEFORE INSERT ON "OutboxEvent"
        FOR EACH ROW EXECUTE FUNCTION krikbuzz_test_fail_outbox();
      `;
      await expect(new DeliveryPersistenceService(prisma).persist(deliveryInput(fixture))).rejects.toThrow("test outbox failure");
      expect(await prisma.delivery.count({ where: { matchId: fixture.matchId } })).toBe(0);
      expect((await prisma.match.findUniqueOrThrow({ where: { id: fixture.matchId } })).currentSeq).toBe(0n);
    } finally {
      await prisma.$executeRaw`DROP TRIGGER IF EXISTS krikbuzz_test_outbox_failure ON "OutboxEvent";`;
      await prisma.$executeRaw`DROP FUNCTION IF EXISTS krikbuzz_test_fail_outbox();`;
      await destroyFixture(fixture);
    }
  });

  it("allows only one concurrent demo-cycle transition and keeps the sequence", async () => {
    const fixture = await createFixture({ demo: true, completedSecondInnings: true });
    try {
      const service = new CycleTransitionService(prisma);
      const input = {
        matchId: fixture.matchId,
        firstInningsBattingTeamId: fixture.battingTeamId,
        firstInningsBowlingTeamId: fixture.bowlingTeamId,
      };
      const outcomes = await Promise.allSettled([service.transition(input), service.transition(input)]);
      expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
      const match = await prisma.match.findUniqueOrThrow({ where: { id: fixture.matchId } });
      expect(match.currentCycleNumber).toBe(2);
      expect(match.currentSeq).toBe(0n);
      expect(await prisma.matchCycle.count({ where: { matchId: fixture.matchId } })).toBe(2);
    } finally {
      await destroyFixture(fixture);
    }
  });

  it("enforces match-team, squad, participant, and wicket-end database guards", async () => {
    const fixture = await createFixture();
    const outsiderTeam = await prisma.team.create({ data: { name: `Outsider ${crypto.randomUUID()}`, shortName: "OUT" } });
    const outsider = await prisma.player.create({ data: { teamId: outsiderTeam.id, name: "Outsider", role: "BATTER" } });
    try {
      await expect(prisma.innings.create({
        data: {
          cycleId: fixture.cycleId,
          inningsNumber: 2,
          battingTeamId: outsiderTeam.id,
          bowlingTeamId: fixture.bowlingTeamId,
          status: InningsStatus.PENDING,
        },
      })).rejects.toThrow();
      await expect(prisma.matchCycle.update({
        where: { id: fixture.cycleId },
        data: { winnerTeamId: outsiderTeam.id },
      })).rejects.toThrow();
      await expect(prisma.matchSquad.create({
        data: { matchId: fixture.matchId, playerId: outsider.id, isPlaying: true },
      })).rejects.toThrow();
      await expect(prisma.delivery.create({
        data: {
          matchId: fixture.matchId,
          inningsId: fixture.inningsId,
          overId: fixture.overId,
          seq: 0n,
          overNumber: 1,
          legalBallNumber: 1,
          strikerId: fixture.strikerId,
          nonStrikerId: fixture.nonStrikerId,
          bowlerId: outsider.id,
          batRuns: 0,
          extraRuns: 0,
          extraType: ExtraType.NONE,
          totalRuns: 0,
          isLegal: true,
          isWicket: false,
        },
      })).rejects.toThrow();
      await expect(prisma.delivery.create({
        data: {
          matchId: fixture.matchId,
          inningsId: fixture.inningsId,
          overId: fixture.overId,
          seq: 0n,
          overNumber: 1,
          legalBallNumber: 1,
          strikerId: fixture.strikerId,
          nonStrikerId: fixture.nonStrikerId,
          bowlerId: fixture.bowlerId,
          batRuns: 0,
          extraRuns: 0,
          extraType: ExtraType.NONE,
          totalRuns: 0,
          isLegal: true,
          isWicket: true,
          wicketType: "BOWLED",
          dismissedPlayerId: fixture.strikerId,
          dismissedEnd: "STRIKER",
        },
      })).rejects.toThrow();
    } finally {
      await destroyFixture(fixture);
      await prisma.player.delete({ where: { id: outsider.id } });
      await prisma.team.delete({ where: { id: outsiderTeam.id } });
    }
  });
});
