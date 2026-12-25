import type { PrismaClient } from "../../generated/prisma/client";
import { connectDatabase, getPrismaClient, installDatabaseShutdownHooks } from "../db/prisma.js";
import { CycleTransitionService } from "../modules/cricket/services/cycle-transition.service.js";
import { DeliveryPersistenceService } from "../modules/cricket/services/delivery-persistence.service.js";
import {
  PredictionService,
  PredictionSettlementService,
} from "../modules/cricket/services/prediction.service.js";
import { SimulatorService } from "../modules/cricket/services/simulator.service.js";

/** Dependencies to pass to future route, simulator, and worker modules. */
export interface ApiDatabaseDependencies {
  prisma: PrismaClient;
  deliveries: DeliveryPersistenceService;
  predictions: PredictionService;
  settlements: PredictionSettlementService;
  cycles: CycleTransitionService;
  simulator: SimulatorService;
}

export function createApiDatabaseDependencies(
  prisma: PrismaClient = getPrismaClient(),
): ApiDatabaseDependencies {
  const deliveries = new DeliveryPersistenceService(prisma);
  return {
    prisma,
    deliveries,
    predictions: new PredictionService(prisma),
    settlements: new PredictionSettlementService(prisma),
    cycles: new CycleTransitionService(prisma),
    simulator: new SimulatorService(prisma, deliveries, {
      matchId: process.env.DEMO_MATCH_ID ?? "",
      strikerTeamId: process.env.DEMO_STRIKER_TEAM_ID ?? "",
      bowlerTeamId: process.env.DEMO_BOWLER_TEAM_ID ?? "",
      deliveryIntervalMs: process.env.DEMO_INTERVAL_MS
        ? Number(process.env.DEMO_INTERVAL_MS)
        : 2500,
    }),
  };
}

/** Composition root for a future API server; no HTTP listener is created here. */
export async function initializeApiDatabase(
  beforeDisconnect?: () => Promise<void> | void,
): Promise<ApiDatabaseDependencies> {
  const prisma = await connectDatabase();
  installDatabaseShutdownHooks(beforeDisconnect);
  return createApiDatabaseDependencies(prisma);
}
