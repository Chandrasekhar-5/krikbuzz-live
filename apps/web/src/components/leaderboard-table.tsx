import { LeaderboardEntry } from "../types";

interface LeaderboardTableProps {
  entries: LeaderboardEntry[];
}

export function LeaderboardTable({ entries }: LeaderboardTableProps) {
  return (
    <div className="rounded-xl border border-border bg-surface shadow-card overflow-hidden">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-border bg-surface/50">
            <th className="px-6 py-3 text-left text-xs font-semibold text-text-muted uppercase tracking-wider">
              Rank
            </th>
            <th className="px-6 py-3 text-left text-xs font-semibold text-text-muted uppercase tracking-wider">
              Player
            </th>
            <th className="px-6 py-3 text-right text-xs font-semibold text-text-muted uppercase tracking-wider">
              Points
            </th>
            <th className="px-6 py-3 text-right text-xs font-semibold text-text-muted uppercase tracking-wider">
              Exact
            </th>
            <th className="px-6 py-3 text-right text-xs font-semibold text-text-muted uppercase tracking-wider">
              Close
            </th>
            <th className="px-6 py-3 text-right text-xs font-semibold text-text-muted uppercase tracking-wider">
              Settled
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {entries.map((entry) => (
            <tr
              key={entry.userId}
              className={[
                "group",
                entry.rank <= 3 ? "bg-accent/5" : "",
                "hover:bg-surface-hover transition-colors",
              ].filter(Boolean).join(" ")}
            >
              <td className="px-6 py-4">
                <span className={[
                  "font-mono font-bold",
                  entry.rank <= 3
                    ? "text-accent text-base"
                    : "text-text-secondary text-sm",
                ].join(" ")}>
                  #{entry.rank}
                </span>
              </td>
              <td className="px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-raised text-xs font-bold text-text-primary">
                    {entry.displayName.split(" ").map((p) => p.charAt(0)).join("").slice(0, 2).toUpperCase()}
                  </div>
                  <span className="font-medium text-text-primary">{entry.displayName}</span>
                </div>
              </td>
              <td className="px-6 py-4 font-mono font-bold text-text-primary">
                {entry.totalPoints}
              </td>
              <td className="px-6 py-4 font-mono text-text-secondary">
                {entry.correctPredictions}
              </td>
              <td className="px-6 py-4 font-mono text-text-secondary">
                {entry.adjacentPredictions}
              </td>
              <td className="px-6 py-4 font-mono text-text-secondary">
                {entry.totalSettledPredictions}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
