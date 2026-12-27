import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";

import type { ApiDatabaseDependencies } from "./database-dependencies";
import { AuthService } from "../modules/auth/auth.service.js";
import { authErrorHandler, createAuthRouter } from "../modules/auth/auth.routes.js";
import { createDashboardRouter } from "../modules/dashboard/dashboard.routes.js";
import { MatchService } from "../modules/matches/matches.service.js";
import { createMatchesRouter } from "../modules/matches/matches.routes.js";
import { createPredictionRouter } from "../modules/predictions/predictions.routes.js";
import { PredictionService } from "../modules/cricket/services/prediction.service.js";
import { LeaderboardService } from "../modules/leaderboard/leaderboard.service.js";
import { createLeaderboardRouter } from "../modules/leaderboard/leaderboard.routes.js";
import { ChatService } from "../modules/chat/chat.service.js";
import { ChatModerator } from "../modules/chat/chat.moderation.js";
import { createChatRouter } from "../modules/chat/chat.routes.js";
import { type JwtConfig } from "../modules/auth/jwt";

/**
 * Optional chat WebSocket broadcast callback. Set after the HTTP server and
 * WebSocket service are created in server.ts. Route handlers read this at
 * request time, so it can be injected after app construction.
 */
let chatBroadcast: ((matchId: string, event: { type: string; matchId: string; messageId: string; userId: string; userName: string; text: string; createdAt: string }) => void) | undefined;

export function setChatBroadcast(
  fn: (matchId: string, event: { type: string; matchId: string; messageId: string; userId: string; userName: string; text: string; createdAt: string }) => void,
): void {
  chatBroadcast = fn;
}

/**
 * Optional leaderboard WebSocket broadcast callback. Set after the HTTP server
 * and WebSocket service are created in server.ts.
 */
let leaderboardBroadcast: ((matchId: string, event: { type: string; matchId: string; matchOverId: string; actualRuns: number; actualBucket: string; settledPredictions: number }) => void) | undefined;

export function setLeaderboardBroadcast(
  fn: (matchId: string, event: { type: string; matchId: string; matchOverId: string; actualRuns: number; actualBucket: string; settledPredictions: number }) => void,
): void {
  leaderboardBroadcast = fn;
}

/**
 * Reads the allowed CORS origins from the environment.
 *
 * Returns `false` (no cross-origin access) when `CORS_ORIGIN` is not set,
 * so the API is secure by default. The deployed frontend origin must be
 * listed explicitly via `CORS_ORIGIN` (comma-separated).
 */
function getCorsOrigin(environment: NodeJS.ProcessEnv = process.env): string[] | false {
  const raw = environment.CORS_ORIGIN;
  if (!raw || raw.trim().length === 0) {
    return false;
  }
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin): origin is string => origin.length > 0);
}

export function createApiApp(
  dependencies: Pick<ApiDatabaseDependencies, "prisma">,
  jwtConfig: JwtConfig,
): Express {
  const app = express();
  app.use(express.json({ limit: "16kb" }));

  // Security headers (JSON API: CSP not required).
  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );

  // Restricted CORS: only origins listed in CORS_ORIGIN may make cross-origin requests.
  app.use(
    cors({
      origin: getCorsOrigin(),
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: false,
      optionsSuccessStatus: 204,
    }),
  );

  // Public health check (no authentication required).
  app.get("/api/health", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  app.use("/api/auth", createAuthRouter(new AuthService(dependencies.prisma, jwtConfig)));
  app.use("/api/v1/dashboard", createDashboardRouter(jwtConfig));
  app.use("/api/matches", createMatchesRouter(new MatchService(dependencies.prisma)));
  app.use(
    "/api",
    createPredictionRouter(new PredictionService(dependencies.prisma), jwtConfig),
  );
  app.use("/api", createLeaderboardRouter(new LeaderboardService(dependencies.prisma)));
  const broadcast = chatBroadcast;
  app.use(
    "/api",
    createChatRouter(
      new ChatService(dependencies.prisma),
      jwtConfig,
      new ChatModerator(),
      broadcast ? (matchId: string, event: any) => broadcast(matchId, event) : undefined,
    ),
  );
  app.use(authErrorHandler);
  return app;
}
