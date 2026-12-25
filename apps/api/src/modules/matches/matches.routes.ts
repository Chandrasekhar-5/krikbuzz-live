import { Router } from "express";
import { z } from "zod";

import { HttpError } from "../auth/auth-errors.js";
import { MatchService } from "./matches.service.js";

const sinceParamSchema = z
  .string()
  .regex(/^\d+$/, "since must be a non-negative integer")
  .default("0")
  .transform((value) => BigInt(value));

export function createMatchesRouter(service: MatchService): Router {
  const router = Router();

  router.get("/", async (_request, response) => {
    const matches = await service.listMatches();
    response.status(200).json({ matches });
  });

  router.get("/:id/balls", async (request, response) => {
    const { id } = request.params;
    const sinceResult = sinceParamSchema.safeParse(request.query.since);
    if (!sinceResult.success) {
      throw new HttpError(
        422,
        "VALIDATION_ERROR",
        "Invalid query parameter: since.",
        sinceResult.error.issues,
      );
    }
    const since = sinceResult.data;

    const balls = await service.getBalls(id, since);
    response.status(200).json({ balls });
  });

  return router;
}
