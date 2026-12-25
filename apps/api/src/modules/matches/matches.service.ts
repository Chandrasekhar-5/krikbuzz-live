import {
  type Match,
  type Prisma,
  type PrismaClient,
} from "../../../generated/prisma/client.js";

import { HttpError } from "../auth/auth-errors.js";

export interface MatchSummary {
  id: string;
  slug: string;
  status: string;
  isDemo: boolean;
  currentCycleNumber: number;
  format: string;
  oversLimit: number;
  homeTeam: { id: string; name: string; shortName: string };
  awayTeam: { id: string; name: string; shortName: string };
  createdAt: Date;
}

export interface Ball {
  innings: number;
  over: number;
  ball: number;
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  cycleNumber: number;
}

export interface BallEvent {
  type: "ball";
  seq: number;
  matchId: string;
  ball: Ball;
}

/**
 * Converts a BigInt sequence value to a number for the API response.
 *
 * Throws a RangeError when the value is not a safe integer, rather than
 * silently returning a corrupted value.
 */
export function toSafeSequenceNumber(seq: bigint): number {
  const n = Number(seq);
  if (!Number.isSafeInteger(n)) {
    throw new RangeError(
      `Sequence value ${seq.toString()} exceeds safe integer range.`,
    );
  }
  return n;
}

type MatchWithTeams = Prisma.MatchGetPayload<{
  include: {
    homeTeam: { select: { id: true; name: true; shortName: true } };
    awayTeam: { select: { id: true; name: true; shortName: true } };
  };
}>;

/** Read-only match and ball queries. No cricket model is duplicated here. */
export class MatchService {
  constructor(private readonly prisma: PrismaClient) {}

  async listMatches(): Promise<MatchSummary[]> {
    const matches = await this.prisma.match.findMany({
      orderBy: [{ isDemo: "desc" }, { createdAt: "asc" }],
      include: {
        homeTeam: {
          select: { id: true, name: true, shortName: true },
        },
        awayTeam: {
          select: { id: true, name: true, shortName: true },
        },
      },
    });

    return matches.map((match) => this.toSummary(match));
  }

  async getBalls(matchId: string, since: bigint): Promise<BallEvent[]> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new HttpError(404, "NOT_FOUND", "Match not found.");
    }

    const deliveries = await this.prisma.delivery.findMany({
      where: { matchId },
      orderBy: { seq: "asc" },
      include: {
        innings: {
          select: {
            inningsNumber: true,
            cycle: { select: { cycleNumber: true } },
          },
        },
      },
    });

    // Compute the absolute one-based ball number within each innings and over,
    // counting every committed delivery (including wides and no-balls) in
    // sequence order. Ball numbers are absolute across the whole match history,
    // so replay starting in the middle of an over preserves the original number.
    const ballByOver = new Map<string, number>();
    const events: BallEvent[] = [];

    for (const delivery of deliveries) {
      const overKey = `${delivery.inningsId}:${delivery.overNumber}`;
      const current = ballByOver.get(overKey) ?? 0;
      const ballNumber = current + 1;
      ballByOver.set(overKey, ballNumber);

      // Only deliver balls after `since`, but number them absolutely.
      if (delivery.seq <= since) {
        continue;
      }

      events.push({
        type: "ball",
        seq: toSafeSequenceNumber(delivery.seq),
        matchId: delivery.matchId,
        ball: {
          innings: delivery.innings.inningsNumber,
          over: delivery.overNumber,
          ball: ballNumber,
          batRuns: delivery.batRuns,
          extraRuns: delivery.extraRuns,
          totalRuns: delivery.totalRuns,
          isLegal: delivery.isLegal,
          isWicket: delivery.isWicket,
          cycleNumber: delivery.innings.cycle.cycleNumber,
        },
      });
    }

    return events;
  }

  private toSummary(match: MatchWithTeams): MatchSummary {
    return {
      id: match.id,
      slug: match.slug,
      status: match.status,
      isDemo: match.isDemo,
      currentCycleNumber: match.currentCycleNumber,
      format: match.format,
      oversLimit: match.oversLimit,
      homeTeam: {
        id: match.homeTeam.id,
        name: match.homeTeam.name,
        shortName: match.homeTeam.shortName,
      },
      awayTeam: {
        id: match.awayTeam.id,
        name: match.awayTeam.name,
        shortName: match.awayTeam.shortName,
      },
      createdAt: match.createdAt,
    };
  }
}
