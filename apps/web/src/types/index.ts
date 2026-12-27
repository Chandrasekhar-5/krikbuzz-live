export interface BallEvent {
  type: "ball";
  seq: number;
  matchId: string;
  ball: {
    innings: number;
    over: number;
    ball: number;
    batRuns: number;
    extraRuns: number;
    totalRuns: number;
    isLegal: boolean;
    isWicket: boolean;
    cycleNumber: number;
  };
}

export interface Match {
  id: string;
  slug: string;
  status: string;
  isDemo: boolean;
  currentCycleNumber: number;
  format: string;
  oversLimit: number;
  homeTeam: { id: string; name: string; shortName: string };
  awayTeam: { id: string; name: string; shortName: string };
  createdAt: string;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  totalPoints: number;
  correctPredictions: number;
  adjacentPredictions: number;
  totalSettledPredictions: number;
  rank: number;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface PredictionBucket {
  value: "0-5" | "6-10" | "11+";
  label: string;
}

export const PREDICTION_BUCKETS: PredictionBucket[] = [
  { value: "0-5", label: "0-5" },
  { value: "6-10", label: "6-10" },
  { value: "11+", label: "11+" },
];

export interface LeaderboardUpdatedEvent {
  type: "leaderboard.updated";
  matchId: string;
  matchOverId: string;
  actualRuns: number;
  actualBucket: string;
  settledPredictions: number;
}

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / 6);
  const remaining = legalBalls % 6;
  return `${completed}.${remaining}`;
}

export function formatRunRate(totalRuns: number, legalBalls: number): string {
  if (legalBalls === 0) return "0.00";
  const overs = legalBalls / 6;
  return (totalRuns / overs).toFixed(2);
}
