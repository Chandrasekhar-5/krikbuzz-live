import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { matchesApi, predictionsApi } from "../../../lib/api";
import { useWebSocket } from "../../../lib/websocket";
import { useAuth } from "../../../lib/auth";
import { PREDICTION_BUCKETS } from "../../../types";
import { ChatMessage } from "../components/ChatPanel";
import { ChatPanel } from "../components/ChatPanel";

export function MatchCentrePage() {
  const { matchId } = useParams<{ matchId: string }>();
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [predictionError, setPredictionError] = useState<string | null>(null);
  const [selectedBucket, setSelectedBucket] = useState<"0-5" | "6-10" | "11+">("0-5");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const ballsRef = useRef<HTMLDivElement>(null);

  const { data: matches } = useQuery({
    queryKey: ["matches"],
    queryFn: async () => {
      const res = await matchesApi.list();
      return res.matches;
    },
  });

  const match = (matches ?? []).find((m) => m.id === matchId);

  const [balls, setBalls] = useState<Array<any>>([]);
  const chatHandlerRef = useRef<((message: ChatMessage) => void) | null>(null);

  const { status: wsStatus, connected } = useWebSocket({
    matchId: matchId || "",
    since: 0,
    onBall: (ball) => {
      setBalls((prev) => {
        // Avoid duplicates
        if (prev.some((b: any) => b.seq === ball.seq)) return prev;
        const updated = [...prev, ball].sort((a: any, b: any) => a.seq - b.seq);
        return updated.slice(-20); // keep last 20 balls
      });
      if (ballsRef.current) {
        ballsRef.current.scrollTop = ballsRef.current.scrollHeight;
      }
    },
    onChat: (chat) => {
      const message: ChatMessage = {
        id: chat.messageId,
        user: { id: chat.userId, name: chat.userName },
        text: chat.text,
        createdAt: chat.createdAt,
      };
      // Deduplicate by message ID (sender sees own message once).
      chatHandlerRef.current?.(message);
    },
    enabled: !!matchId,
  });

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
        innings: 1,
        over: 1,
        bucket: selectedBucket,
      });
      setSelectedBucket("0-5");
    } catch (err: any) {
      setPredictionError(err?.message ?? "Prediction failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!match) {
    return (
      <div className="card text-center py-12">
        <h2 className="text-lg font-medium text-danger">Match not found</h2>
        <p className="text-text-secondary">The match you requested does not exist.</p>
      </div>
    );
  }

  const innings = match.isDemo ? `Cycle ${match.currentCycleNumber}` : "Innings 1";

  return (
    <div className="space-y-6">
      {/* Match header */}
      <div className="card p-6">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold">{match.homeTeam.name} vs {match.awayTeam.name}</h1>
            <p className="text-text-secondary text-sm">
              {match.format} • {innings} • {match.status}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`badge ${match.status === "LIVE" ? "badge-live" : match.status === "SCHEDULED" ? "badge-upcoming" : "badge-completed"}`}>
              {match.status}
            </span>
            {match.isDemo && (
              <span className="badge bg-text-secondary/10 text-text-secondary">
                Demo
              </span>
            )}
          </div>
        </div>

        {/* Scoreboard */}
        <div className="mt-6 flex flex-col lg:flex-row gap-6 items-start">
          <div className="flex-1 bg-surface-raised rounded-xl p-4 border border-border">
            <div className="flex items-center justify-between mb-2">
              <span className="text-text-secondary text-sm">{match.homeTeam.shortName}</span>
              <span className="text-3xl font-bold font-mono text-text-primary">0</span>
            </div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-text-secondary text-sm">{match.awayTeam.shortName}</span>
              <span className="text-3xl font-bold font-mono text-text-primary">0</span>
            </div>
            <div className="mt-2 pt-2 border-t border-border/50">
              <span className="text-sm text-text-secondary">Overs</span>
              <span className="text-lg font-mono text-text-primary">0.0</span>
            </div>
          </div>

          <div className="flex-1 bg-surface-raised rounded-xl p-4 border border-border">
            <div className="flex items-center justify-between mb-2">
              <span className="text-text-secondary text-sm">Status</span>
              <span className={`badge ${match.status === "LIVE" ? "badge-live" : "badge-upcoming"}`}>
                {match.status}
              </span>
            </div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-text-secondary text-sm">Connection</span>
              <span className={`badge ${connected ? "badge-live" : "badge-upcoming"}`}>
                {wsStatus}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main content: balls on left, actions on right */}
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Ball-by-ball feed */}
        <div className="flex-1 lg:w-2/3">
          <div className="card p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-lg">Ball by Ball</h3>
              <span className="text-xs text-text-secondary">
                {balls.length} deliveries
              </span>
            </div>

            <div ref={ballsRef} className="max-h-[500px] overflow-y-auto space-y-2">
              {balls.length === 0 ? (
                <div className="text-center py-8 text-text-secondary">
                  No deliveries yet. {connected ? "Waiting for live action..." : "Connecting..."}
                </div>
              ) : (
                balls.map((ball) => (
                  <div
                    key={ball.seq}
                    className="flex items-start gap-3 p-3 rounded-lg border border-border/50 bg-surface/50"
                  >
                    <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-accent/20 text-accent border border-accent/30">
                      {ball.ball.ball}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 text-sm font-mono text-text-primary">
                        <span>Over {ball.ball.over}.{ball.ball.ball}</span>
                        <span className="text-text-secondary">•</span>
                        <span>Cycle {ball.ball.cycleNumber}</span>
                        <span className="text-text-secondary">•</span>
                        <span>{ball.ball.isLegal ? "Legal" : "Illegal"}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-bold">{ball.ball.totalRuns}</span>
                        <span className="text-text-secondary">runs</span>
                        {!ball.ball.isLegal && (
                          <span className="text-warning">({ball.ball.extraType})</span>
                        )}
                        {ball.ball.isWicket && (
                          <span className="text-danger">W</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Sidebar: predictions */}
        <div className="lg:w-1/3">
          <div className="card p-4">
            <h3 className="font-bold text-lg mb-4">Submit Prediction</h3>

            {!isAuthenticated ? (
              <div className="text-center py-4">
                <p className="text-text-secondary text-sm mb-4">
                  Please log in to submit predictions.
                </p>
                <button
                  onClick={() => navigate("/login")}
                  className="btn btn-primary w-full"
                >
                  Login
                </button>
              </div>
            ) : (
              <form onSubmit={handlePredictionSubmit} className="space-y-4">
                <p className="text-text-sm text-text-secondary">
                  Predict total runs for the current over:
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {PREDICTION_BUCKETS.map((b) => (
                    <button
                      key={b.value}
                      type="button"
                      onClick={() => setSelectedBucket(b.value)}
                      className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                        selectedBucket === b.value
                          ? "bg-accent text-background"
                          : "bg-surface-raised text-text-primary border border-border hover:bg-surface"
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                {predictionError && (
                  <div className="text-sm text-danger">{predictionError}</div>
                )}
                <button
                  type="submit"
                  className="btn btn-primary w-full"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Submitting..." : "Submit Prediction"}
                </button>
              </form>
            )}
          </div>

          <div className="mt-6 card p-4">
            <h3 className="font-bold text-lg mb-4">Match Leaderboard</h3>
            <div className="text-center py-4 text-text-secondary text-sm">
              Coming soon...
            </div>
          </div>

          <div className="mt-6">
            <ChatPanel
              matchId={matchId ?? ""}
              onNewMessage={(handler) => {
                chatHandlerRef.current = handler;
              }}
            />
          </div>
        </div>
      </div>

      <div className="mt-4 p-4 rounded-lg border border-border bg-surface/50">
        <p className="text-sm text-text-secondary">
          <strong>Connection:</strong>{" "}
          {wsStatus === "connected" ? "Live" : wsStatus === "reconnecting" ? "Reconnecting..." : "Offline"}
        </p>
      </div>
    </div>
  );
}
