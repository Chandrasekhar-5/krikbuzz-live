import { Router } from "express";

import { LeaderboardService } from "./leaderboard.service.js";

export function createLeaderboardRouter(service: LeaderboardService): Router {
  const router = Router();

  router.get("/matches/:id/leaderboard", async (request, response) => {
    const entries = await service.matchLeaderboard(request.params.id);
    response.status(200).json({ leaderboard: entries });
  });

  router.get("/leaderboard", async (_request, response) => {
    const entries = await service.globalLeaderboard();
    response.status(200).json({ leaderboard: entries });
  });

  return router;
}
