import { createBrowserRouter, RouterProvider } from "react-router-dom";
import React from "react";
import { MainLayout } from "../layouts/main-layout";

import { LoginPage } from "../../features/auth/pages/LoginPage";
import { RegisterPage } from "../../features/auth/pages/RegisterPage";
import { HomePage } from "../../features/home/pages/HomePage";
import { MatchListingPage } from "../../features/matches/pages/MatchListingPage";
import { MatchCentrePage } from "../../features/matches/pages/MatchCentrePage";
import { PredictionsPage } from "../../features/predictions/pages/PredictionsPage";
import { LeaderboardPage } from "../../features/leaderboard/pages/LeaderboardPage";
import { NotFoundPage } from "../../features/home/pages/NotFoundPage";

const router = createBrowserRouter([
  {
    path: "/",
    element: React.createElement(MainLayout as any) as React.ReactElement,
    children: [
      { index: true, element: React.createElement(HomePage as any) as React.ReactElement },
      { path: "login", element: React.createElement(LoginPage as any) as React.ReactElement },
      { path: "register", element: React.createElement(RegisterPage as any) as React.ReactElement },
      { path: "matches", element: React.createElement(MatchListingPage as any) as React.ReactElement },
      { path: "matches/:matchId", element: React.createElement(MatchCentrePage as any) as React.ReactElement },
      {
        path: "matches/:matchId/predictions",
        element: React.createElement(PredictionsPage as any) as React.ReactElement,
      },
      { path: "leaderboard", element: React.createElement(LeaderboardPage as any) as React.ReactElement },
    ],
  },
  { path: "*", element: React.createElement(NotFoundPage as any) as React.ReactElement },
]);

export default function AppRouter() {
  return React.createElement(RouterProvider as any, { router }) as React.ReactElement;
}
