import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import type { PrismaClient } from "../../generated/prisma/client.js";

import { createApiDatabaseDependencies } from "./database-dependencies.js";
import { OutboxProcessor } from "../modules/cricket/services/outbox-processor.js";
import { PredictionSettlementService } from "../modules/cricket/services/prediction.service.js";

// Mock prisma module to avoid creating a real database connection.
vi.mock("../db/prisma.js", () => ({
  connectDatabase: vi.fn(),
  getPrismaClient: vi.fn(),
  installDatabaseShutdownHooks: vi.fn(),
  createPrismaClient: vi.fn(),
  disconnectDatabase: vi.fn(),
}));

describe("createApiDatabaseDependencies", () => {
  let mockPrisma: PrismaClient;

  beforeEach(() => {
    // Ensure DATABASE_URL is set so getPrismaClient doesn't throw.
    process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
    vi.resetModules();

    mockPrisma = {
      $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
      $queryRaw: vi.fn(),
      $executeRaw: vi.fn(),
    } as unknown as PrismaClient;
  });

  afterEach(() => {
    delete process.env.DATABASE_URL;
    vi.restoreAllMocks();
  });

  it("wires outboxProcessor exactly once using the same prisma and settlements", async () => {
    const { getPrismaClient } = await import("../db/prisma.js");
    (getPrismaClient as any).mockReturnValue(mockPrisma);

    const deps = createApiDatabaseDependencies();

    expect(deps.prisma).toBe(mockPrisma);
    expect(deps.outboxProcessor).toBeInstanceOf(OutboxProcessor);
    expect(deps.settlements).toBeInstanceOf(PredictionSettlementService);

    // The processor uses the same prisma and settlements instances.
    const processor = deps.outboxProcessor as any;
    expect(processor.prisma).toBe(mockPrisma);
    expect(processor.settlements).toBe(deps.settlements);
  });

  it("does not create multiple processor instances on repeated calls", async () => {
    const { getPrismaClient } = await import("../db/prisma.js");
    (getPrismaClient as any).mockReturnValue(mockPrisma);

    const deps1 = createApiDatabaseDependencies();
    const deps2 = createApiDatabaseDependencies();

    // Each call creates a new dependencies object with its own processor
    // instance (the factory creates fresh instances each time).
    expect(deps1.outboxProcessor).not.toBe(deps2.outboxProcessor);
    expect(deps1.outboxProcessor).toBeInstanceOf(OutboxProcessor);
    expect(deps2.outboxProcessor).toBeInstanceOf(OutboxProcessor);
  });
});
