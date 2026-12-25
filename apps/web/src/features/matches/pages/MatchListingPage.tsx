import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "../../../components/ui/link";
import { matchesApi } from "../../../lib/api";
import { Match } from "../../../types";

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
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card text-center py-12">
        <h2 className="text-lg font-medium text-danger mb-2">Unable to load matches</h2>
        <button
          onClick={() => refetch()}
          className="btn btn-primary"
        >
          Retry
        </button>
      </div>
    );
  }

  const live = (data ?? []).filter((m) => m.status === "LIVE");
  const scheduled = (data ?? []).filter((m) => m.status === "SCHEDULED");
  const completed = (data ?? []).filter((m) => m.status === "COMPLETED");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Matches</h1>
        <button onClick={() => refetch()} className="btn btn-outline text-sm">
          Refresh
        </button>
      </div>

      {demoMatchId && (
        <div className="card border-accent bg-accent/5">
          <div className="flex items-center justify-between p-4">
            <div>
              <h2 className="font-bold text-accent">Permanent Demo Match</h2>
              <p className="text-text-secondary text-sm">
                Stable URL — cycle history preserved across matches
              </p>
            </div>
            <Link
              to={`/matches/${demoMatchId}`}
              className="btn btn-primary"
            >
              View Demo Match
            </Link>
          </div>
        </div>
      )}

      {live.length > 0 && (
        <section>
          <h2 className="text-lg font-bold mb-3">Live</h2>
          <div className="grid md:grid-cols-2 gap-4">
            {live.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </div>
        </section>
      )}

      {scheduled.length > 0 && (
        <section>
          <h2 className="text-lg font-bold mb-3">Upcoming</h2>
          <div className="grid md:grid-cols-3 gap-4">
            {scheduled.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </div>
        </section>
      )}

      {completed.length > 0 && (
        <section>
          <h2 className="text-lg font-bold mb-3">Completed</h2>
          <div className="grid md:grid-cols-3 gap-4">
            {completed.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </div>
        </section>
      )}

      {(data ?? []).length === 0 && (
        <div className="card text-center py-12">
          <p className="text-text-secondary">No matches found.</p>
        </div>
      )}
    </div>
  );
}

function MatchCard({ match }: { match: Match }) {
  const statusColor =
    match.status === "LIVE" ? "bg-accent/10 text-accent border border-accent/20" :
    match.status === "SCHEDULED" ? "bg-info/10 text-info border border-info/20" :
    "bg-text-secondary/10 text-text-secondary border border-text-secondary/20";

  return (
    <Link
      to={`/matches/${match.id}`}
      className="card p-4 hover:border-accent/50 transition-colors cursor-pointer"
    >
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className={`badge ${statusColor}`}>{match.status}</span>
          {match.isDemo && <span className="badge bg-text-secondary/10 text-text-secondary">Demo</span>}
        </div>
        <span className="text-sm font-mono text-text-secondary">{match.slug}</span>
      </div>
      <div className="mb-2">
        <span className="text-text-primary font-medium">{match.homeTeam.name}</span>
        <span className="text-text-secondary">vs</span>
        <span className="text-text-primary font-medium">{match.awayTeam.name}</span>
      </div>
      <div className="flex items-center gap-2 text-sm text-text-secondary">
        <span>{match.format}</span>
        <span className="text-text-secondary">•</span>
        <span>Cycle {match.currentCycleNumber}</span>
      </div>
    </Link>
  );
}
