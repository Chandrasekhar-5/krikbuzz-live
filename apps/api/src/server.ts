import "dotenv/config";

import type { Server } from "node:http";
import type { Express } from "express";

import { createApiApp } from "./app/api-app.js";
import { createApiDatabaseDependencies } from "./app/database-dependencies.js";
import { connectDatabase, disconnectDatabase, installDatabaseShutdownHooks } from "./db/prisma.js";
import { type JwtConfig, loadJwtConfig } from "./modules/auth/jwt.js";
import { MatchWebSocketService } from "./modules/matches/matches-ws.js";
import { setChatBroadcast } from "./app/api-app.js";
import { setLeaderboardBroadcast } from "./app/api-app.js";
import { SimulatorService } from "./modules/cricket/services/simulator.service.js";
import { OutboxProcessor } from "./modules/cricket/services/outbox-processor.js";

function parsePort(rawPort: string | undefined): number {
  const port = Number(rawPort ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be a valid TCP port.");
  }
  return port;
}

function listen(app: Express, port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port);
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve(server);
    };
    server.once("error", onError);
    server.once("listening", onListening);
  });
}

interface StartResult {
  server: Server;
  wsService: MatchWebSocketService;
  simulator?: SimulatorService;
  outboxProcessor?: OutboxProcessor;
}

async function startServer(port: number, jwtConfig: JwtConfig): Promise<StartResult> {
  try {
    const prisma = await connectDatabase();
    const dependencies = createApiDatabaseDependencies(prisma);
    const app = createApiApp(dependencies, jwtConfig);
    const server = await listen(app, port);
    const wsService = new MatchWebSocketService(server, prisma);
    setChatBroadcast((matchId, event) =>
      wsService.broadcastChat(matchId, event as { type: "chat"; matchId: string; messageId: string; userId: string; userName: string; text: string; createdAt: string }),
    );
    setLeaderboardBroadcast((matchId, event) =>
      wsService.broadcastLeaderboardUpdated(matchId, {
        type: "leaderboard.updated",
        matchId: event.matchId,
        matchOverId: event.matchOverId,
        actualRuns: event.actualRuns,
        actualBucket: event.actualBucket,
        settledPredictions: event.settledPredictions,
      }),
    );

    // Start the demo simulator only if demo environment variables are configured.
    const simulator = dependencies.simulator;
    if (
      simulator &&
      process.env.DEMO_MATCH_ID &&
      process.env.DEMO_STRIKER_TEAM_ID &&
      process.env.DEMO_BOWLER_TEAM_ID
    ) {
      await simulator.start().catch((error: unknown) => {
        // Simulator startup failure must not prevent the API from serving.
        console.error("Demo simulator failed to start.", error instanceof Error ? error.message : error);
      });
    }

    // Start the outbox processor with the API server. Startup failure must not
    // prevent the API from serving.
    const outboxProcessor = dependencies.outboxProcessor;
    await outboxProcessor.start().catch((error: unknown) => {
      console.error("Outbox processor failed to start.", error instanceof Error ? error.message : error);
    });

    return { server, wsService, simulator, outboxProcessor };
  } catch (error) {
    await disconnectDatabase().catch(() => undefined);
    throw error;
  }
}

async function main(): Promise<void> {
  const jwtConfig = loadJwtConfig();
  const port = parsePort(process.env.PORT);
  const { server, wsService, simulator, outboxProcessor } = await startServer(port, jwtConfig);

  console.log(`Krikbuzz API listening on port ${port}.`);
  installDatabaseShutdownHooks(() => new Promise<void>((resolve, reject) => {
    wsService.stop();
    simulator?.stop().catch(() => undefined);
    outboxProcessor?.stop().catch(() => undefined);
    server.close((error) => (error ? reject(error) : resolve()));
  }));
}

void main().catch((error: unknown) => {
  // Startup failures are intentionally concise and never include environment values.
  console.error("Krikbuzz API failed to start.", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
