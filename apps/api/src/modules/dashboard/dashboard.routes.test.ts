import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express, { type Express } from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { JwtConfig } from "../auth/jwt";
import { signAccessToken } from "../auth/jwt.js";
import { createDashboardRouter } from "./dashboard.routes.js";

const jwtConfig: JwtConfig = { secret: "x".repeat(32), expiresIn: "15m" };

let app: Express;
let server: ReturnType<typeof createServer>;
let port: number;

beforeAll(async () => {
  app = express();
  app.use("/api/v1/dashboard", createDashboardRouter(jwtConfig));
  server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

async function request(token: string | null): Promise<Response> {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(`http://127.0.0.1:${port}/api/v1/dashboard/admin`, { headers });
}

describe("Admin dashboard", () => {
  it("returns 200 for an authenticated admin", async () => {
    const token = signAccessToken({ userId: "admin-1", role: "ADMIN" }, jwtConfig);
    const res = await request(token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns 401 without a bearer token", async () => {
    const res = await request(null);
    expect(res.status).toBe(401);
  });

  it("returns 403 for a non-admin (fan) role", async () => {
    const token = signAccessToken({ userId: "fan-1", role: "FAN" }, jwtConfig);
    const res = await request(token);
    expect(res.status).toBe(403);
  });
});
