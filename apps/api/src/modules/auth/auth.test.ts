import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

import { UserRole, type PrismaClient } from "../../../generated/prisma/client.js";
import { createApiApp } from "../../app/api-app.js";
import { requireAuthentication, requireRoles } from "./auth.middleware.js";
import { AuthService } from "./auth.service.js";
import { type JwtConfig, signAccessToken, verifyAccessToken } from "./jwt.js";
import { verifyPassword } from "./password.js";

const jwtConfig: JwtConfig = { secret: "a".repeat(32), expiresIn: "1h" };

interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}

function createPrismaDouble() {
  const users = new Map<string, StoredUser>();
  let nextId = 1;
  const prisma = {
    user: {
      create: async ({ data }: { data: Omit<StoredUser, "id"> }) => {
        if (users.has(data.email)) {
          throw { code: "P2002" };
        }
        const user = { ...data, id: String(nextId++) };
        users.set(user.email, user);
        return user;
      },
      findUnique: async ({ where }: { where: { email: string } }) => users.get(where.email) ?? null,
    },
  } as unknown as PrismaClient;
  return { prisma, users };
}

async function start(app: express.Express): Promise<{ baseUrl: string; server: Server }> {
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}`, server };
}

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  })));
});

describe("authentication HTTP contract", () => {
  it("signs up a normalized FAN without exposing its password hash", async () => {
    const { prisma, users } = createPrismaDouble();
    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: " Fan ",
        email: " FAN@Example.COM ",
        password: "password123",
        role: "ADMIN",
      }),
    });
    const body = await response.json() as { token: string; user: Record<string, unknown> };

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.token).toEqual(expect.any(String));
    expect(body.user).toMatchObject({ name: "Fan", email: "fan@example.com", role: "fan" });
    expect(body.user).not.toHaveProperty("passwordHash");
    const stored = users.get("fan@example.com");
    expect(stored?.role).toBe(UserRole.FAN);
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(stored!.passwordHash, "password123")).toBe(true);
    expect(verifyAccessToken(body.token, jwtConfig)).toMatchObject({
      userId: stored!.id,
      role: "FAN",
    });
  }, 15_000);

  it("rejects duplicate normalized email addresses", async () => {
    const { prisma } = createPrismaDouble();
    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);
    const submit = (email: string) => fetch(`${started.baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Fan", email, password: "password123" }),
    });

    expect((await submit("fan@example.com")).status).toBe(201);
    const duplicate = await submit(" FAN@EXAMPLE.COM ");
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: { code: "DUPLICATE_EMAIL" } });
  });

  it("logs in with the correct password and returns generic invalid credentials otherwise", async () => {
    const { prisma } = createPrismaDouble();
    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);
    await fetch(`${started.baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Fan", email: "fan@example.com", password: "password123" }),
    });

    const login = await fetch(`${started.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: " FAN@EXAMPLE.COM ", password: "password123" }),
    });
    expect(login.status).toBe(200);
    const loginBody = await login.json() as { user: Record<string, unknown> };
    expect(loginBody).toMatchObject({ user: { email: "fan@example.com", role: "fan" } });
    expect(loginBody.user).not.toHaveProperty("passwordHash");

    const wrongPassword = await fetch(`${started.baseUrl}/api/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "fan@example.com", password: "wrong-password" }),
    });
    const unknownEmail = await fetch(`${started.baseUrl}/api/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "missing@example.com", password: "wrong-password" }),
    });
    expect(wrongPassword.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
  });

  it("returns generic 401 responses for corrupted stored password hashes", async () => {
    const { prisma, users } = createPrismaDouble();
    users.set("broken@example.com", {
      id: "broken",
      name: "Broken",
      email: "broken@example.com",
      passwordHash: "not-an-argon2-hash",
      role: UserRole.FAN,
    });
    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const response = await fetch(`${started.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "broken@example.com", password: "password123" }),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_CREDENTIALS" } });
  });

  it("returns structured validation and body-parser errors without echoing passwords", async () => {
    const { prisma } = createPrismaDouble();
    const app = createApiApp({ prisma }, jwtConfig);
    const started = await start(app);
    servers.push(started.server);

    const invalid = await fetch(`${started.baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "not-an-email", password: "short-secret", name: "Fan" }),
    });
    expect(invalid.status).toBe(422);
    const invalidBody = await invalid.text();
    expect(invalidBody).not.toContain("short-secret");
    expect(JSON.parse(invalidBody)).toMatchObject({ error: { code: "VALIDATION_ERROR" } });

    const malformed = await fetch(`${started.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{\"email\":",
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });

    const oversized = await fetch(`${started.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "fan@example.com", password: "x".repeat(17_000) }),
    });
    expect(oversized.status).toBe(413);
    expect(await oversized.json()).toMatchObject({ error: { code: "PAYLOAD_TOO_LARGE" } });
  });
});

describe("authentication and authorization middleware", () => {
  it("rejects missing, invalid, and expired bearer tokens", async () => {
    const app = express();
    app.get("/protected", requireAuthentication(jwtConfig), (_request, response) => response.json({ ok: true }));
    const started = await start(app);
    servers.push(started.server);

    expect((await fetch(`${started.baseUrl}/protected`)).status).toBe(401);
    expect((await fetch(`${started.baseUrl}/protected`, { headers: { authorization: "Bearer invalid" } })).status).toBe(401);
    const expired = signAccessToken({ userId: "user-1", role: "FAN" }, { ...jwtConfig, expiresIn: "1s" });
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect((await fetch(`${started.baseUrl}/protected`, { headers: { authorization: `Bearer ${expired}` } })).status).toBe(401);
  });

  it("allows FAN and ADMIN according to reusable role middleware", async () => {
    const app = express();
    app.get("/fan", requireAuthentication(jwtConfig), requireRoles("FAN"), (_request, response) => response.json({ ok: true }));
    app.get("/admin", requireAuthentication(jwtConfig), requireRoles("ADMIN"), (_request, response) => response.json({ ok: true }));
    const started = await start(app);
    servers.push(started.server);
    const fan = signAccessToken({ userId: "fan", role: "FAN" }, jwtConfig);
    const admin = signAccessToken({ userId: "admin", role: "ADMIN" }, jwtConfig);

    expect((await fetch(`${started.baseUrl}/fan`, { headers: { authorization: `Bearer ${fan}` } })).status).toBe(200);
    expect((await fetch(`${started.baseUrl}/admin`, { headers: { authorization: `Bearer ${fan}` } })).status).toBe(403);
    expect((await fetch(`${started.baseUrl}/admin`, { headers: { authorization: `Bearer ${admin}` } })).status).toBe(200);
  });
});

describe("trusted admin bootstrap", () => {
  it("is server-side only and never changes public signup role assignment", async () => {
    const { prisma, users } = createPrismaDouble();
    const service = new AuthService(prisma, jwtConfig);
    const admin = await service.bootstrapAdmin({ name: "Admin", email: "admin@example.com", password: "password123" });
    await service.signup({ name: "Fan", email: "fan@example.com", password: "password123" });

    expect(admin.role).toBe("admin");
    expect(users.get("admin@example.com")?.role).toBe(UserRole.ADMIN);
    expect(users.get("fan@example.com")?.role).toBe(UserRole.FAN);
    const login = await service.login({ email: "admin@example.com", password: "password123" });
    expect(login.user.role).toBe("admin");
    expect(verifyAccessToken(login.token, jwtConfig)).toMatchObject({ role: "ADMIN" });
  });
});
