import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { matchesApi, predictionsApi, leaderboardApi } from "../../../lib/api";
import { useWebSocket, type ChatEvent } from "../../../lib/websocket";
import { useAuth } from "../../../lib/auth";
import { PREDICTION_BUCKETS, type BallEvent } from "../../../types";
import { ChatPanel } from "../components/ChatPanel";
import { computeMatchState } from "../../../lib/match-utils";
import { Button } from "../../../components/ui/button";
import { Card, CardTitle, CardDescription, CardContent } from "../../../components/ui/card";
import { Scorebug } from "../../../components/scorebug";
import { TeamIdentity } from "../../../components/team-identity";
import { MatchStatus } from "../../../components/match-status";
import { ConnectionIndicator, ConnectionBanner } from "../../../components/connection-indicator";
import { OversTimeline } from "../../../components/overs-timeline";
import { BallRow } from "../../../components/ball-row";
import { InningsSummary } from "../../../components/innings-summary";
import { EmptyState } from "../../../components/empty-state";
import { LeaderboardTable } from "../../../components/leaderboard-table";
import { Link } from "../../../components/ui/link";

export function MatchCentrePage() {
  const { matchId } = useParams<{ matchId: string }>();
  const { user, isAuthenticated } = useAuth();
  const [predictionError, setPredictionError] = useState<string | null>(null);
  const [selectedBucket, setSelectedBucket] = useState<"0-5" | "6-10" | "11+">("0-5");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const ballsRef = useRef<HTMLDivElement>(null);
  const { data: matches, isLoading: matchesLoading } = useQuery({
    queryKey: ["matches"],
    queryFn: async () => {
      const res = await matchesApi.list();
      return res.matches;
    },
  });

  const match = matchId ? (matches ?? []).find((m) => m.id === matchId) : undefined;

  const queryClient = useQueryClient();

  const { data: apiBalls, isLoading: ballsLoading, refetch: refetchBalls } =
    useQuery({
      queryKey: ["balls", matchId],
      queryFn: async () => {
        if (!matchId) return [];
        const res = await matchesApi.balls(matchId, 0);
        return res.balls;
      },
      enabled: !!matchId,
    });

  const { data: leaderboard, isLoading: leaderboardLoading } = useQuery({
    queryKey: ["match-leaderboard", matchId],
    queryFn: async () => {
      if (!matchId) return [];
      const res = await leaderboardApi.match(matchId);
      return res.leaderboard;
    },
    enabled: !!matchId,
  });

  const state = match ? computeMatchState(apiBalls ?? [], match.oversLimit) : null;
  const homeInnings = state?.innings[0];
  const awayInnings = state?.innings[1];
  const latestBall = state?.latestBall;
  const currentOver = latestBall
    ? { over: latestBall.over, innings: latestBall.innings }
    : { over: 1, innings: 1 };

  const [feedBalls, setFeedBalls] = useState(apiBalls ?? []);
  const chatHandlerRef = useRef<((message: any) => void) | null>(null);

  const { status: wsStatus, connected } = useWebSocket({
    matchId: matchId || "",
    since: 0,
    onBall: useCallback((ball: BallEvent) => {
      setFeedBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        const updated = [...prev, ball].sort((a, b) => a.seq - b.seq);
        return updated.slice(-200);
      });
      if (ballsRef.current) {
        ballsRef.current.scrollTop = ballsRef.current.scrollHeight;
      }
    }, []),
    onChat: useCallback((chat: ChatEvent) => {
      const message = {
        id: chat.messageId,
        user: { id: chat.userId, name: chat.userName },
        text: chat.text,
        createdAt: chat.createdAt,
      };
      chatHandlerRef.current?.(message);
    }, []),
    onLeaderboardUpdated: useCallback(
      (event: { type: string; matchId: string; matchOverId: string; actualRuns: number; actualBucket: string; settledPredictions: number }) => {
        if (event.matchId === matchId) {
          queryClient.invalidateQueries({ queryKey: ["match-leaderboard", matchId] });
        }
      },
      [matchId, queryClient],
    ),
    enabled: !!matchId,
  });

  // Sync the feed with fresh REST data (e.g. after a manual refresh).
  useEffect(() => {
    setFeedBalls(apiBalls ?? []);
  }, [apiBalls]);

  useEffect(() => {
    if (!match) return;
    document.title = `${match.homeTeam.shortName} vs ${match.awayTeam.shortName} - Krikbuzz`;
  }, [match]);

  const handlePredictionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchId || !isAuthenticated || !user) return;
    setPredictionError(null);
    setIsSubmitting(true);
    try {
      await predictionsApi.submit(matchId, {
        innings: currentOver.innings,
        over: currentOver.over,
        bucket: selectedBucket,
      });
      setSelectedBucket("0-5");
    } catch (err: any) {
      setPredictionError(err?.message ?? "Prediction failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (matchesLoading || ballsLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-20">
        <div className="h-8 w-8 rounded-full border-2 border-accent border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-text-secondary text-sm">Loading match…</p>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-20">
        <EmptyState
          title="Match not found"
          description="The match you requested does not exist."
          action={<Link to="/matches" className="inline-block text-xs font-medium text-accent hover:underline">Browse matches</Link>}
        />
      </div>
    );
  }

  const isLive = match.status === "LIVE";
  const liveOnAir = isLive && connected;

  return (
    <div className="space-y-8">
      {/* Match header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 border-b border-border/60 pb-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <MatchStatus status={match.status} isDemo={match.isDemo} live={liveOnAir} />
            <span className="text-[10px] font-mono text-text-muted">{match.slug}</span>
          </div>
          <h1 className="text-2xl font-display font-bold text-text-primary text-balance">
            {match.homeTeam.name} vs {match.awayTeam.name}
          </h1>
          <p className="text-text-secondary text-sm">
            {match.format} • {match.isDemo ? `Cycle ${match.currentCycleNumber}` : "Innings 1"} •{" "}
            {new Date(match.createdAt).toLocaleDateString(undefined, {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
          <ConnectionIndicator status={wsStatus} label="Feed" />
          {(!connected || !isLive) && (
            <ConnectionBanner status={wsStatus} matchLive={isLive} />
          )}
        </div>
      </div>

      {/* Broadcast scoreboard */}
      <div className="rounded-3xl border border-border bg-surface-raised shadow-card p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center gap-6">
          <TeamIdentity
            team={match.homeTeam}
            score={homeInnings?.runs ?? undefined}
            wickets={homeInnings?.wickets ?? undefined}
            size="lg"
            highlight={liveOnAir}
          />
          <div className="flex-1">
            <Scorebug
              runs={state?.totalRuns ?? 0}
              wickets={state?.totalWickets ?? 0}
              overs={state?.totalOvers ?? "0.0"}
              runRate={state?.runRate ?? "0.00"}
              inningsLabel={`Innings ${state?.currentInnings ?? 1}`}
              status={match.status}
              connected={connected}
              hasData={state?.hasData ?? false}
              highlight={liveOnAir}
            />
          </div>
          <TeamIdentity
            team={match.awayTeam}
            score={awayInnings?.runs ?? undefined}
            wickets={awayInnings?.wickets ?? undefined}
            size="lg"
          />
        </div>
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs text-text-muted">
          <div className="flex items-center gap-3">
            <span>
              <span className="font-numeric text-text-primary">{state?.innings.length ?? 0}</span>{" "}
              innings
            </span>
            <span>•</span>
            <span>Overs limit: {match.oversLimit}</span>
          </div>
          <span>{match.isDemo ? "Demo match — cycle history preserved" : "Official match"}</span>
          <button
            onClick={() => refetchBalls()}
            className="btn btn-ghost btn-sm flex items-center gap-1.5 hover:text-accent"
            disabled={ballsLoading}
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="grid gap-8 xl:grid-cols-12">
        {/* Left: ball-by-ball feed */}
        <div className="xl:col-span-8 min-w-0">
          <Card>
            <CardTitle className="mb-4">Ball by ball</CardTitle>
            <CardContent>
              <div className="mb-6">
                <OversTimeline
                  balls={feedBalls}
                  limit={6}
                  currentOver={currentOver}
                />
              </div>
              <div
                ref={ballsRef}
                className="max-h-[640px] overflow-y-auto pr-2 space-y-2"
              >
                {feedBalls.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-text-secondary">
                      {connected ? "Waiting for the first delivery…" : "Connecting to live feed…"}
                    </p>
                  </div>
                ) : (
                  [...feedBalls].reverse().map((ball) => (
                    <BallRow key={ball.seq} ball={ball} />
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: innings stats, predictions, leaderboard, chat */}
        <div className="xl:col-span-4 min-w-0">
          {/* Innings summaries */}
          {state?.innings.length ? (
            <Card className="mb-6">
              <CardTitle className="mb-4">Innings</CardTitle>
              <CardContent className="pt-0 pb-1">
                <div className="space-y-3">
                  {state.innings.map((inn) => (
                    <InningsSummary
                      key={inn.innings}
                      innings={inn.innings}
                      balls={feedBalls.filter((b) => b.ball.innings === inn.innings)}
                      oversLimit={match.oversLimit}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Prediction panel */}
          <Card className="mb-6">
            <CardTitle className="mb-4">Submit prediction</CardTitle>
            <CardDescription className="mb-4">
              Predict total runs in over {currentOver.over} of innings {currentOver.innings}.
            </CardDescription>
            <CardContent className="pt-0">
              {!isAuthenticated ? (
                <div className="rounded-xl border border-border bg-surface p-5 text-center">
                  <p className="text-text-secondary text-sm mb-5">
                    Log in to submit predictions and join the match chat.
                  </p>
                  <div className="flex gap-2">
                    <Link to="/login" className="flex-1 btn btn-outline">
                      Login
                    </Link>
                    <Link to="/register" className="flex-1 btn btn-primary">
                      Register
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handlePredictionSubmit} className="space-y-4">
                  <div className="grid grid-cols-3 gap-2">
                    {PREDICTION_BUCKETS.map((b) => (
                      <Button
                        key={b.value}
                        type="button"
                        variant={selectedBucket === b.value ? "primary" : "outline"}
                        size="sm"
                        onClick={() => setSelectedBucket(b.value)}
                        className="h-11 text-sm"
                      >
                        {b.label}
                      </Button>
                    ))}
                  </div>
                  {predictionError && (
                    <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
                      {predictionError}
                    </div>
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "Submitting…" : "Submit prediction"}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Match leaderboard */}
          <Card className="mb-6">
            <div className="flex items-center justify-between mb-4">
              <CardTitle>Match leaderboard</CardTitle>
            </div>
            <CardContent className="pt-0 pb-1">
              {leaderboardLoading ? (
                <div className="h-24 flex items-center justify-center">
                  <div className="h-3 w-12 rounded-full bg-accent animate-pulse" />
                </div>
              ) : leaderboard?.length ? (
                <LeaderboardTable entries={leaderboard} />
              ) : (
                <div className="p-6 text-center">
                  <p className="text-text-secondary text-sm">No predictions settled yet.</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Chat */}
          <Card>
            <CardTitle className="mb-4">Match chat</CardTitle>
            <CardContent className="pt-0 pb-1 h-[520px] flex flex-col min-h-[400px]">
              <ChatPanel
                matchId={matchId ?? ""}
                onNewMessage={(handler) => {
                  chatHandlerRef.current = handler;
                }}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
