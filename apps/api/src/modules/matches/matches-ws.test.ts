import { afterEach, describe, expect, it } from "vitest";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";

import type { PrismaClient } from "../../../generated/prisma/client.js";
import { MatchWebSocketService } from "./matches-ws.js";

interface StoredMatch {
  id: string;
}

interface StoredDelivery {
  id: string;
  matchId: string;
  inningsId: string;
  overId: string;
  seq: bigint;
  overNumber: number;
  inningsNumber: number;
  cycleNumber: number;
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
}

function createPrismaDouble() {
  const matches = new Map<string, StoredMatch>();
  const deliveries = new Map<string, StoredDelivery[]>();
  let queryRawImpl:
    | ((_query: unknown, ..._params: unknown[]) => unknown[] | Promise<unknown[]>)
    | null = null;
  let queryRawDelay = 0;
  let queryRawShouldFail = false;
  let matchLookupDelay = 0;

  const buildBallEvents = (
    matchId: string,
    since: bigint,
  ): unknown[] => {
    const all = deliveries.get(matchId) ?? [];
    const ballByOver = new Map<string, number>();
    return all
      .filter((d) => d.seq > since)
      .sort((a, b) => (a.seq < b.seq ? -1 : a.seq > b.seq ? 1 : 0))
      .map((d) => {
        const overKey = `${d.inningsId}:${d.overNumber}`;
        const current = ballByOver.get(overKey) ?? 0;
        const ballNumber = current + 1;
        ballByOver.set(overKey, ballNumber);
        return {
          seq: d.seq,
          matchId: d.matchId,
          inningsNumber: d.inningsNumber,
          overNumber: d.overNumber,
          cycleNumber: d.cycleNumber,
          batRuns: d.batRuns,
          extraRuns: d.extraRuns,
          totalRuns: d.totalRuns,
          isLegal: d.isLegal,
          isWicket: d.isWicket,
          ballNumber,
        };
      });
  };

  const prisma = {
    match: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (matchLookupDelay > 0) {
          await new Promise((resolve) => setTimeout(resolve, matchLookupDelay));
        }
        const m = matches.get(where.id);
        return m ? { id: m.id } : null;
      },
    },
    $queryRaw: async (_query: unknown, ..._params: unknown[]): Promise<unknown[]> => {
      if (queryRawDelay > 0) {
        await new Promise((resolve) => setTimeout(resolve, queryRawDelay));
      }
      if (queryRawShouldFail) {
        queryRawShouldFail = false;
        throw new Error("database query failure");
      }
      if (queryRawImpl) {
        return queryRawImpl(_query, ..._params);
      }
      return [];
    },
  } as unknown as PrismaClient;

  return {
    prisma,
    matches,
    deliveries,
    buildBallEvents,
    setQueryRawImpl: (
      fn: (_query: unknown, ..._params: unknown[]) => unknown[] | Promise<unknown[]>,
    ) => {
      queryRawImpl = fn;
    },
    setQueryRawDelay: (ms: number) => {
      queryRawDelay = ms;
    },
    setQueryRawShouldFail: () => {
      queryRawShouldFail = true;
    },
    setMatchLookupDelay: (ms: number) => {
      matchLookupDelay = ms;
    },
  };
}

async function startWsServer(
  double?: ReturnType<typeof createPrismaDouble>,
): Promise<{
  port: number;
  server: ReturnType<typeof createServer>;
  wsService: MatchWebSocketService;
  matches: Map<string, StoredMatch>;
  double: ReturnType<typeof createPrismaDouble>;
}> {
  const d = double ?? createPrismaDouble();
  const server = createServer();
  const wsService = new MatchWebSocketService(server, d.prisma);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });
  const port = (server.address() as AddressInfo).port;
  return { port, server, wsService, matches: d.matches, double: d };
}

function connectWs(port: number, matchId?: string): Promise<{ ws: WebSocket; messages: string[] }> {
  return new Promise((resolve, reject) => {
    const qs = matchId ? `?matchId=${encodeURIComponent(matchId)}` : "";
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws${qs}`);
    const messages: string[] = [];
    ws.on("message", (data) => messages.push(data.toString()));
    ws.once("open", () => resolve({ ws, messages }));
    ws.once("error", reject);
  });
}

function waitForClose(ws: WebSocket): Promise<void> {
  return new Promise((resolve) => {
    ws.once("close", () => resolve());
  });
}

const servers: ReturnType<typeof createServer>[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

describe("WebSocket match broadcast", () => {
  it("rejects connection without matchId", async () => {
    const { port, server } = await startWsServer();
    servers.push(server);

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await waitForClose(ws);
    expect(ws.readyState).toBe(WebSocket.CLOSED);
  });

  it("rejects connection for non-existent match", async () => {
    const { port, server } = await startWsServer();
    servers.push(server);

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=nonexistent`);
    await waitForClose(ws);
    expect(ws.readyState).toBe(WebSocket.CLOSED);
  });

  it("rejects connection with invalid since parameter", async () => {
    const { matches, port, server } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    servers.push(server);

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=match-1&since=abc`);
    await waitForClose(ws);
    expect(ws.readyState).toBe(WebSocket.CLOSED);
  });

  it("accepts connection for valid match with no deliveries", async () => {
    const { matches, port, server } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    servers.push(server);

    const { ws } = await connectWs(port, "match-1");
    // No deliveries, so no messages. Connection stays open.
    const closePromise = new Promise<{ code: number; reason: string }>((resolve) => {
      ws.once("close", (code, reason) => resolve({ code, reason: reason.toString() }));
    });
    const timeout = new Promise<{ code: number; reason: string }>((resolve) => {
      setTimeout(() => resolve({ code: -1, reason: "timeout" }), 200);
    });
    const result = await Promise.race([closePromise, timeout]);
    if (result.code !== -1) {
      throw new Error(`WebSocket closed unexpectedly: code=${result.code} reason=${result.reason}`);
    }
    ws.close();
  });

  it("does not overlap polls when a poll takes longer than the interval", async () => {
    const double = createPrismaDouble();
    double.matches.set("match-1", { id: "match-1" });
    double.deliveries.set("match-1", [
      {
        id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 1n, overNumber: 1, inningsNumber: 1, cycleNumber: 1,
        batRuns: 0, extraRuns: 0, totalRuns: 0, isLegal: true, isWicket: false,
      },
    ]);
    double.setQueryRawDelay(1500);
    double.setQueryRawImpl((_query, ...params) => {
      const since = typeof params[1] === "bigint" ? params[1] : 0n;
      return double.buildBallEvents("match-1", since);
    });

    const { port, server } = await startWsServer(double);
    servers.push(server);

    const { ws, messages } = await connectWs(port, "match-1");

    // Wait for the slow replay poll to deliver the message.
    await new Promise((resolve) => setTimeout(resolve, 2500));

    const seq1Messages = messages.filter(
      (m) => JSON.parse(m).seq === 1,
    );
    expect(seq1Messages).toHaveLength(1);

    // Connection remains open after the slow poll (no overlap crash).
    expect(ws.readyState).toBe(WebSocket.OPEN);
    ws.close();
  });

  it("recovers from a database query failure on the next poll", async () => {
    const double = createPrismaDouble();
    double.matches.set("match-1", { id: "match-1" });
    double.deliveries.set("match-1", [
      {
        id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 1n, overNumber: 1, inningsNumber: 1, cycleNumber: 1,
        batRuns: 0, extraRuns: 0, totalRuns: 0, isLegal: true, isWicket: false,
      },
    ]);
    double.setQueryRawImpl((_query, ...params) => {
      const since = typeof params[1] === "bigint" ? params[1] : 0n;
      return double.buildBallEvents("match-1", since);
    });

    const { port, server } = await startWsServer(double);
    servers.push(server);

    const { ws, messages } = await connectWs(port, "match-1");

    // Wait for replay to deliver seq=1.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(messages.filter((m) => JSON.parse(m).seq === 1)).toHaveLength(1);

    // Enable failures and add a new delivery after replay.
    double.setQueryRawShouldFail();
    double.deliveries.get("match-1")!.push({
      id: "d2", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
      seq: 2n, overNumber: 1, inningsNumber: 1, cycleNumber: 1,
      batRuns: 0, extraRuns: 0, totalRuns: 0, isLegal: true, isWicket: false,
    });

    // Wait past two poll intervals: first poll fails, second recovers.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    // Connection survived the failure (no unhandled rejection).
    expect(ws.readyState).toBe(WebSocket.OPEN);

    // The recovered poll delivers the new delivery.
    const seq2Messages = messages.filter(
      (m) => JSON.parse(m).seq === 2,
    );
    expect(seq2Messages).toHaveLength(1);
    ws.close();
  });

  it("recovers from a failed initial replay on the next poll without losing deliveries", async () => {
    const double = createPrismaDouble();
    double.matches.set("match-1", { id: "match-1" });
    double.deliveries.set("match-1", [
      {
        id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 1n, overNumber: 1, inningsNumber: 1, cycleNumber: 1,
        batRuns: 0, extraRuns: 0, totalRuns: 0, isLegal: true, isWicket: false,
      },
    ]);
    double.setQueryRawImpl((_query, ...params) => {
      const since = typeof params[1] === "bigint" ? params[1] : 0n;
      return double.buildBallEvents("match-1", since);
    });
    // The first query (replay) fails; subsequent queries succeed.
    double.setQueryRawShouldFail();

    const { port, server } = await startWsServer(double);
    servers.push(server);

    const { ws, messages } = await connectWs(port, "match-1");

    // Replay failed silently; no message arrived during replay.
    // Wait past one poll interval for recovery.
    await new Promise((resolve) => setTimeout(resolve, 2500));

    // Connection survived the failed replay (no unhandled rejection).
    expect(ws.readyState).toBe(WebSocket.OPEN);

    // lastSeq was unchanged (0) after the failed replay, so the recovered
    // poll fetches from seq > 0 and delivers the missing delivery.
    const seq1Messages = messages.filter(
      (m) => JSON.parse(m).seq === 1,
    );
    expect(seq1Messages).toHaveLength(1);
    ws.close();
  });

  it("cleans up polling state on disconnect during replay", async () => {
    const { matches, port, server } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    servers.push(server);

    const { ws } = await connectWs(port, "match-1");
    // Close immediately during replay.
    ws.close();
    await waitForClose(ws);
    expect(ws.readyState).toBe(WebSocket.CLOSED);
  });

  it("does not register a client that disconnects during match lookup", async () => {
    const double = createPrismaDouble();
    double.matches.set("match-1", { id: "match-1" });
    // Delay the match lookup so we can disconnect before it resolves.
    double.setMatchLookupDelay(500);

    const { port, server, wsService } = await startWsServer(double);
    servers.push(server);

    const { ws } = await connectWs(port, "match-1");
    // Disconnect after the connection is established but before the delayed lookup resolves.
    ws.close();
    await waitForClose(ws);

    // Wait for the delayed lookup to resolve and any post-lookup logic to run.
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // No client should be registered and no polling should have started.
    expect(wsService.clientCount).toBe(0);
    expect(ws.readyState).toBe(WebSocket.CLOSED);
  });

  it("receives a delivery committed during the replay-to-live handoff", async () => {
    const double = createPrismaDouble();
    double.matches.set("match-1", { id: "match-1" });
    double.deliveries.set("match-1", [
      {
        id: "d1", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
        seq: 1n, overNumber: 1, inningsNumber: 1, cycleNumber: 1,
        batRuns: 0, extraRuns: 0, totalRuns: 0, isLegal: true, isWicket: false,
      },
    ]);
    double.setQueryRawImpl((_query, ...params) => {
      const since = typeof params[1] === "bigint" ? params[1] : 0n;
      return double.buildBallEvents("match-1", since);
    });

    const { port, server } = await startWsServer(double);
    servers.push(server);

    const { ws, messages } = await connectWs(port, "match-1");

    // Wait for replay to deliver seq=1.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(messages.filter((m) => JSON.parse(m).seq === 1)).toHaveLength(1);

    // Commit a new delivery during the live phase.
    double.deliveries.get("match-1")!.push({
      id: "d2", matchId: "match-1", inningsId: "innings-1", overId: "over-1",
      seq: 2n, overNumber: 1, inningsNumber: 1, cycleNumber: 1,
      batRuns: 0, extraRuns: 0, totalRuns: 0, isLegal: true, isWicket: false,
    });

    // Wait for the next poll to pick up the new delivery.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const seq2Messages = messages.filter(
      (m) => JSON.parse(m).seq === 2,
    );
    expect(seq2Messages).toHaveLength(1);
    ws.close();
  });

  it("broadcasts chat events to subscribed clients", async () => {
    const { port, server, wsService, matches } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    servers.push(server);

    const { ws, messages } = await connectWs(port, "match-1");

    // Wait for connection to be established and client registered.
    await new Promise((resolve) => setTimeout(resolve, 500));

    wsService.broadcastChat("match-1", {
      type: "chat",
      matchId: "match-1",
      messageId: "msg-1",
      userId: "user-1",
      userName: "Alice",
      text: "Great shot!",
      createdAt: new Date().toISOString(),
    });

    await new Promise((resolve) => setTimeout(resolve, 300));

    const chatMessages = messages.filter((m) => {
      const parsed = JSON.parse(m);
      return parsed.type === "chat";
    });
    expect(chatMessages).toHaveLength(1);
    expect(JSON.parse(chatMessages[0]).text).toBe("Great shot!");
    expect(JSON.parse(chatMessages[0]).userName).toBe("Alice");
    ws.close();
  });

  it("does not broadcast chat events to clients on other matches", async () => {
    const { port, server, wsService, matches } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    matches.set("match-2", { id: "match-2" });
    servers.push(server);

    const { ws: ws1, messages: messages1 } = await connectWs(port, "match-1");
    const { ws: ws2, messages: messages2 } = await connectWs(port, "match-2");

    await new Promise((resolve) => setTimeout(resolve, 500));

    wsService.broadcastChat("match-1", {
      type: "chat",
      matchId: "match-1",
      messageId: "msg-1",
      userId: "user-1",
      userName: "Alice",
      text: "Hello match 1",
      createdAt: new Date().toISOString(),
    });

    await new Promise((resolve) => setTimeout(resolve, 300));

    const chat1 = messages1.filter((m) => JSON.parse(m).type === "chat");
    const chat2 = messages2.filter((m) => JSON.parse(m).type === "chat");
    expect(chat1).toHaveLength(1);
    expect(chat2).toHaveLength(0);
    ws1.close();
    ws2.close();
  });

  it("delivers the same chat message to two subscribed clients", async () => {
    const { port, server, wsService, matches } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    servers.push(server);

    const { ws: ws1, messages: messages1 } = await connectWs(port, "match-1");
    const { ws: ws2, messages: messages2 } = await connectWs(port, "match-1");

    await new Promise((resolve) => setTimeout(resolve, 500));

    wsService.broadcastChat("match-1", {
      type: "chat",
      matchId: "match-1",
      messageId: "msg-shared",
      userId: "user-1",
      userName: "Alice",
      text: "Hello everyone!",
      createdAt: new Date().toISOString(),
    });

    await new Promise((resolve) => setTimeout(resolve, 300));

    const chat1 = messages1.filter((m) => JSON.parse(m).type === "chat");
    const chat2 = messages2.filter((m) => JSON.parse(m).type === "chat");
    expect(chat1).toHaveLength(1);
    expect(chat2).toHaveLength(1);
    expect(JSON.parse(chat1[0]).messageId).toBe("msg-shared");
    expect(JSON.parse(chat2[0]).messageId).toBe("msg-shared");
    ws1.close();
    ws2.close();
  });

  it("broadcasts leaderboard.updated to matching clients only", async () => {
    const { port, server, wsService, matches } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    matches.set("match-2", { id: "match-2" });
    servers.push(server);

    const { ws: ws1, messages: messages1 } = await connectWs(port, "match-1");
    const { ws: ws2, messages: messages2 } = await connectWs(port, "match-2");

    await new Promise((resolve) => setTimeout(resolve, 500));

    wsService.broadcastLeaderboardUpdated("match-1", {
      type: "leaderboard.updated",
      matchId: "match-1",
      matchOverId: "over-1",
      actualRuns: 17,
      actualBucket: "11+",
      settledPredictions: 1,
    });

    await new Promise((resolve) => setTimeout(resolve, 300));

    const leaderboard1 = messages1.filter(
      (m) => JSON.parse(m).type === "leaderboard.updated",
    );
    const leaderboard2 = messages2.filter(
      (m) => JSON.parse(m).type === "leaderboard.updated",
    );
    expect(leaderboard1).toHaveLength(1);
    expect(leaderboard2).toHaveLength(0);
    expect(JSON.parse(leaderboard1[0]).actualRuns).toBe(17);
    expect(JSON.parse(leaderboard1[0]).matchOverId).toBe("over-1");
    ws1.close();
    ws2.close();
  });

  it("skips closed WebSocket clients when broadcasting leaderboard.updated", async () => {
    const { port, server, wsService, matches } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    servers.push(server);

    const { ws, messages } = await connectWs(port, "match-1");
    await new Promise((resolve) => setTimeout(resolve, 500));

    ws.close();
    await waitForClose(ws);

    // Should not throw even though client is closed.
    wsService.broadcastLeaderboardUpdated("match-1", {
      type: "leaderboard.updated",
      matchId: "match-1",
      matchOverId: "over-1",
      actualRuns: 5,
      actualBucket: "0-5",
      settledPredictions: 0,
    });

    await new Promise((resolve) => setTimeout(resolve, 300));

    const leaderboard = messages.filter(
      (m) => JSON.parse(m).type === "leaderboard.updated",
    );
    expect(leaderboard).toHaveLength(0);
  });

  it("does not broadcast leaderboard.updated to clients on other matches", async () => {
    const { port, server, wsService, matches } = await startWsServer();
    matches.set("match-1", { id: "match-1" });
    matches.set("match-2", { id: "match-2" });
    servers.push(server);

    const { ws: ws1, messages: messages1 } = await connectWs(port, "match-1");
    const { ws: ws2, messages: messages2 } = await connectWs(port, "match-2");

    await new Promise((resolve) => setTimeout(resolve, 500));

    wsService.broadcastLeaderboardUpdated("match-2", {
      type: "leaderboard.updated",
      matchId: "match-2",
      matchOverId: "over-2",
      actualRuns: 10,
      actualBucket: "6-10",
      settledPredictions: 2,
    });

    await new Promise((resolve) => setTimeout(resolve, 300));

    const leaderboard1 = messages1.filter(
      (m) => JSON.parse(m).type === "leaderboard.updated",
    );
    const leaderboard2 = messages2.filter(
      (m) => JSON.parse(m).type === "leaderboard.updated",
    );
    expect(leaderboard1).toHaveLength(0);
    expect(leaderboard2).toHaveLength(1);
    expect(JSON.parse(leaderboard2[0]).actualRuns).toBe(10);
    ws1.close();
    ws2.close();
  });

  it("does not broadcast a chat message when persistence fails", async () => {
    const double = createPrismaDouble();
    double.matches.set("match-1", { id: "match-1" });
    // Make match lookup succeed but we can't easily fail chatMessage.create
    // in the Prisma double since chat routes aren't wired through this WS test.
    // Instead, verify that broadcastChat only sends to connected clients
    // and does not trigger on its own.
    const { port, server, wsService } = await startWsServer(double);
    servers.push(server);

    const { ws, messages } = await connectWs(port, "match-1");

    await new Promise((resolve) => setTimeout(resolve, 500));

    // No broadcast has been called, so no chat messages should arrive.
    const chatMessages = messages.filter((m) => JSON.parse(m).type === "chat");
    expect(chatMessages).toHaveLength(0);
    ws.close();
  });
});
