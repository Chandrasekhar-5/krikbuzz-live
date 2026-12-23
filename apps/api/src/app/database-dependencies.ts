import type { PrismaClient } from "../../generated/prisma/client";
import { connectDatabase, getPrismaClient, installDatabaseShutdownHooks } from "../db/prisma";
import { CycleTransitionService } from "../modules/cricket/services/cycle-transition.service";
import { DeliveryPersistenceService } from "../modules/cricket/services/delivery-persistence.service";
import {
  PredictionService,
  PredictionSettlementService,
} from "../modules/cricket/services/prediction.service";

/** Dependencies to pass to future route, simulator, and worker modules. */
export interface ApiDatabaseDependencies {
  prisma: PrismaClient;
  deliveries: DeliveryPersistenceService;
  predictions: PredictionService;
  settlements: PredictionSettlementService;
  cycles: CycleTransitionService;
}

export function createApiDatabaseDependencies(
  prisma: PrismaClient = getPrismaClient(),
): ApiDatabaseDependencies {
  return {
    prisma,
    deliveries: new DeliveryPersistenceService(prisma),
    predictions: new PredictionService(prisma),
    settlements: new PredictionSettlementService(prisma),
    cycles: new CycleTransitionService(prisma),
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
