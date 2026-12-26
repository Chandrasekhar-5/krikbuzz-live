import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "../../../components/ui/link";
import { Button } from "../../../components/ui/button";
import { Card, CardContent } from "../../../components/ui/card";
import { Badge } from "../../../components/ui/badge";
import { matchesApi, leaderboardApi } from "../../../lib/api";
import { useWebSocket } from "../../../lib/websocket";
import { computeMatchState } from "../../../lib/match-utils";
import { Scorebug } from "../../../components/scorebug";
import { TeamIdentity } from "../../../components/team-identity";
import { EmptyState } from "../../../components/empty-state";
import { ConnectionIndicator } from "../../../components/connection-indicator";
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

function MatchPreviewCard({ match }: { match: Match }) {
  return (
    <Link
      to={`/matches/${match.id}`}
      className="group rounded-xl border border-border bg-surface p-5 hover:border-border-hover hover:shadow-card-hover transition-all"
    >
      <div className="flex items-start justify-between mb-2">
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

export function HomePage() {
  const [liveMatchId, setLiveMatchId] = useState<string | null>(null);

  const { data: matches, isLoading: matchesLoading, error: matchesError } = useQuery({
    queryKey: ["matches"],
    queryFn: async () => {
      const res = await matchesApi.list();
      return res.matches;
    },
  });

  const matchList = matches ?? [];
  useEffect(() => {
    const live = matchList.find((m) => m.status === "LIVE");
    setLiveMatchId(live ? live.id : null);
  }, [matchList]);

  const liveMatch = matchList.find((m) => m.id === liveMatchId);
  const upcoming = matchList.filter((m) => m.status === "SCHEDULED");
  const completed = matchList.filter((m) => m.status === "COMPLETED");

  const { data: balls } = useQuery({
    queryKey: ["balls", liveMatchId],
    queryFn: async () => {
      if (!liveMatchId) return [];
      const res = await matchesApi.balls(liveMatchId, 0);
      return res.balls;
    },
    enabled: !!liveMatchId,
  });

  const { data: leaderboard, isLoading: leaderboardLoading } = useQuery({
    queryKey: ["leaderboard-global"],
    queryFn: async () => {
      const res = await leaderboardApi.global();
      return res.leaderboard;
    },
  });

  const state = liveMatch ? computeMatchState(balls ?? [], liveMatch?.oversLimit) : null;
  const homeInnings = state?.innings[0];
  const awayInnings = state?.innings[1];
  const { status: wsStatus } = useWebSocket({
    matchId: liveMatchId ?? "",
    since: 0,
    onBall: () => {},
    enabled: !!liveMatchId,
  });

  if (matchesLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-accent border-t-transparent rounded-full animate-spin" />
          <p className="text-text-secondary text-sm">Loading match centre…</p>
        </div>
      </div>
    );
  }

  if (matchesError) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-12">
        <EmptyState
          title="Unable to load matches"
          description="Please check your connection and try again."
          action={<Button variant="outline" onClick={() => window.location.reload()}>Reload</Button>}
        />
      </div>
    );
  }

  const isLive = liveMatch?.status === "LIVE";
  const liveOnAir = isLive && wsStatus === "connected";

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-border bg-surface-raised p-8 lg:p-12 shadow-card">
        <div className="grid gap-8 lg:gap-12 xl:grid-cols-12 items-center">
          <div className="xl:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-lg border border-accent/20 bg-accent/10 px-3 py-1 text-xs font-bold text-accent">
              Live cricket scores • Predictions • Leaderboards
            </span>
            <h1 className="mt-4 text-4xl font-display font-bold text-text-primary tracking-tighter lg:text-5xl">
              Every ball,<br />
              <span className="text-accent">every call.</span>
            </h1>
            <p className="mt-6 text-text-secondary text-lg max-w-lg">
              Follow live ball-by-ball action, submit over-by-over predictions,
              and climb the leaderboards.
            </p>
            <div className="mt-10 flex flex-wrap gap-4">
              <Link to="/register" className="btn btn-primary">
                Register <span aria-hidden="true">→</span>
              </Link>
              <Link to="/login" className="btn btn-outline">
                Sign in
              </Link>
              <Link to="/matches" className="btn btn-ghost">
                Match centre
              </Link>
            </div>
          </div>
          <div className="xl:col-span-5 flex justify-end">
            <div className="w-full max-w-sm">
              {liveMatch ? (
                <Card className="border border-border/60">
                  <CardContent className="pt-0 pb-0">
                    <div className="flex items-center justify-between p-5">
                      <div>
                        <h2 className="text-sm font-semibold text-text-primary uppercase tracking-wider">
                          Live now
                        </h2>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant="live" className="whitespace-nowrap">
                            {liveMatch.status}
                          </Badge>
                          <span className="text-[10px] font-mono text-text-muted">
                            {liveMatch.slug}
                          </span>
                        </div>
                      </div>
                      <ConnectionIndicator status={wsStatus} label="Feed" />
                    </div>
                    {state && state.hasData ? (
                      <div className="grid grid-cols-2 gap-4 p-5 border-t border-border/50">
                        <TeamIdentity
                          team={liveMatch.homeTeam}
                          score={homeInnings?.runs}
                          wickets={homeInnings?.wickets}
                          size="lg"
                          highlight={liveOnAir}
                        />
                        <TeamIdentity
                          team={liveMatch.awayTeam}
                          score={awayInnings?.runs}
                          wickets={awayInnings?.wickets}
                          size="lg"
                        />
                      </div>
                    ) : null}
                    <Scorebug
                      runs={state?.totalRuns ?? 0}
                      wickets={state?.totalWickets ?? 0}
                      overs={state?.totalOvers ?? "0.0"}
                      runRate={state?.runRate ?? "0.00"}
                      inningsLabel={`Innings ${state?.currentInnings ?? 1}`}
                      status={liveMatch.status}
                      connected={wsStatus === "connected"}
                      hasData={state?.hasData ?? false}
                      highlight={liveOnAir}
                    />
                    <div className="p-5">
                      <div className="flex items-center gap-3 text-xs">
                        <span className="flex items-center gap-1">
                          <span
                            className={liveOnAir
                              ? "w-1.5 h-1.5 rounded-full bg-accent animate-pulse"
                              : "w-1.5 h-1.5 rounded-full bg-text-muted"}
                          />
                          <span className={liveOnAir ? "text-accent" : "text-text-muted"}>
                            Live data feed
                          </span>
                        </span>
                        <Link
                          to={`/matches/${liveMatch.id}`}
                          className="text-xs font-medium text-accent hover:underline"
                        >
                          Ball by ball →
                        </Link>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <div className="rounded-xl border border-border bg-surface p-6 text-center">
                  <p className="text-text-secondary text-sm">
                    No live match right now.
                  </p>
                  {upcoming.length > 0 && (
                    <Link
                      to="/matches"
                      className="mt-4 inline-block text-xs font-medium text-accent hover:underline"
                    >
                      View upcoming matches →
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Stats row */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Object.entries({
          LIVE: matchList.filter((m) => m.status === "LIVE").length,
          SCHEDULED: matchList.filter((m) => m.status === "SCHEDULED").length,
          COMPLETED: matchList.filter((m) => m.status === "COMPLETED").length,
          PREDICTORS: leaderboard?.length ?? 0,
        }).map(([label, value]) => (
          <Card key={label} className="border border-border/60">
            <CardContent className="pt-0">
              <div className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs text-text-muted uppercase tracking-wider font-semibold">
                    {label}
                  </p>
                  <p className="text-2xl font-display font-bold text-text-primary">{value}</p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-surface/50 flex items-center justify-center">
                  {label === "LIVE" && <span className="text-[12px]">⏯</span>}
                  {label === "SCHEDULED" && <span className="text-[12px]">📅</span>}
                  {label === "COMPLETED" && <span className="text-[12px]">✓</span>}
                  {label === "PREDICTORS" && <span className="text-[12px]">🏆</span>}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      {/* Upcoming / recent matches */}
      <section className="grid gap-8 xl:grid-cols-2">
        <div className="xl:col-span-2">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-display font-bold text-text-primary">
              Upcoming matches
            </h2>
            <Link to="/matches" className="text-xs font-medium text-accent hover:underline">
              View all
            </Link>
          </div>
          {upcoming.length > 0 ? (
            <div className="grid md:grid-cols-3 gap-4">
              {upcoming.map((match) => (
                <MatchPreviewCard key={match.id} match={match} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No upcoming matches"
              description="Check back soon for scheduled fixtures."
            />
          )}
        </div>

        <div className="xl:col-span-2">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-display font-bold text-text-primary">
              Recent results
            </h2>
            <Link to="/matches" className="text-xs font-medium text-accent hover:underline">
              View all
            </Link>
          </div>
          {completed.length > 0 ? (
            <div className="space-y-3">
              {completed.slice(0, 6).map((match) => (
                <MatchPreviewCard key={match.id} match={match} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No recent results"
              description="Completed matches will appear here."
            />
          )}
        </div>
      </section>

      {/* Leaderboard highlight */}
      <section>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-display font-bold text-text-primary">
            Top predictors
          </h2>
          <Link to="/leaderboard" className="text-xs font-medium text-accent hover:underline">
            Full leaderboard
          </Link>
        </div>
        <Card className="border border-border/60">
          <CardContent className="pt-0">
            {leaderboardLoading ? (
              <div className="p-8 text-center">
                <div className="h-4 w-8 rounded-full bg-accent animate-pulse mx-auto mb-3" />
                <p className="text-text-secondary text-sm">Loading leaderboard…</p>
              </div>
            ) : leaderboard?.length ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-center p-5">
                {leaderboard.slice(0, 4).map((entry) => (
                  <div
                    key={entry.userId}
                    className="flex flex-col items-center gap-2"
                  >
                    <div className="h-10 w-10 rounded-full border border-border bg-surface flex items-center justify-center">
                      <span className="text-sm font-bold text-text-primary">
                        {entry.displayName.split(" ").map((p) => p.charAt(0)).join("").slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-text-primary truncate" title={entry.displayName}>
                      {entry.displayName}
                    </div>
                    <div className="text-2xl font-display font-bold font-numeric text-accent">
                      {entry.totalPoints}
                    </div>
                    <div className="text-[10px] text-text-muted">
                      {entry.correctPredictions} exact
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No predictions yet"
                description="Be the first to submit a prediction and take the top spot."
                action={
                  <Link to="/matches" className="inline-block text-xs font-medium text-accent hover:underline">
                    Explore matches
                  </Link>
                }
              />
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
