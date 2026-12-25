import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { predictionsApi, matchesApi } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { PREDICTION_BUCKETS } from "../../../types";
import { Button } from "../../../components/ui/button";
import { Card, CardTitle, CardDescription, CardContent } from "../../../components/ui/card";
import { EmptyState } from "../../../components/empty-state";
import { Link } from "../../../components/ui/link";

export function PredictionsPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const { isAuthenticated } = useAuth();
  const [selectedBucket, setSelectedBucket] = useState<"0-5" | "6-10" | "11+">("0-5");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const { data: matches, isLoading, error: matchesError } = useQuery({
    queryKey: ["matches"],
    queryFn: async () => {
      const res = await matchesApi.list();
      return res.matches;
    },
  });

  const match = matchId ? (matches ?? []).find((m) => m.id === matchId) : undefined;

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-20">
        <div className="h-8 w-8 rounded-full border-2 border-accent border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-text-secondary text-sm">Loading match…</p>
      </div>
    );
  }

  if (matchesError) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center py-20">
        <EmptyState
          title="Unable to load match"
          description="Please check your connection and try again."
          action={<Link to="/matches" className="inline-block text-xs font-medium text-accent hover:underline">Browse matches</Link>}
        />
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchId || !isAuthenticated) return;
    setError("");
    setSuccess("");
    setIsSubmitting(true);
    try {
      await predictionsApi.submit(matchId, {
        innings: 1,
        over: 1,
        bucket: selectedBucket,
      });
      setSuccess("Prediction submitted successfully!");
    } catch (err: any) {
      setError(err?.message ?? "Prediction failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <CardTitle>Submit prediction</CardTitle>
          <CardDescription>
            Predict total runs for the current over in{" "}
            <span className="font-mono text-text-primary">{match.slug}</span>
          </CardDescription>
        </div>
        <Link to={`/matches/${matchId}`} className="btn btn-outline btn-sm">
          ← Back to match
        </Link>
      </div>

      {!isAuthenticated ? (
        <Card className="text-center">
          <CardContent className="p-10">
            <p className="text-text-secondary text-sm mb-5">
              Log in to submit predictions.
            </p>
            <div className="flex gap-2 justify-center">
              <Link to="/login" className="flex-1 btn btn-outline">
                Login
              </Link>
              <Link to="/register" className="flex-1 btn btn-primary">
                Register
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="pt-0 pb-1">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-3">
                  Target over — <span className="font-mono text-text-primary">Over 1</span>
                </label>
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
              </div>
              {error && (
                <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
                  {error}
                </div>
              )}
              {success && (
                <div className="rounded-lg border border-accent/30 bg-accent/5 p-3 text-xs text-accent">
                  {success}
                </div>
              )}
              <Button type="submit" variant="primary" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? "Submitting…" : "Submit prediction"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
