
/**
 * Shared API contracts for Krikbuzz Live.
 * Keep these definitions aligned with the API reconciliation document.
 */

import { z } from "zod";

// Authentication validation

export const signupSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
  name: z.string().trim().min(1).max(100),
});

export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

// Prediction validation

export const predictionBucketSchema = z.enum([
  "0-5",
  "6-10",
  "11+",
]);

export const submitPredictionSchema = z.object({
  innings: z.number().int().positive(),
  over: z.number().int().nonnegative(),
  bucket: predictionBucketSchema,
});

// Chat validation

export const sendChatMessageSchema = z.object({
  text: z.string().trim().min(1).max(500),
});

// Ask the Match validation

export const askMatchSchema = z.object({
  question: z.string().trim().min(1).max(1000),
});

// WebSocket validation

export const ballSchema = z.object({
  innings: z.number().int().positive(),
  over: z.number().int().nonnegative(),
  ball: z.number().int().positive(),
  batRuns: z.number().int().nonnegative(),
  extraRuns: z.number().int().nonnegative(),
  totalRuns: z.number().int().nonnegative(),
  isLegal: z.boolean(),
  isWicket: z.boolean(),
  cycleNumber: z.number().int().positive(),
});

export const ballEventSchema = z.object({
  type: z.literal("ball"),
  seq: z.number().int().positive(),
  matchId: z.string().min(1),
  ball: ballSchema,
});

// Inferred request types

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SubmitPredictionInput = z.infer<
  typeof submitPredictionSchema
>;
export type SendChatMessageInput = z.infer<
  typeof sendChatMessageSchema
>;
export type AskMatchInput = z.infer<typeof askMatchSchema>;



export type UserRole = "fan" | "admin";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

// Authentication

export interface SignupRequest {
  email: string;
  password: string;
  name: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

// Match delivery

export interface Ball {
  innings: number;
  over: number;
  ball: number;
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  cycleNumber: number;
}

export interface BallEvent {
  type: "ball";
  seq: number;
  matchId: string;
  ball: Ball;
}

export interface BallsResponse {
  balls: BallEvent[];
}

// Predictions

export type PredictionBucket = "0-5" | "6-10" | "11+";

export interface SubmitPredictionRequest {
  innings: number;
  over: number;
  bucket: PredictionBucket;
}

export interface Prediction {
  id: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: "SUBMITTED";
}

export interface SubmitPredictionResponse {
  prediction: Prediction;
}

// Chat

export interface SendChatMessageRequest {
  text: string;
}

export interface ChatMessage {
  id: string;
  user: Pick<User, "id" | "name">;
  text: string;
  createdAt: string;
}

export interface SendChatMessageResponse {
  message: ChatMessage;
}

// Ask the Match

export interface AskMatchRequest {
  question: string;
}

export interface AskMatchResponse {
  answer: string;
  sources?: string[];
  insufficientData?: boolean;
}

// Health

export interface HealthResponse {
  status: "ok";
}

// API errors

export interface ApiError {
  error: {
    code: string;
    message: string;
    details: unknown[];
  };
}
