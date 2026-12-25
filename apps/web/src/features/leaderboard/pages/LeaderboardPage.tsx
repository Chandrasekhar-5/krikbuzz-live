import { useQuery } from "@tanstack/react-query";
import { leaderboardApi } from "../../../lib/api";
import { Link } from "../../../components/ui/link";

export function LeaderboardPage() {
  const { data: global } = useQuery({
    queryKey: ["leaderboard-global"],
    queryFn: async () => {
      const res = await leaderboardApi.global();
      return res.leaderboard;
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Global Leaderboard</h1>
        <Link to="/" className="btn btn-outline text-sm">Back to home</Link>
      </div>

      <div className="card">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left py-3 text-sm font-medium text-text-secondary">Rank</th>
              <th className="text-left py-3 text-sm font-medium text-text-secondary">Player</th>
              <th className="text-right py-3 text-sm font-medium text-text-secondary">Points</th>
              <th className="text-right py-3 text-sm font-medium text-text-secondary">Exact</th>
              <th className="text-right py-3 text-sm font-medium text-text-secondary">Adjacent</th>
              <th className="text-right py-3 text-sm font-medium text-text-secondary">Settled</th>
            </tr>
          </thead>
          <tbody>
            {global && global.length > 0 ? (
              global.slice(0, 50).map((entry) => (
                <tr key={entry.userId} className="border-b border-border/50 hover:bg-surface/50">
                  <td className="py-3 text-sm font-mono font-bold text-accent">
                    #{entry.rank}
                  </td>
                  <td className="py-3 text-sm">{entry.displayName}</td>
                  <td className="py-3 text-sm text-right font-mono">{entry.totalPoints}</td>
                  <td className="py-3 text-sm text-right font-mono">{entry.correctPredictions}</td>
                  <td className="py-3 text-sm text-right font-mono">{entry.adjacentPredictions}</td>
                  <td className="py-3 text-sm text-right font-mono">{entry.totalSettledPredictions}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="py-8 text-center text-text-secondary">
                  No leaderboard data yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
