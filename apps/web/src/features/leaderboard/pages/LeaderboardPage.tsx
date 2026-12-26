import { useQuery } from "@tanstack/react-query";
import { leaderboardApi } from "../../../lib/api";
import { Link } from "../../../components/ui/link";
import { Button } from "../../../components/ui/button";
import { Card } from "../../../components/ui/card";
import { EmptyState } from "../../../components/empty-state";
import { Podium } from "../../../components/podium";
import { LeaderboardTable } from "../../../components/leaderboard-table";
import type { LeaderboardEntry } from "../../../types";

export function LeaderboardPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["leaderboard-global"],
    queryFn: async () => {
      const res = await leaderboardApi.global();
      return res.leaderboard;
    },
  });

  const entries: LeaderboardEntry[] = data ?? [];

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-20">
        <div className="h-8 w-8 rounded-full border-2 border-accent border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-text-secondary text-sm">Loading leaderboard…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-12">
        <EmptyState
          title="Unable to load leaderboard"
          description="Please check your connection and try again."
          action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
        />
      </div>
    );
  }

  const totalPoints = entries.reduce((sum, e) => sum + e.totalPoints, 0);
  const totalExact = entries.reduce((sum, e) => sum + e.correctPredictions, 0);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold text-text-primary tracking-tight">
            Global leaderboard
          </h1>
          <p className="text-text-secondary text-sm">
            Ranked by total prediction points across all matches.
          </p>
        </div>
        <Link to="/" className="btn btn-outline btn-sm">
          ← Back to home
        </Link>
      </div>

      {/* Stat chips */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="border border-border/60">
          <div className="p-5">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">
              Total predictors
            </p>
            <p className="text-2xl font-display font-bold text-text-primary font-numeric">
              {entries.length}
            </p>
          </div>
        </Card>
        <Card className="border border-border/60">
          <div className="p-5">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">
              Total points on board
            </p>
            <p className="text-2xl font-display font-bold text-text-primary font-numeric">
              {totalPoints}
            </p>
          </div>
        </Card>
        <Card className="border border-border/60">
          <div className="p-5">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">
              Exact predictions
            </p>
            <p className="text-2xl font-display font-bold text-accent font-numeric">
              {totalExact}
            </p>
          </div>
        </Card>
      </div>

      {/* Podium */}
      <section>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-display font-bold text-text-primary">Top three</h2>
          <span className="text-xs text-text-muted">
            {entries.length} ranked
          </span>
        </div>
        {entries.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface p-10 text-center">
            <div className="flex items-center justify-center gap-2 text-text-muted mb-4">
              <span className="text-[10px] font-mono">1st</span>
              <span className="w-px h-3 bg-border"></span>
              <span className="text-[10px] font-mono">2nd</span>
              <span className="w-px h-3 bg-border"></span>
              <span className="text-[10px] font-mono">3rd</span>
            </div>
            <p className="text-text-secondary text-sm">
              No predictions have been settled yet. Submit your first prediction
              on a live match to take the top spot.
            </p>
            <Link
              to="/matches"
              className="mt-5 inline-block text-xs font-medium text-accent hover:underline"
            >
              Browse matches
            </Link>
          </div>
        ) : (
          <Podium entries={entries} />
        )}
      </section>

      {/* Full list */}
      <section>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-display font-bold text-text-primary">
            All predictors
          </h2>
        </div>
        {entries.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-text-secondary text-sm">
              No predictions settled yet.
            </p>
          </div>
        ) : (
          <LeaderboardTable entries={entries} />
        )}
      </section>
    </div>
  );
}
