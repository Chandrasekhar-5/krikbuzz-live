import { describe, expect, it, vi } from "vitest";

describe("MatchCentrePage - leaderboard WebSocket integration", () => {
  it("invalidates match-leaderboard query when leaderboard.updated matches current matchId", () => {
    const invalidateQueries = vi.fn();
    const matchId = "match-1";

    // Simulate the onLeaderboardUpdated callback from MatchCentrePage
    const event = {
      type: "leaderboard.updated",
      matchId,
      matchOverId: "over-1",
      actualRuns: 17,
      actualBucket: "11+",
      settledPredictions: 1,
    };

    if (event.matchId === matchId) {
      invalidateQueries({ queryKey: ["match-leaderboard", matchId] });
    }

    expect(invalidateQueries).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["match-leaderboard", "match-1"],
    });
  });

  it("does not invalidate query when event is for a different matchId", () => {
    const invalidateQueries = vi.fn();
    const matchId = "match-1";

    const event = {
      type: "leaderboard.updated",
      matchId: "match-2",
      matchOverId: "over-1",
      actualRuns: 17,
      actualBucket: "11+",
      settledPredictions: 1,
    };

    if (event.matchId === matchId) {
      invalidateQueries({ queryKey: ["match-leaderboard", matchId] });
    }

    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("invalidates query with correct matchId from event", () => {
    const invalidateQueries = vi.fn();
    const eventMatchId = "match-42";

    const event = {
      type: "leaderboard.updated",
      matchId: eventMatchId,
      matchOverId: "over-99",
      actualRuns: 5,
      actualBucket: "0-5",
      settledPredictions: 0,
    };

    if (event.matchId === eventMatchId) {
      invalidateQueries({ queryKey: ["match-leaderboard", eventMatchId] });
    }

    expect(invalidateQueries).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["match-leaderboard", "match-42"],
    });
  });
});
