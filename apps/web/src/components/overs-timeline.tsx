import type { BallEvent } from "../types";
import { resultColor, resultSymbol } from "../lib/match-utils";

interface OverCardProps {
  over: number;
  balls: BallEvent[];
  current?: boolean;
}

function OverCard({ over, balls, current = false }: OverCardProps) {
  return (
    <div
      className={[
        "rounded-xl border p-3",
        current
          ? "border-accent/50 bg-accent/5 shadow-[0_0_16px_rgb(184,243,74,0.08)]"
          : "border-border/50 bg-surface/50",
      ].filter(Boolean).join(" ")}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold text-text-primary">{`O${over}`}</span>
        <span className="text-[10px] font-mono text-text-muted uppercase">
          {balls.length} balls
        </span>
      </div>
      <div className="flex gap-1">
        {balls.map((b) => {
          const symbol = resultSymbol(b.ball);
          return (
            <div
              key={b.seq}
              className={[
                "flex w-7 h-7 items-center justify-center rounded text-[10px] font-bold border",
                resultColor(b.ball),
                b.ball.isWicket ? "bg-danger/10 border-danger/30" : "border-border/50 bg-surface",
              ].filter(Boolean).join(" ")}
              title={`Over ${b.ball.over}.${b.ball.ball} — ${symbol} (${b.ball.totalRuns} runs)`}
            >
              {symbol}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface OversTimelineProps {
  balls: BallEvent[];
  limit?: number;
  currentOver?: { over: number; innings: number } | null;
}

export function OversTimeline({
  balls,
  limit = 6,
  currentOver,
}: OversTimelineProps) {
  const sorted = [...balls].sort((a, b) => a.seq - b.seq);
  const overs = [];
  let current: { over: number; balls: BallEvent[] } | null = null;
  for (const ball of sorted) {
    if (
      !current ||
      current.balls[0].ball.innings !== ball.ball.innings ||
      current.over !== ball.ball.over
    ) {
      if (current) overs.push(current);
      current = { over: ball.ball.over, balls: [] };
    }
    current.balls.push(ball);
  }
  if (current) overs.push(current);

  const recent = overs.slice(-limit);

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-text-primary">Recent overs</h3>
        <span className="text-xs text-text-muted">{recent.length} of {overs.length}</span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
        {recent.map((over) => (
          <OverCard
            key={`${over.balls[0].ball.innings}-${over.over}`}
            over={over.over}
            balls={over.balls}
            current={Boolean(
              currentOver &&
              over.balls[0].ball.innings === currentOver.innings &&
              over.over === currentOver.over,
            )}
          />
        ))}
      </div>
    </div>
  );
}
