import { Router } from "express";
import { z } from "zod";

import type { JwtConfig } from "../auth/jwt";
import { requireAuthentication, requireRoles } from "../auth/auth.middleware.js";
import { submitPredictionSchema } from "@krikbuzz/shared";
import { PredictionService } from "../cricket/services/prediction.service.js";

export function createPredictionRouter(
  service: PredictionService,
  jwtConfig: JwtConfig,
): Router {
  const router = Router();

  router.post(
    "/matches/:id/predictions",
    requireAuthentication(jwtConfig),
    requireRoles("FAN"),
    async (request, response) => {
      const parsed = submitPredictionSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(422).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request validation failed.",
            details: parsed.error.issues,
          },
        });
        return;
      }

      const auth = (request as Express.Request & { auth?: { userId: string } }).auth;
      if (!auth) {
        response.status(401).json({
          error: { code: "UNAUTHORIZED", message: "Authentication required.", details: [] },
        });
        return;
      }

      const inningsNumber = parsed.data.innings;
      if (inningsNumber !== 1 && inningsNumber !== 2) {
        response.status(422).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Innings must be 1 or 2.",
            details: [],
          },
        });
        return;
      }

      try {
        const prediction = await service.submit({
          matchId: typeof request.params.id === "string" ? request.params.id : request.params.id[0],
          userId: auth.userId,
          inningsNumber: inningsNumber as 1 | 2,
          overNumber: parsed.data.over,
          bucket: parsed.data.bucket,
        });

        response.status(201).json({ prediction });
      } catch (error: any) {
        if (error?.code === "CONFLICT") {
          response.status(409).json({
            error: { code: "CONFLICT", message: error.message, details: [] },
          });
          return;
        }
        if (error?.code === "FORBIDDEN") {
          response.status(403).json({
            error: { code: "FORBIDDEN", message: error.message, details: [] },
          });
          return;
        }
        if (error?.code === "NOT_FOUND") {
          response.status(404).json({
            error: { code: "NOT_FOUND", message: error.message, details: [] },
          });
          return;
        }
        if (error?.code === "VALIDATION") {
          response.status(422).json({
            error: { code: "VALIDATION_ERROR", message: error.message, details: [] },
          });
          return;
        }
        throw error;
      }
    },
  );

  return router;
}
