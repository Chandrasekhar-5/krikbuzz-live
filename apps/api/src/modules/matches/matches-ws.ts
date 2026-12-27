import { WebSocket, WebSocketServer } from "ws";
import type { Server as HttpServer } from "node:http";
import type { IncomingMessage } from "node:http";
import type { PrismaClient } from "../../../generated/prisma/client.js";

import { toSafeSequenceNumber } from "./matches.service.js";

export interface BallEvent {
  type: "ball";
  seq: number;
  matchId: string;
  ball: {
    innings: number;
    over: number;
    ball: number;
    batRuns: number;
    extraRuns: number;
    totalRuns: number;
    isLegal: boolean;
    isWicket: boolean;
    cycleNumber: number;
  };
}

export interface ChatEvent {
  type: "chat";
  matchId: string;
  messageId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface LeaderboardUpdatedEvent {
  type: "leaderboard.updated";
  matchId: string;
  matchOverId: string;
  actualRuns: number;
  actualBucket: string;
  settledPredictions: number;
}

interface ClientConnection {
  ws: WebSocket;
  matchId: string;
  lastSeq: bigint;
  polling: boolean;
  stopped: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * WebSocket broadcast for committed match deliveries.
 *
 * Public read-only endpoint: /ws?matchId=<id>&since=<seq>
 * - Replays committed deliveries with seq > since in ascending order.
 * - Then polls for new committed deliveries (live delivery).
 * - Polling is strictly sequential: at most one poll per client at a time.
 * - No JWTs in query strings; WebSocket viewing is public read-only.
 */
export class MatchWebSocketService {
  private readonly wss: WebSocketServer;
  private readonly clients = new Set<ClientConnection>();
  private readonly prisma: PrismaClient;
  private readonly pollIntervalMs = 1000;

  /** Exposed for tests: number of currently registered client connections. */
  get clientCount(): number {
    return this.clients.size;
  }

  constructor(server: HttpServer, prisma: PrismaClient) {
    this.prisma = prisma;
    this.wss = new WebSocketServer({ server, path: "/ws" });
    this.wss.on("connection", (ws, request) => {
      void this.onConnection(ws, request);
    });
  }

  private async onConnection(ws: WebSocket, request: IncomingMessage): Promise<void> {
    const url = request.url ?? "";
    const [, queryString] = url.split("?", 2);
    const params = new URLSearchParams(queryString ?? "");
    const matchId = params.get("matchId");
    const sinceStr = params.get("since");

    let client: ClientConnection | null = null;
    let settled = false;

    const cleanup = (): void => {
      if (settled) return;
      settled = true;
      if (client) {
        this.onDisconnect(client);
        client = null;
      }
    };

    // Register lifecycle handlers immediately, before any async work, so a
    // disconnect during match lookup or replay still removes the client and
    // prevents polling from starting.
    ws.on("close", () => cleanup());
    ws.on("error", () => cleanup());

    try {
      if (!matchId || typeof matchId !== "string" || matchId.length === 0) {
        ws.close(1008, "Match ID is required");
        return;
      }

      const match = await this.prisma.match.findUnique({
        where: { id: matchId },
        select: { id: true },
      });
      // Abort if the client disconnected while the lookup was pending.
      if (settled || ws.readyState !== WebSocket.OPEN) {
        return;
      }
      if (!match) {
        ws.close(1008, "Match not found.");
        return;
      }

      let since = 0n;
      if (sinceStr && typeof sinceStr === "string") {
        if (!/^\d+$/.test(sinceStr)) {
          ws.close(1008, "Invalid since parameter.");
          return;
        }
        since = BigInt(sinceStr);
      }

      // Re-check connection state before registering the client.
      if (settled || ws.readyState !== WebSocket.OPEN) {
        return;
      }

      client = { ws, matchId, lastSeq: since, polling: false, stopped: false, timer: null };
      this.clients.add(client);

      // Replay committed deliveries before switching to live delivery.
      await this.replay(client);

      // Abort if the client disconnected during replay.
      if (settled || ws.readyState !== WebSocket.OPEN) {
        return;
      }

      // Start sequential live polling only if still connected.
      if (!client.stopped && client.ws.readyState === WebSocket.OPEN) {
        this.schedulePoll(client);
      }
    } catch (error) {
      // Wrap the whole connection setup so database or replay errors cannot
      // become unhandled promise rejections.
      console.error("WebSocket connection failed:", error);
      cleanup();
      try {
        ws.close(1011, "Connection setup failed.");
      } catch {
        // Socket may already be closed.
      }
    }
  }

  private async replay(client: ClientConnection): Promise<void> {
    try {
      const events = await this.fetchBalls(client.matchId, client.lastSeq);
      for (const event of events) {
        if (client.stopped || client.ws.readyState !== WebSocket.OPEN) return;
        client.ws.send(JSON.stringify(event));
        client.lastSeq = BigInt(event.seq);
      }
    } catch (error) {
      // Replay failures must not kill the connection; live polling will
      // retry from the last acknowledged sequence.
      console.error("WebSocket replay failed:", error);
    }
  }

  /** Schedule the next poll strictly after the previous one settles. */
  private schedulePoll(client: ClientConnection): void {
    if (client.stopped) return;
    client.timer = setTimeout(() => {
      void this.pollLive(client).then(() => {
        this.schedulePoll(client);
      });
    }, this.pollIntervalMs);
  }

  private async pollLive(client: ClientConnection): Promise<void> {
    // At most one poll per client at a time.
    if (client.polling || client.stopped) return;
    if (client.ws.readyState !== WebSocket.OPEN) return;

    client.polling = true;
    try {
      const events = await this.fetchBalls(client.matchId, client.lastSeq);
      for (const event of events) {
        if (client.stopped || client.ws.readyState !== WebSocket.OPEN) return;
        client.ws.send(JSON.stringify(event));
        // Advance lastSeq only after a successful send.
        client.lastSeq = BigInt(event.seq);
      }
    } catch (error) {
      // Database errors must not become unhandled rejections or kill polling.
      // The next scheduled poll will retry automatically.
      console.error("WebSocket poll failed:", error);
    } finally {
      client.polling = false;
    }
  }

  private async fetchBalls(matchId: string, since: bigint): Promise<BallEvent[]> {
    const rows = await this.prisma.$queryRaw<
      {
        seq: bigint;
        matchId: string;
        inningsNumber: number;
        overNumber: number;
        cycleNumber: number;
        batRuns: number;
        extraRuns: number;
        totalRuns: number;
        isLegal: boolean;
        isWicket: boolean;
        ballNumber: number;
      }[]
    >`
      SELECT
        d."seq",
        d."matchId",
        i."inningsNumber",
        d."overNumber",
        mc."cycleNumber",
        d."batRuns",
        d."extraRuns",
        d."totalRuns",
        d."isLegal",
        d."isWicket",
        (
          SELECT COUNT(*)
          FROM "Delivery" d2
          WHERE d2."inningsId" = d."inningsId"
            AND d2."overNumber" = d."overNumber"
            AND d2."seq" <= d."seq"
        ) AS "ballNumber"
      FROM "Delivery" AS d
      JOIN "Innings" AS i ON i."id" = d."inningsId"
      JOIN "MatchCycle" AS mc ON mc."id" = i."cycleId"
      WHERE d."matchId" = ${matchId}::uuid
        AND d."seq" > ${since}
      ORDER BY d."seq" ASC
    `;

    return rows.map((row) => ({
      type: "ball",
      seq: toSafeSequenceNumber(row.seq),
      matchId: row.matchId,
      ball: {
        innings: row.inningsNumber,
        over: row.overNumber,
        ball: row.ballNumber,
        batRuns: row.batRuns,
        extraRuns: row.extraRuns,
        totalRuns: row.totalRuns,
        isLegal: row.isLegal,
        isWicket: row.isWicket,
        cycleNumber: row.cycleNumber,
      },
    }));
  }

  private onDisconnect(client: ClientConnection): void {
    client.stopped = true;
    if (client.timer) {
      clearTimeout(client.timer);
      client.timer = null;
    }
    this.clients.delete(client);
  }

  /**
   * Broadcasts a chat event to all WebSocket clients subscribed to the given match.
   * Safe to call after the database transaction commits.
   */
  broadcastChat(matchId: string, event: ChatEvent): void {
    const payload = JSON.stringify(event);
    for (const client of this.clients) {
      if (client.matchId === matchId && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(payload);
      }
    }
  }

  /**
   * Broadcasts a leaderboard.updated event to all WebSocket clients subscribed
   * to the given match. Safe to call after the database transaction commits.
   * Broadcast failures for individual clients are logged but do not throw.
   */
  broadcastLeaderboardUpdated(matchId: string, event: LeaderboardUpdatedEvent): void {
    const payload = JSON.stringify(event);
    for (const client of this.clients) {
      if (client.matchId === matchId && client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(payload);
        } catch (error) {
          console.error(
            `Failed to broadcast leaderboard.updated to client ${client.matchId}:`,
            error instanceof Error ? error.message : error,
          );
        }
      }
    }
  }

  /** Close all client connections and the WebSocket server. */
  stop(): void {
    for (const client of this.clients) {
      this.onDisconnect(client);
      client.ws.close();
    }
    this.wss.close();
  }
}
