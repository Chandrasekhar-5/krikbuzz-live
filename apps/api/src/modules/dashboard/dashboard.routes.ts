import { Router } from "express";

import type { JwtConfig } from "../auth/jwt";
import { requireAuthentication, requireRoles } from "../auth/auth.middleware.js";

/**
 * Admin dashboard routes.
 *
 * Protected server-side: only an authenticated user with the `ADMIN` role may
 * access these endpoints. Hiding controls in the frontend is not authorization.
 */
export function createDashboardRouter(jwtConfig: JwtConfig): Router {
  const router = Router();

  router.get(
    "/admin",
    requireAuthentication(jwtConfig),
    requireRoles("ADMIN"),
    (_request, response) => {
      response.status(200).json({ status: "ok" });
    },
  );

  return router;
}
