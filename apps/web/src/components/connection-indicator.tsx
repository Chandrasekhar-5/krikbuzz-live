import { Badge } from "./ui/badge";

interface ConnectionIndicatorProps {
  status: "connecting" | "connected" | "reconnecting" | "offline" | "closed";
  label?: string;
}

const statusConfig: Record<string, { variant: "live" | "upcoming" | "completed"; text: string; animate: boolean }> = {
  connecting: { variant: "upcoming", text: "Connecting…", animate: false },
  connected: { variant: "live", text: "Connected", animate: false },
  reconnecting: { variant: "upcoming", text: "Reconnecting…", animate: true },
  offline: { variant: "completed", text: "Offline", animate: false },
  closed: { variant: "completed", text: "Closed", animate: false },
};

export function ConnectionIndicator({ status, label = "Connection" }: ConnectionIndicatorProps) {
  const config = statusConfig[status];
  return (
    <Badge
      variant={config.variant}
      className={[
        "flex items-center gap-2 whitespace-nowrap",
        config.animate ? "animate-pulse" : "",
      ].filter(Boolean).join(" ")}
    >
      {label && <span className="text-[10px] text-text-muted mr-2">{label}</span>}
      <span className="relative flex h-1.5 w-1.5">
        <span
          className={[
            "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full",
            config.variant === "live" ? "bg-accent animate-pulse" : "bg-text-secondary",
          ].filter(Boolean).join(" ")}
        />
      </span>
      <span className="text-[10px]">{config.text}</span>
    </Badge>
  );
}

interface ConnectionBannerProps {
  status: "connecting" | "connected" | "reconnecting" | "offline" | "closed";
  matchLive: boolean;
}

export function ConnectionBanner({ status, matchLive }: ConnectionBannerProps) {
  if (status === "connected" && matchLive) return null;

  const isProblem = status !== "connected" || !matchLive;
  const message =
    status === "offline" || status === "closed"
      ? "You are offline. Match data may be stale."
      : status === "reconnecting"
        ? "Reconnecting to live match feed…"
        : status === "connecting"
          ? "Connecting to live feed…"
          : !matchLive
            ? "This match is not currently live."
            : "Live data unavailable.";

  return (
    <div
      className={[
        "flex items-center gap-3 rounded-lg border px-4 py-3 text-sm",
        isProblem
          ? "border-danger/30 bg-danger/5 text-danger"
          : "border-info/30 bg-info/5 text-info",
      ].filter(Boolean).join(" ")}
    >
      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-current/10 text-current">
        {!isProblem ? "✓" : status === "reconnecting" ? "↻" : "!"}
      </span>
      <span>{message}</span>
    </div>
  );
}
