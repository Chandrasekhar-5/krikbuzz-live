import { describe, expect, it } from "vitest";
import { buildWebSocketBase, isLeaderboardUpdatedEvent } from "./websocket";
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

describe("buildWebSocketBase", () => {
  it("returns VITE_WS_BASE when configured", () => {
    expect(buildWebSocketBase({ VITE_WS_BASE: "wss://api.example.com" })).toBe(
      "wss://api.example.com",
    );
  });

  it("throws in production when VITE_API_BASE is missing", () => {
    expect(() => buildWebSocketBase({ PROD: true })).toThrow("VITE_API_BASE");
  });

  it("builds a wss URL from VITE_API_BASE in production", () => {
    expect(
      buildWebSocketBase({ PROD: true, VITE_API_BASE: "https://api.render.com" }),
    ).toBe("wss://api.render.com");
  });

  it("falls back to localhost in development", () => {
    expect(buildWebSocketBase({ PROD: false })).toBe("ws://localhost:3000");
  });

  it("does not silently fall back to the page origin in production", () => {
    expect(() => buildWebSocketBase({ PROD: true })).toThrow();
  });
});
