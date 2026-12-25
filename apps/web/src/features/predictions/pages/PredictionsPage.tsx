import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { predictionsApi, matchesApi } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { PREDICTION_BUCKETS } from "../../../types";

export function PredictionsPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [selectedBucket, setSelectedBucket] = useState("0-5");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const { data: matches } = useQuery({
    queryKey: ["matches"],
    queryFn: async () => {
      const res = await matchesApi.list();
      return res.matches;
    },
  });

  const match = (matches ?? []).find((m) => m.id === matchId);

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

  if (!match) {
    return (
      <div className="card text-center py-12">
        <h2 className="text-lg font-medium text-danger">Match not found</h2>
        <p className="text-text-secondary">The match you requested does not exist.</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="card text-center py-12">
        <h2 className="text-lg font-medium">Please log in to submit predictions</h2>
        <p className="text-text-secondary text-sm mb-4">
          You need to be authenticated to submit predictions.
        </p>
        <button
          onClick={() => navigate("/login")}
          className="btn btn-primary"
        >
          Login
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="card p-6">
        <h1 className="text-2xl font-bold mb-2">Submit Prediction</h1>
        <p className="text-text-secondary">
          Predict total runs for the current over in {match.slug}
        </p>
      </div>

      <div className="card p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Target Over: {1}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PREDICTION_BUCKETS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setSelectedBucket(b.value)}
                  className={`px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                    selectedBucket === b.value
                      ? "bg-accent text-background"
                      : "bg-surface-raised text-text-primary border border-border hover:bg-surface"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-md bg-danger/10 text-danger text-sm">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-md bg-accent/10 text-accent text-sm">
              {success}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary w-full"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Submitting..." : "Submit Prediction"}
          </button>
        </form>
      </div>
    </div>
  );
}
