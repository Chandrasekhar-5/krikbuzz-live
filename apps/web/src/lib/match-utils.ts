import type { BallEvent } from "../types";
import { formatOvers, formatRunRate } from "../types";

export interface InningsState {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: string;
  ballsFaced: number;
  boundaryCount: number;
  lastBall?: BallEvent["ball"];
  completed: boolean;
}

export interface MatchState {
  currentInnings: number;
  innings: InningsState[];
  hasData: boolean;
  latestBall?: BallEvent["ball"];
  totalRuns: number;
  totalWickets: number;
  totalOvers: string;
  runRate: string;
}

/**
 * Derives the match score state strictly from committed ball events.
 * No player names or statistics are invented: only what the API delivers.
 */
export function computeMatchState(
  balls: BallEvent[],
  oversLimit?: number,
): MatchState {
  const sorted = [...balls].sort((a, b) => a.seq - b.seq);
  const byInnings = new Map<number, BallEvent[]>();
  for (const ball of sorted) {
    const list = byInnings.get(ball.ball.innings) ?? [];
    list.push(ball);
    byInnings.set(ball.ball.innings, list);
  }

  const innings: InningsState[] = [];
  for (const [inningsNumber, deliveries] of byInnings.entries()) {
    const runs = deliveries.reduce((sum, b) => sum + b.ball.totalRuns, 0);
    const wickets = deliveries.filter((b) => b.ball.isWicket).length;
    const legalBalls = deliveries.filter((b) => b.ball.isLegal).length;
    const lastBall = deliveries[deliveries.length - 1].ball;
    const completed = oversLimit
      ? legalBalls >= oversLimit * 6 || wickets >= 10
      : wickets >= 10;

    innings.push({
      innings: inningsNumber,
      runs,
      wickets,
      legalBalls,
      overs: formatOvers(legalBalls),
      runRate: formatRunRate(runs, legalBalls),
      ballsFaced: deliveries.length,
      boundaryCount: deliveries.filter(
        (b) => b.ball.totalRuns >= 4 && b.ball.isLegal,
      ).length,
      lastBall,
      completed,
    });
  }

  const currentInnings = innings.length
    ? innings[innings.length - 1].innings
    : 1;
  const current = innings[currentInnings - 1] ?? innings[0] ?? null;

  return {
    currentInnings,
    innings,
    hasData: innings.length > 0,
    latestBall: sorted.length ? sorted[sorted.length - 1].ball : undefined,
    totalRuns: current?.runs ?? 0,
    totalWickets: current?.wickets ?? 0,
    totalOvers: current?.overs ?? "0.0",
    runRate: current?.runRate ?? "0.00",
  };
}

/** Groups deliveries by over for the recent-overs timeline. */
export function groupByOver(
  balls: BallEvent[],
): Array<{ over: number; balls: BallEvent[] }> {
  // Rebuild with sequential over numbers per innings in delivery order.
  const oversList: Array<{ over: number; balls: BallEvent[] }> = [];
  let currentOver: { over: number; balls: BallEvent[] } | null = null;
  for (const ball of [...balls].sort((a, b) => a.seq - b.seq)) {
    if (
      !currentOver ||
      currentOver.balls[0].ball.innings !== ball.ball.innings ||
      currentOver.over !== ball.ball.over
    ) {
      if (currentOver) oversList.push(currentOver);
      currentOver = { over: ball.ball.over, balls: [] };
    }
    currentOver.balls.push(ball);
  }
  if (currentOver) oversList.push(currentOver);
  return oversList;
}

export function resultSymbol(ball: BallEvent["ball"]): string {
  if (ball.isWicket) return "W";
  if (!ball.isLegal) return "wd";
  if (ball.totalRuns === 0) return ".";
  if (ball.totalRuns === 4) return "4";
  if (ball.totalRuns === 6) return "6";
  return String(ball.totalRuns);
}

export function resultColor(ball: BallEvent["ball"]): string {
  if (ball.isWicket) return "text-danger";
  if (!ball.isLegal) return "text-warning";
  if (ball.totalRuns >= 4) return "text-accent";
  return "text-text-secondary";
}
