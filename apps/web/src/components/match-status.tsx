import { Badge } from "./ui/badge";

interface MatchStatusProps {
  status: string;
  isDemo?: boolean;
  live?: boolean;
}

/**
 * Renders the match status exactly as reported by the API.
 * The `live` flag (true only when API status is LIVE and the WebSocket is
 * connected) controls the animated "live" dot — it is never inferred from
 * connection state alone.
 */
export function MatchStatus({ status, isDemo, live = false }: MatchStatusProps) {
  const variant =
    status === "LIVE" ? "live" : status === "SCHEDULED" ? "upcoming" : "completed";

  return (
    <div className="flex items-center gap-2">
      <Badge variant={variant} className="animate-[pulse-live_2s_cubic-bezier(0.4,0,0.6,1)_infinite]">
        {status}
        {live && <span className="ml-1 flex h-1.5 w-1.5">
          <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
        </span>}
      </Badge>
      {isDemo && <Badge variant="default" className="text-[10px]">Demo</Badge>}
    </div>
  );
}
