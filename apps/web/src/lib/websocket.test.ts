import { describe, expect, it } from "vitest";
import { isLeaderboardUpdatedEvent } from "./websocket";
import type { LeaderboardUpdatedEvent } from "../types";

describe("isLeaderboardUpdatedEvent", () => {
  it("returns true for valid leaderboard.updated messages", () => {
    const event: LeaderboardUpdatedEvent = {
      type: "leaderboard.updated",
      matchId: "match-1",
      matchOverId: "over-1",
      actualRuns: 17,
      actualBucket: "11+",
      settledPredictions: 1,
    };
    expect(isLeaderboardUpdatedEvent(event)).toBe(true);
  });

  it("returns false for non-leaderboard.updated types", () => {
    expect(isLeaderboardUpdatedEvent({ type: "ball", seq: 1, matchId: "match-1", ball: {} as any })).toBe(false);
    expect(isLeaderboardUpdatedEvent({ type: "chat", matchId: "match-1", messageId: "msg-1", userId: "user-1", userName: "Alice", text: "Hello", createdAt: new Date().toISOString() })).toBe(false);
  });

  it("returns false when matchId is missing", () => {
    expect(isLeaderboardUpdatedEvent({ type: "leaderboard.updated", matchOverId: "over-1", actualRuns: 17, actualBucket: "11+", settledPredictions: 1 } as any)).toBe(false);
  });

  it("returns false when matchOverId is missing", () => {
    expect(isLeaderboardUpdatedEvent({ type: "leaderboard.updated", matchId: "match-1", actualRuns: 17, actualBucket: "11+", settledPredictions: 1 } as any)).toBe(false);
  });

  it("returns false when actualRuns is missing", () => {
    expect(isLeaderboardUpdatedEvent({ type: "leaderboard.updated", matchId: "match-1", matchOverId: "over-1", actualBucket: "11+", settledPredictions: 1 } as any)).toBe(false);
  });

  it("returns false when actualBucket is missing", () => {
    expect(isLeaderboardUpdatedEvent({ type: "leaderboard.updated", matchId: "match-1", matchOverId: "over-1", actualRuns: 17, settledPredictions: 1 } as any)).toBe(false);
  });

  it("returns false when settledPredictions is missing", () => {
    expect(isLeaderboardUpdatedEvent({ type: "leaderboard.updated", matchId: "match-1", matchOverId: "over-1", actualRuns: 17, actualBucket: "11+" } as any)).toBe(false);
  });

  it("returns false for null/undefined", () => {
    expect(isLeaderboardUpdatedEvent(null)).toBe(false);
    expect(isLeaderboardUpdatedEvent(undefined)).toBe(false);
    expect(isLeaderboardUpdatedEvent({})).toBe(false);
  });
});
