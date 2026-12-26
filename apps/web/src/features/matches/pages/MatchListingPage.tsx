import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "../../../components/ui/link";
import { Button } from "../../../components/ui/button";
import { Card } from "../../../components/ui/card";
import { Badge } from "../../../components/ui/badge";
import { matchesApi } from "../../../lib/api";
import { EmptyState } from "../../../components/empty-state";
import type { Match } from "../../../types";

const statusVariant = (status: string) => {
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

export function MatchListingPage() {
  const [demoMatchId, setDemoMatchId] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["matches"],
    queryFn: async () => {
      const res = await matchesApi.list();
      return res.matches;
    },
  });

  useEffect(() => {
    const demo = data?.find((m) => m.isDemo);
    if (demo) setDemoMatchId(demo.id);
  }, [data]);

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-20">
        <div className="h-8 w-8 rounded-full border-2 border-accent border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-text-secondary text-sm">Loading matches…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-12">
        <EmptyState
          title="Unable to load matches"
          description="Please check your connection and try again."
          action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
        />
      </div>
    );
  }

  const matchList = data ?? [];
  const live = matchList.filter((m) => m.status === "LIVE");
  const scheduled = matchList.filter((m) => m.status === "SCHEDULED");
  const completed = matchList.filter((m) => m.status === "COMPLETED");

  return (
    <div className="space-y-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold text-text-primary tracking-tight">
            Match centre
          </h1>
          <p className="text-text-secondary text-sm">
            Follow live fixtures, upcoming games and recent results.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Refresh
        </Button>
      </div>

      {demoMatchId && (
        <Card className="border-accent/40 bg-accent/5">
          <div className="p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-accent">
                  Permanent demo match
                </h2>
                <p className="text-text-secondary text-sm mt-1">
                  Stable URL — cycle history preserved across matches
                </p>
              </div>
              <Link
                to={`/matches/${demoMatchId}`}
                className="btn btn-primary"
              >
                View demo match
              </Link>
            </div>
          </div>
        </Card>
      )}

      {live.length > 0 && (
        <section>
          <h2 className="text-lg font-display font-bold text-text-primary mb-4">
            Live now
          </h2>
          <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
            {live.map((match) => (
              <MatchCard key={match.id} match={match} featured />
            ))}
          </div>
        </section>
      )}

      {scheduled.length > 0 && (
        <section>
          <h2 className="text-lg font-display font-bold text-text-primary mb-4">
            Upcoming
          </h2>
          <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
            {scheduled.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </div>
        </section>
      )}

      {completed.length > 0 && (
        <section>
          <h2 className="text-lg font-display font-bold text-text-primary mb-4">
            Completed
          </h2>
          <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
            {completed.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </div>
        </section>
      )}

      {matchList.length === 0 && (
        <EmptyState
          title="No matches"
          description="There are no matches available right now."
        />
      )}
    </div>
  );
}

function MatchCard({ match, featured }: { match: Match; featured?: boolean }) {
  return (
    <Link
      to={`/matches/${match.id}`}
      className={[
        "group rounded-2xl border border-border bg-surface p-5 transition-all",
        featured
          ? "border-accent/40 bg-accent/5 hover:border-accent/50 hover:shadow-card-hover"
          : "hover:border-border-hover hover:shadow-card-hover",
      ].filter(Boolean).join(" ")}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <Badge variant={statusVariant(match.status)}>
            {match.status}
          </Badge>
          {match.isDemo && <Badge className="text-[10px]">Demo</Badge>}
        </div>
        <span className="text-[10px] font-mono text-text-muted">{match.slug}</span>
      </div>
      <div className="mb-3">
        <div className="flex items-center gap-1 text-sm font-semibold text-text-primary">
          <span className="mr-1">{match.homeTeam.shortName}</span>
          <span className="text-text-muted">vs</span>
          <span className="ml-1 truncate">{match.awayTeam.shortName}</span>
        </div>
        <div className="text-xs text-text-secondary mt-1">
          {match.format} • Cycle {match.currentCycleNumber}
        </div>
      </div>
      <div className="mt-auto pt-3 border-t border-border/50">
        <span className="text-xs font-medium text-accent">Open scorecard →</span>
      </div>
    </Link>
  );
}
