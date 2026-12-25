import { LeaderboardEntry } from "../types";

interface PodiumProps {
  entries: LeaderboardEntry[];
}

const medal: Record<number, { label: string; color: string }> = {
  1: { label: "1st", color: "text-warning" },
  2: { label: "2nd", color: "text-text-secondary" },
  3: { label: "3rd", color: "text-warning/80" },
};

const height: Record<number, string> = {
  1: "h-40",
  2: "h-32",
  3: "h-28",
};

export function Podium({ entries }: PodiumProps) {
  const top = entries.slice(0, 3);

  return (
    <div className="flex items-end justify-center gap-4 py-6">
      {[3, 2, 1].map((rank) => {
        const entry = top.find((e) => e.rank === rank);
        const m = medal[rank];
        if (!entry) {
          return (
            <div key={rank} className="flex flex-col items-center gap-2 opacity-40">
              <div className={`w-16 ${height[rank]} rounded-t-xl border border-border bg-surface`} />
              <span className="text-xs font-bold text-text-muted">{m.label}</span>
            </div>
          );
        }
        const initials = entry.displayName
          .split(" ")
          .map((p) => p.charAt(0))
          .join("")
          .slice(0, 2)
          .toUpperCase();
        return (
          <div key={rank} className="flex flex-col items-center gap-3 z-10">
            <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-accent bg-accent text-background font-display font-bold text-lg shadow-glow">
              {initials}
            </div>
            <div className={`w-16 ${height[rank]} rounded-t-xl border border-border bg-surface-raised shadow-card flex flex-col items-end justify-end pb-2 pr-1`}>
              <span className={[
                "text-xs font-bold font-numeric",
                rank === 1 ? "text-accent" : "text-text-secondary",
              ].join(" ")}>
                {entry.totalPoints}
              </span>
            </div>
            <span className="text-xs font-semibold text-text-primary">{entry.displayName}</span>
            <span className="text-[10px] font-mono text-text-muted">
              #{entry.rank} • {m.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
