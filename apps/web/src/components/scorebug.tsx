import { Badge } from "./ui/badge";

interface ScorebugProps {
  runs: number;
  wickets: number;
  overs: string;
  runRate: string;
  inningsLabel?: string;
  live?: boolean;
  highlight?: boolean;
}

export function Scorebug({
  runs,
  wickets,
  overs,
  runRate,
  inningsLabel,
  live = false,
  highlight = false,
}: ScorebugProps) {
  return (
    <div
      className={[
        "rounded-2xl border border-border p-4 lg:p-6",
        "bg-surface shadow-card transition-all",
        highlight ? "border-accent/40 shadow-glow" : "",
      ].filter(Boolean).join(" ")}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          {inningsLabel && (
            <span className="text-xs font-semibold text-text-muted tracking-wide uppercase">
              {inningsLabel}
            </span>
          )}
          <div className="flex items-baseline gap-1">
            <span className="text-4xl font-display font-bold font-numeric text-text-primary md:text-5xl">
              {runs}
            </span>
            <span className="text-base font-mono text-text-primary md:text-lg font-semibold">
              /{wickets}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-text-secondary">Overs</span>
            <span className="text-xs font-mono text-text-secondary">{overs}</span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1">
          <span className="text-xs font-semibold text-text-muted tracking-wide uppercase">
            Run rate
          </span>
          <span className="text-2xl font-display font-bold font-numeric text-text-primary md:text-3xl">
            {runRate}
          </span>
        </div>

        <div className="flex flex-col items-end gap-2">
          <Badge
            variant={live ? "live" : "completed"}
            className="whitespace-nowrap shadow-sm"
          >
            {live ? "LIVE" : "FINAL"}
          </Badge>
        </div>
      </div>
    </div>
  );
}
