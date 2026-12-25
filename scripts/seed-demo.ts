/**
 * @fileoverview Idempotent seed script for the Krikbuzz Live demo match.
 *
 * Creates or locates the stable demo match and its prerequisite data:
 *   teams, players, squads, cycle, innings and match overs.
 *
 * Safe to run repeatedly. Uses existing records by unique identifiers
 * (match slug, team short names, player names) rather than creating
 * duplicates on every run. Never deletes or resets unrelated data.
 *
 * Usage:
 *   DATABASE_URL="postgresql://..." pnpm prisma:generate
 *   DATABASE_URL="postgresql://..." pnpm tsx scripts/seed-demo.ts
 *
 * Required environment variables:
 *   DATABASE_URL   PostgreSQL connection string (targets krikbuzz_test)
 *   DEMO_MATCH_ID  (optional) Override the demo match slug/ID
 *
 * Optional environment variables:
 *   DEMO_SEED_HOME_TEAM   Home team short name (default: "KRI")
 *   DEMO_SEED_AWAY_TEAM   Away team short name (default: "MUM")
 *   DEMO_SEED_OVERS       Number of overs per innings (default: 20)
 */

import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const DEMO_MATCH_ID = process.env.DEMO_MATCH_ID ?? "demo-match";
const HOME_TEAM_SHORT = process.env.DEMO_SEED_HOME_TEAM ?? "KRI";
const AWAY_TEAM_SHORT = process.env.DEMO_SEED_AWAY_TEAM ?? "MUM";
const OVERS_PER_INNINGS = parseInt(process.env.DEMO_SEED_OVERS ?? "20", 10);

async function main() {
  console.log("Seeding demo match data...");

  // ------------------------------------------------------------------
  // 1. Find or create the demo match
  // ------------------------------------------------------------------
  let match = await prisma.match.findUnique({
    where: { slug: DEMO_MATCH_ID },
  });

  if (!match) {
    // Create teams first (needed for match creation)
    const [homeTeam, awayTeam] = await ensureTeams();

    match = await prisma.match.create({
      data: {
        slug: DEMO_MATCH_ID,
        homeTeamId: homeTeam.id,
        awayTeamId: awayTeam.id,
        format: "T20",
        oversLimit: OVERS_PER_INNINGS,
        status: "LIVE",
        isDemo: true,
        currentCycleNumber: 1,
        currentSeq: 0,
      },
    });
    console.log(`Created demo match: ${match.slug} (${match.id})`);
  } else {
    console.log(`Using existing demo match: ${match.slug} (${match.id})`);
  }

  // ------------------------------------------------------------------
  // 2. Ensure teams exist (idempotent)
  // ------------------------------------------------------------------
  const [homeTeam, awayTeam] = await ensureTeams();

  // ------------------------------------------------------------------
  // 3. Ensure players exist (idempotent)
  // ------------------------------------------------------------------
  const [homePlayers, awayPlayers] = await ensurePlayers(homeTeam.id, awayTeam.id);

  // ------------------------------------------------------------------
  // 4. Ensure match squads exist (idempotent)
  // ------------------------------------------------------------------
  await ensureSquads(match.id, homePlayers, awayPlayers);

  // ------------------------------------------------------------------
  // 5. Ensure cycle 1 exists (idempotent)
  // ------------------------------------------------------------------
  const cycle = await ensureCycle(match.id, 1);

  // ------------------------------------------------------------------
  // 6. Ensure innings 1 exists (idempotent)
  // ------------------------------------------------------------------
  const innings = await ensureInnings(cycle.id, 1, homeTeam.id, awayTeam.id);

  // ------------------------------------------------------------------
  // 7. Ensure match overs exist (idempotent)
  // ------------------------------------------------------------------
  await ensureOvers(innings.id, OVERS_PER_INNINGS);

  console.log("Seeding complete.");
}

async function ensureTeams() {
  let homeTeam = await prisma.team.findUnique({
    where: { shortName: HOME_TEAM_SHORT },
  });
  if (!homeTeam) {
    homeTeam = await prisma.team.create({
      data: {
        name: `Krikbuzz ${HOME_TEAM_SHORT}`,
        shortName: HOME_TEAM_SHORT,
      },
    });
    console.log(`Created home team: ${homeTeam.shortName}`);
  }

  let awayTeam = await prisma.team.findUnique({
    where: { shortName: AWAY_TEAM_SHORT },
  });
  if (!awayTeam) {
    awayTeam = await prisma.team.create({
      data: {
        name: `Krikbuzz ${AWAY_TEAM_SHORT}`,
        shortName: AWAY_TEAM_SHORT,
      },
    });
    console.log(`Created away team: ${awayTeam.shortName}`);
  }

  return [homeTeam, awayTeam];
}

async function ensurePlayers(homeTeamId: string, awayTeamId: string) {
  const homePlayers = [];
  const awayPlayers = [];

  for (let i = 1; i <= 11; i++) {
    const player = await prisma.player.upsert({
      where: {
        name_teamId: {
          name: `Home Player ${i}`,
          teamId: homeTeamId,
        },
      },
      update: {},
      create: {
        name: `Home Player ${i}`,
        teamId: homeTeamId,
        role: "BATTER",
      },
    });
    homePlayers.push(player);
  }

  for (let i = 1; i <= 11; i++) {
    const player = await prisma.player.upsert({
      where: {
        name_teamId: {
          name: `Away Player ${i}`,
          teamId: awayTeamId,
        },
      },
      update: {},
      create: {
        name: `Away Player ${i}`,
        teamId: awayTeamId,
        role: "BATTER",
      },
    });
    awayPlayers.push(player);
  }

  return [homePlayers, awayPlayers];
}

async function ensureSquads(
  matchId: string,
  homePlayers: { id: string }[],
  awayPlayers: { id: string }[]
) {
  for (let i = 0; i < homePlayers.length; i++) {
    await prisma.matchSquad.upsert({
      where: {
        matchId_playerId: {
          matchId: matchId,
          playerId: homePlayers[i].id,
        },
      },
      update: {},
      create: {
        matchId: matchId,
        playerId: homePlayers[i].id,
        isPlaying: true,
        battingOrder: i + 1,
      },
    });
  }

  for (let i = 0; i < awayPlayers.length; i++) {
    await prisma.matchSquad.upsert({
      where: {
        matchId_playerId: {
          matchId: matchId,
          playerId: awayPlayers[i].id,
        },
      },
      update: {},
      create: {
        matchId: matchId,
        playerId: awayPlayers[i].id,
        isPlaying: true,
        battingOrder: i + 1,
      },
    });
  }
}

async function ensureCycle(matchId: string, cycleNumber: number) {
  let cycle = await prisma.matchCycle.findFirst({
    where: {
      matchId: matchId,
      cycleNumber: cycleNumber,
    },
  });

  if (!cycle) {
    cycle = await prisma.matchCycle.create({
      data: {
        matchId: matchId,
        cycleNumber: cycleNumber,
        status: "LIVE",
        startedAt: new Date(),
      },
    });
    console.log(`Created cycle ${cycleNumber}`);
  }

  return cycle;
}

async function ensureInnings(cycleId: string, inningsNumber: number, battingTeamId: string, bowlingTeamId: string) {
  let innings = await prisma.innings.findFirst({
    where: {
      cycleId: cycleId,
      inningsNumber: inningsNumber,
    },
  });

  if (!innings) {
    innings = await prisma.innings.create({
      data: {
        cycleId: cycleId,
        inningsNumber: inningsNumber,
        battingTeamId: battingTeamId,
        bowlingTeamId: bowlingTeamId,
        status: "LIVE",
      },
    });
    console.log(`Created innings ${inningsNumber}`);
  }

  return innings;
}

async function ensureOvers(inningsId: string, oversLimit: number) {
  for (let overNumber = 1; overNumber <= oversLimit; overNumber++) {
    const existing = await prisma.matchOver.findFirst({
      where: {
        inningsId: inningsId,
        overNumber: overNumber,
      },
    });

    if (!existing) {
      await prisma.matchOver.create({
        data: {
          inningsId: inningsId,
          overNumber: overNumber,
          status: "PENDING",
          totalRuns: 0,
          legalBalls: 0,
        },
      });
    }
  }

  console.log(`Ensured ${oversLimit} overs for innings ${inningsId}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => {
    return prisma.$disconnect();
  });
