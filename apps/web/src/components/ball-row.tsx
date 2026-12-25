import type { BallEvent } from "../types";
import { resultSymbol } from "../lib/match-utils";

interface BallRowProps {
  ball: BallEvent;
  overLabel?: string;
}

export function BallRow({ ball, overLabel }: BallRowProps) {
  const symbol = resultSymbol(ball.ball);
  const overText = overLabel ?? `O${ball.ball.over}.${ball.ball.ball}`;
  const cycleText = ball.ball.cycleNumber ? `Cycle ${ball.ball.cycleNumber}` : "";

  return (
    <div
      className={[
        "flex items-start gap-3 p-3 rounded-xl border border-border/50 bg-surface/50",
        ball.ball.isWicket ? "border-danger/30 bg-danger/5" : "",
      ].filter(Boolean).join(" ")}
    >
      <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold">
        <span
          className={[
            ball.ball.isWicket ? "bg-danger/20 text-danger border border-danger/30" :
            ball.ball.isLegal ? "bg-accent/20 text-accent border border-accent/30" :
            "bg-info/20 text-info border border-info/30",
          ].filter(Boolean).join(" ")}
        >
          {ball.ball.ball}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 text-xs font-mono text-text-muted">
          <span>{overText}</span>
          {cycleText && <span className="text-[10px]">• {cycleText}</span>}
          <span className="text-[10px]">
            {ball.ball.isLegal ? "Legal" : "Illegal"}
          </span>
        </div>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className="text-lg font-display font-bold font-numeric text-text-primary">
            {ball.ball.totalRuns}
          </span>
          <span className="text-xs text-text-secondary">runs</span>
          {ball.ball.isWicket && (
            <span className="text-xs font-bold text-danger">W</span>
          )}
          {!ball.ball.isLegal && ball.ball.extraRuns > 0 && (
            <span className="text-xs text-warning">+{ball.ball.extraRuns} extras</span>
          )}
        </div>
        {ball.ball.totalRuns >= 4 && ball.ball.isLegal && (
          <span className="text-xs font-bold text-accent">
            {ball.ball.totalRuns === 6 ? "SIX" : "FOUR"}
          </span>
        )}
      </div>
      <div className="flex-shrink-0 text-[10px] font-mono text-text-muted">
        {symbol}
      </div>
    </div>
  );
}
