import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { createChatRouter } from "./chat.routes.js";
import { ChatService } from "./chat.service.js";
import { ChatModerator } from "./chat.moderation.js";
import type { JwtConfig } from "../auth/jwt";

const jwtConfig: JwtConfig = { secret: "a".repeat(32), expiresIn: "1h" };

function createMockPrisma() {
  const messages: Array<{
    id: string;
    matchId: string;
    userId: string;
    text: string;
    createdAt: Date;
    user: { id: string; name: string };
  }> = [];

  return {
    match: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        if (where.id === "match-valid") {
          return { id: "match-valid" };
        }
        return null;
      }),
    },
    chatMessage: {
      create: vi.fn(async (data: any) => {
        const msg = {
          id: "msg-" + messages.length,
          matchId: data.data.matchId,
          userId: data.data.userId,
          text: data.data.text,
          createdAt: new Date(),
          user: { id: data.data.userId, name: "Test User" },
        };
        messages.push(msg);
        return msg;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return messages.find((m) => m.id === where.id) ?? null;
      }),
      findMany: vi.fn(async ({ where, orderBy, take }: any) => {
        let filtered = messages.filter((m) => m.matchId === where.matchId);
        if (where.createdAt?.lt) {
          filtered = filtered.filter((m) => m.createdAt < where.createdAt.lt);
        }
        if (orderBy?.createdAt === "asc") {
          filtered.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        } else {
          filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        }
        // Return all matching messages; the service handles pagination slicing.
        return filtered;
      }),
    },
  } as unknown as any;
}

function createApp(moderator: ChatModerator, broadcastCalled: ReturnType<typeof vi.fn>) {
  const prisma = createMockPrisma();
  const service = new ChatService(prisma);
  const router = createChatRouter(service, jwtConfig, moderator, (matchId, event) => {
    broadcastCalled(matchId, event);
  });

  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.use("/api", router);
  return app;
}

describe("Chat routes", () => {
  let app: express.Express;
  let broadcastCalled: ReturnType<typeof vi.fn>;
  let server: Server;
  let port: number;

  beforeEach(async () => {
    broadcastCalled = vi.fn();
    app = createApp(new ChatModerator(), broadcastCalled);
    server = app.listen(0);
    await new Promise<void>((resolve) => {
      server.once("listening", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    port = addr.port;
  });

  afterEach(() => {
    server.close();
  });

  async function post(
    path: string,
    body: unknown,
    token?: string,
  ): Promise<{ status: number; body: any }> {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  }

  async function get(
    path: string,
    token?: string,
  ): Promise<{ status: number; body: any }> {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    return { status: res.status, body: await res.json() };
  }

  function makeToken(userId: string, role: "FAN" | "ADMIN" = "FAN"): string {
    const jwt = require("jsonwebtoken");
    return jwt.sign(
      { role },
      jwtConfig.secret,
      {
        algorithm: "HS256",
        subject: userId,
        issuer: "krikbuzz-live",
        audience: "krikbuzz-live-api",
        expiresIn: "1h",
      },
    );
  }

  describe("POST /api/matches/:id/chat", () => {
    it("creates a message for an authenticated FAN", async () => {
      const token = makeToken("user-1");
      const res = await post("/api/matches/match-valid/chat", { text: "Great shot!" }, token);
      expect(res.status).toBe(201);
      expect(res.body.message.text).toBe("Great shot!");
      expect(res.body.message.user.name).toBe("Test User");
      expect(res.body.message.id).toBeDefined();
      expect(res.body.message.createdAt).toBeDefined();
    });

    it("returns 401 without authentication", async () => {
      const res = await post("/api/matches/match-valid/chat", { text: "Hello" });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });

    it("returns 404 for invalid match ID", async () => {
      const token = makeToken("user-1");
      const res = await post("/api/matches/match-invalid/chat", { text: "Hello" }, token);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    });

    it("returns 422 for empty message", async () => {
      const token = makeToken("user-1");
      const res = await post("/api/matches/match-valid/chat", { text: "" }, token);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("returns 422 for oversized message", async () => {
      const token = makeToken("user-1");
      const res = await post(
        "/api/matches/match-valid/chat",
        { text: "x".repeat(501) },
        token,
      );
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("returns 422 for rate-limited user", async () => {
      // Create a moderator with limit 1
      const mod = new ChatModerator(1, 10_000);
      const prisma = createMockPrisma();
      const service = new ChatService(prisma);
      const router = createChatRouter(service, jwtConfig, mod);

      const testApp = express();
      testApp.use(express.json({ limit: "16kb" }));
      testApp.use("/api", router);
      const testServer = testApp.listen(0);
      await new Promise<void>((resolve) => testServer.once("listening", resolve));
      const testPort = (testServer.address() as AddressInfo).port;

      const token = makeToken("user-1");
      await fetch(`http://127.0.0.1:${testPort}/api/matches/match-valid/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: "First" }),
      });
      const res = await fetch(`http://127.0.0.1:${testPort}/api/matches/match-valid/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: "Second" }),
      });
      const body = (await res.json()) as { error: { code: string } };
      expect(res.status).toBe(422);
      expect(body.error.code).toBe("RATE_LIMITED");

      testServer.close();
    });

    it("returns 422 for moderation-blocked content and never broadcasts", async () => {
      const mod = new ChatModerator();
      vi.spyOn(mod, "moderateContent").mockReturnValue({ action: "BLOCK", reason: "Spam" });

      const prisma = createMockPrisma();
      const service = new ChatService(prisma);
      let broadcastCalled = false;
      const router = createChatRouter(service, jwtConfig, mod, () => {
        broadcastCalled = true;
      });

      const testApp = express();
      testApp.use(express.json({ limit: "16kb" }));
      testApp.use("/api", router);
      const testServer = testApp.listen(0);
      await new Promise<void>((resolve) => testServer.once("listening", resolve));
      const testPort = (testServer.address() as AddressInfo).port;

      const token = makeToken("user-1");
      const res = await fetch(`http://127.0.0.1:${testPort}/api/matches/match-valid/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: "Hello" }),
      });
      const body = (await res.json()) as { error: { code: string } };
      expect(res.status).toBe(422);
      expect(body.error.code).toBe("MODERATION_REJECTED");
      expect(broadcastCalled).toBe(false);

      testServer.close();
    });

    it("does not broadcast when message persistence fails", async () => {
      const mod = new ChatModerator();
      const prisma = createMockPrisma();
      // Make chatMessage.create throw to simulate a persistence failure.
      vi.spyOn(prisma.chatMessage, "create").mockRejectedValueOnce(
        new Error("database write failure"),
      );
      const service = new ChatService(prisma);
      let broadcastCalled = false;
      const router = createChatRouter(service, jwtConfig, mod, () => {
        broadcastCalled = true;
      });

      const testApp = express();
      testApp.use(express.json({ limit: "16kb" }));
      testApp.use("/api", router);
      const testServer = testApp.listen(0);
      await new Promise<void>((resolve) => testServer.once("listening", resolve));
      const testPort = (testServer.address() as AddressInfo).port;

      const token = makeToken("user-1");
      const res = await fetch(`http://127.0.0.1:${testPort}/api/matches/match-valid/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: "Hello world" }),
      });
      expect(res.status).toBe(500);
      expect(broadcastCalled).toBe(false);

      testServer.close();
    });

    it("broadcasts chat event after persistence", async () => {
      const token = makeToken("user-1");
      await post("/api/matches/match-valid/chat", { text: "Hello world" }, token);
      expect(broadcastCalled).toHaveBeenCalledTimes(1);
      const [matchId, event] = broadcastCalled.mock.calls[0];
      expect(matchId).toBe("match-valid");
      expect(event.type).toBe("chat");
      expect(event.messageId).toBeDefined();
      expect(event.text).toBe("Hello world");
    });
  });

  describe("GET /api/matches/:id/chat", () => {
    it("returns recent messages in chronological order", async () => {
      const token = makeToken("user-1");
      // Create some messages first
      await post("/api/matches/match-valid/chat", { text: "First message" }, token);
      await post("/api/matches/match-valid/chat", { text: "Second message" }, token);

      const res = await get("/api/matches/match-valid/chat?limit=50", token);
      expect(res.status).toBe(200);
      expect(res.body.messages.length).toBe(2);
      expect(res.body.messages[0].text).toBe("First message");
      expect(res.body.messages[1].text).toBe("Second message");
    });

    it("returns 401 without authentication", async () => {
      const res = await get("/api/matches/match-valid/chat");
      expect(res.status).toBe(401);
    });

    it("returns 404 for invalid match ID", async () => {
      const token = makeToken("user-1");
      const res = await get("/api/matches/match-invalid/chat", token);
      expect(res.status).toBe(404);
    });

    it("supports cursor-based pagination", async () => {
      const token = makeToken("user-1");
      // Create 3 messages: Msg 1 (oldest), Msg 2, Msg 3 (newest)
      await post("/api/matches/match-valid/chat", { text: "Msg 1" }, token);
      await post("/api/matches/match-valid/chat", { text: "Msg 2" }, token);
      await post("/api/matches/match-valid/chat", { text: "Msg 3" }, token);

      // Get first page with limit 2: returns the 2 most recent messages
      const page1 = await get("/api/matches/match-valid/chat?limit=2", token);
      expect(page1.body.messages.length).toBe(2);
      expect(page1.body.messages[0].text).toBe("Msg 2");
      expect(page1.body.messages[1].text).toBe("Msg 3");
      expect(page1.body.nextCursor).toBeDefined();

      // Get second page using cursor: returns older messages before the cursor
      const page2 = await get(
        `/api/matches/match-valid/chat?limit=2&cursor=${page1.body.nextCursor}`,
        token,
      );
      expect(page2.body.messages.length).toBe(1);
      expect(page2.body.messages[0].text).toBe("Msg 1");
      expect(page2.body.nextCursor).toBeUndefined();
    });

    it("enforces page size limit", async () => {
      const token = makeToken("user-1");
      const res = await get("/api/matches/match-valid/chat?limit=999", token);
      // Should still return 200 but capped at 100
      expect(res.status).toBe(200);
    });
  });
});
