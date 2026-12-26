import { Badge } from "./ui/badge";

interface ScorebugProps {
  runs: number;
  wickets: number;
  overs: string;
  runRate: string;
  inningsLabel?: string;
  status?: string;
  connected?: boolean;
  hasData?: boolean;
  highlight?: boolean;
}

const statusVariant = (status?: string) => {
  switch (status) {
    case "LIVE":
      return "live";
    case "SCHEDULED":
      return "upcoming";
    case "COMPLETED":
      return "completed";
    default:
      return "completed";
  }
};

export function Scorebug({
  runs,
  wickets,
  overs,
  runRate,
  inningsLabel,
  status,
  connected = false,
  hasData = false,
  highlight = false,
}: ScorebugProps) {
  const isLiveOnAir = status === "LIVE" && connected;
  const badgeText = status === "LIVE" ? "LIVE" : status === "SCHEDULED" ? "UPCOMING" : "COMPLETED";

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
          {hasData ? (
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-display font-bold font-numeric text-text-primary md:text-5xl">
                {runs}
              </span>
              <span className="text-base font-mono text-text-primary md:text-lg font-semibold">
                /{wickets}
              </span>
            </div>
          ) : (
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-display font-bold font-numeric text-text-muted md:text-5xl">
                —
              </span>
              <span className="text-base font-mono text-text-muted md:text-lg">
                /—
              </span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-text-secondary">Overs</span>
            <span className="text-xs font-mono text-text-secondary">
              {hasData ? overs : "—"}
            </span>
          </div>
          {!hasData && (
            <p className="text-xs text-text-muted mt-1">
              No deliveries yet
            </p>
          )}
        </div>

        <div className="flex flex-col items-end gap-1">
          <span className="text-xs font-semibold text-text-muted tracking-wide uppercase">
            Run rate
          </span>
          <span className="text-2xl font-display font-bold font-numeric text-text-primary md:text-3xl">
            {hasData ? runRate : "—"}
          </span>
        </div>

        <div className="flex flex-col items-end gap-2">
          <Badge
            variant={statusVariant(status)}
            className="whitespace-nowrap shadow-sm"
          >
            {badgeText}
            {isLiveOnAir && (
              <span className="ml-1 flex h-1.5 w-1.5">
                <span
                  className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-accent animate-pulse"
                />
              </span>
            )}
          </Badge>
        </div>
      </div>
    </div>
  );
}
