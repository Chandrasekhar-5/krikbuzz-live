import type { BallEvent } from "../types";
import { formatOvers } from "../types";
import { Badge } from "./ui/badge";

interface InningsSummaryProps {
  innings: number;
  balls: BallEvent[];
  oversLimit?: number;
}

export function InningsSummary({ innings, balls, oversLimit }: InningsSummaryProps) {
  const inningsBalls = balls.filter((b) => b.ball.innings === innings);
  const runs = inningsBalls.reduce((sum, b) => sum + b.ball.totalRuns, 0);
  const wickets = inningsBalls.filter((b) => b.ball.isWicket).length;
  const legalBalls = inningsBalls.filter((b) => b.ball.isLegal).length;
  const overs = formatOvers(legalBalls);
  const runRate = (legalBalls / 6 > 0 ? (runs / (legalBalls / 6)).toFixed(2) : "0.00");
  const boundaries = inningsBalls.filter((b) => b.ball.isLegal && b.ball.totalRuns >= 4).length;
  const completed = oversLimit
    ? legalBalls >= oversLimit * 6 || wickets >= 10
    : wickets >= 10;

  return (
    <div className="rounded-xl border border-border bg-surface-raised p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-text-muted tracking-wide uppercase">
          Innings {innings}
        </span>
        {completed && (
          <Badge variant="completed" className="text-[10px]">
            Completed
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-4 gap-3 text-center">
        <div>
          <span className="text-[1.25rem] font-display font-bold font-numeric text-text-primary">
            {runs}
          </span>
          <span className="text-xs text-text-secondary">Runs</span>
        </div>
        <div>
          <span className="text-[1.25rem] font-display font-bold font-numeric text-text-secondary">
            {wickets}
          </span>
          <span className="text-xs text-text-secondary">Wickets</span>
        </div>
        <div>
          <span className="text-[1.25rem] font-display font-bold font-numeric text-text-primary">
            {overs}
          </span>
          <span className="text-xs text-text-secondary">Overs</span>
        </div>
        <div>
          <span className="text-[1.25rem] font-display font-bold font-numeric text-accent">
            {runRate}
          </span>
          <span className="text-xs text-text-secondary">RR</span>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs">
        <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
        <span className="text-text-secondary">{boundaries} boundaries</span>
        <span className="text-text-muted">•</span>
        <span className="text-text-secondary">{inningsBalls.length} deliveries</span>
      </div>
    </div>
  );
}
