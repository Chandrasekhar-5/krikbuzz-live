import "dotenv/config";

import type { Server } from "node:http";
import type { Express } from "express";

import { createApiApp } from "./app/api-app";
import { createApiDatabaseDependencies } from "./app/database-dependencies";
import { connectDatabase, disconnectDatabase, installDatabaseShutdownHooks } from "./db/prisma";
import { type JwtConfig, loadJwtConfig } from "./modules/auth/jwt";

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

async function startServer(port: number, jwtConfig: JwtConfig): Promise<Server> {
  try {
    const prisma = await connectDatabase();
    const dependencies = createApiDatabaseDependencies(prisma);
    const app = createApiApp(dependencies, jwtConfig);
    return await listen(app, port);
  } catch (error) {
    await disconnectDatabase().catch(() => undefined);
    throw error;
  }
}

async function main(): Promise<void> {
  const jwtConfig = loadJwtConfig();
  const port = parsePort(process.env.PORT);
  const server = await startServer(port, jwtConfig);

  console.log(`Krikbuzz API listening on port ${port}.`);
  installDatabaseShutdownHooks(() => new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
}

void main().catch((error: unknown) => {
  // Startup failures are intentionally concise and never include environment values.
  console.error("Krikbuzz API failed to start.", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
