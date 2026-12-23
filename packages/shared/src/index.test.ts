
import { describe, expect, it } from "vitest";
import {
  signupSchema,
  loginSchema,
  predictionBucketSchema,
  submitPredictionSchema,
  sendChatMessageSchema,
  askMatchSchema,
  ballEventSchema,
} from "./index";

describe("Authentication schemas", () => {
  it("accepts valid signup data", () => {
    expect(
      signupSchema.safeParse({
        email: "fan@example.com",
        password: "password123",
        name: "Fan",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid email", () => {
    expect(
      signupSchema.safeParse({
        email: "invalid",
        password: "password123",
        name: "Fan",
      }).success,
    ).toBe(false);
  });

  it("accepts valid login data", () => {
    expect(
      loginSchema.safeParse({
        email: "fan@example.com",
        password: "password123",
      }).success,
    ).toBe(true);
  });
});

describe("Prediction schemas", () => {
  it.each(["0-5", "6-10", "11+"])(
    "accepts bucket %s",
    (bucket) => {
      expect(predictionBucketSchema.safeParse(bucket).success).toBe(true);
    },
  );

  it("rejects unsupported buckets", () => {
    expect(predictionBucketSchema.safeParse("12-15").success).toBe(false);
  });

  it("accepts a valid prediction", () => {
    expect(
      submitPredictionSchema.safeParse({
        innings: 1,
        over: 12,
        bucket: "6-10",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid innings", () => {
    expect(
      submitPredictionSchema.safeParse({
        innings: 0,
        over: 12,
        bucket: "6-10",
      }).success,
    ).toBe(false);
  });
});

describe("Chat and Ask schemas", () => {
  it("rejects empty chat messages", () => {
    expect(sendChatMessageSchema.safeParse({ text: " " }).success).toBe(false);
  });

  it("accepts a valid question", () => {
    expect(
      askMatchSchema.safeParse({
        question: "Who scored the most runs?",
      }).success,
    ).toBe(true);
  });
});

describe("WebSocket ball event schema", () => {
  it("accepts a valid ball event", () => {
    expect(
      ballEventSchema.safeParse({
        type: "ball",
        seq: 101,
        matchId: "demo-match",
        ball: {
          innings: 1,
          over: 12,
          ball: 3,
          batRuns: 4,
          extraRuns: 0,
          totalRuns: 4,
          isLegal: true,
          isWicket: false,
          cycleNumber: 1,
        },
      }).success,
    ).toBe(true);
  });

  it("rejects a non-positive sequence", () => {
    expect(
      ballEventSchema.safeParse({
        type: "ball",
        seq: 0,
        matchId: "demo-match",
        ball: {
          innings: 1,
          over: 12,
          ball: 3,
          batRuns: 4,
          extraRuns: 0,
          totalRuns: 4,
          isLegal: true,
          isWicket: false,
          cycleNumber: 1,
        },
      }).success,
    ).toBe(false);
  });
});
