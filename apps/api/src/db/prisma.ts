import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.js";

declare global {
  // Kept on globalThis so tsx/watch reloads reuse the process-level database pool.
  // eslint-disable-next-line no-var
  var __krikbuzzPrismaClient: PrismaClient | undefined;
  // eslint-disable-next-line no-var
  var __krikbuzzPrismaShutdownInstalled: boolean | undefined;
  // eslint-disable-next-line no-var
  var __krikbuzzPrismaDisconnecting: Promise<void> | undefined;
}

/**
 * Creates an uncached Prisma 7 client. Tests may use this for isolated clients;
 * API process code should use getPrismaClient instead.
 */
export function createPrismaClient(databaseUrl: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString: databaseUrl });

  return new PrismaClient({ adapter });
}

/** Returns the one Prisma client owned by the current API process. */
export function getPrismaClient(databaseUrl = process.env.DATABASE_URL): PrismaClient {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to initialize the API database client.");
  }

  globalThis.__krikbuzzPrismaClient ??= createPrismaClient(databaseUrl);
  return globalThis.__krikbuzzPrismaClient;
}

/** Opens the process-owned database client during API startup. */
export async function connectDatabase(): Promise<PrismaClient> {
  const prisma = getPrismaClient();
  await prisma.$connect();
  return prisma;
}

/** Disconnects once, even if both a signal and a caller request shutdown. */
export async function disconnectDatabase(): Promise<void> {
  const prisma = globalThis.__krikbuzzPrismaClient;
  if (!prisma) return;

  globalThis.__krikbuzzPrismaDisconnecting ??= prisma.$disconnect().finally(() => {
    globalThis.__krikbuzzPrismaClient = undefined;
    globalThis.__krikbuzzPrismaDisconnecting = undefined;
  });
  await globalThis.__krikbuzzPrismaDisconnecting;
}

/**
 * Installs process termination handling once. The callback is injectable so a
 * future server can close HTTP/WebSocket listeners before exiting.
 */
export function installDatabaseShutdownHooks(
  beforeDisconnect: () => Promise<void> | void = () => undefined,
): void {
  if (globalThis.__krikbuzzPrismaShutdownInstalled) return;
  globalThis.__krikbuzzPrismaShutdownInstalled = true;

  const shutdown = (signal: "SIGINT" | "SIGTERM") => {
    void (async () => {
      try {
        await beforeDisconnect();
        await disconnectDatabase();
        process.exitCode = 0;
      } catch (error) {
        console.error(`Failed to shut down after ${signal}.`, error);
        process.exitCode = 1;
      }
    })();
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}
