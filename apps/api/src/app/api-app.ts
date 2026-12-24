import express, { type Express } from "express";

import type { ApiDatabaseDependencies } from "./database-dependencies";
import { AuthService } from "../modules/auth/auth.service";
import { authErrorHandler, createAuthRouter } from "../modules/auth/auth.routes";
import { createDashboardRouter } from "../modules/dashboard/dashboard.routes";
import { type JwtConfig } from "../modules/auth/jwt";

export function createApiApp(
  dependencies: Pick<ApiDatabaseDependencies, "prisma">,
  jwtConfig: JwtConfig,
): Express {
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/auth", createAuthRouter(new AuthService(dependencies.prisma, jwtConfig)));
  app.use("/api/v1/dashboard", createDashboardRouter(jwtConfig));
  app.use(authErrorHandler);
  return app;
}
