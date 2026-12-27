import { useEffect, useRef, useState, useCallback } from "react";
import type { BallEvent, LeaderboardUpdatedEvent } from "../types";

export interface WebSocketState {
  status: "connecting" | "connected" | "reconnecting" | "offline" | "closed";
  lastSeq: number;
}

interface UseWebSocketOptions {
  matchId: string;
  since: number;
  onBall: (ball: BallEvent) => void;
  onChat?: (chat: ChatEvent) => void;
  onLeaderboardUpdated?: (event: LeaderboardUpdatedEvent) => void;
  enabled: boolean;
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

export function isLeaderboardUpdatedEvent(data: any): data is LeaderboardUpdatedEvent {
  return !!(
    data &&
    data.type === "leaderboard.updated" &&
    typeof data.matchId === "string" &&
    typeof data.matchOverId === "string" &&
    typeof data.actualRuns === "number" &&
    typeof data.actualBucket === "string" &&
    typeof data.settledPredictions === "number"
  );
}

interface ViteEnv {
  PROD?: boolean | string;
  VITE_WS_BASE?: string;
  VITE_API_BASE?: string;
}

/**
 * Builds the WebSocket base URL from configuration.
 *
 * In production, `VITE_API_BASE` (or `VITE_WS_BASE`) is required. We never
 * fall back to the page origin, because that would point the socket at the
 * frontend host (e.g. Vercel) instead of the deployed Render API. When
 * required configuration is missing, we throw so the deployment error is
 * obvious rather than silent.
 */
export function buildWebSocketBase(
  env: ViteEnv = import.meta.env as unknown as ViteEnv,
): string {
  const configured = env.VITE_WS_BASE;
  if (configured) return configured;

  const isProd = env.PROD === true || env.PROD === "true";
  if (isProd) {
    const apiOrigin = env.VITE_API_BASE;
    if (!apiOrigin) {
      throw new Error(
        "VITE_API_BASE is required in production to build the WebSocket URL. " +
          "Set VITE_API_BASE (or VITE_WS_BASE) to the deployed API origin.",
      );
    }
    const url = new URL(apiOrigin);
    return `${url.protocol.replace(/^http/, "ws")}//${url.host}`;
  }

  // Local development default.
  return "ws://localhost:3000";
}

export function useWebSocket({ matchId, since, onBall, onChat, onLeaderboardUpdated, enabled }: UseWebSocketOptions) {
  const [status, setStatus] = useState<WebSocketState["status"]>("offline");
  const [lastSeq, setLastSeq] = useState(since);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const maxReconnectAttempts = 10;
  const lastSeqRef = useRef(since);
  const intentionalCloseRef = useRef(false);

  const onBallRef = useRef(onBall);
  onBallRef.current = onBall;

  const onChatRef = useRef(onChat);
  onChatRef.current = onChat;

  const onLeaderboardUpdatedRef = useRef(onLeaderboardUpdated);
  onLeaderboardUpdatedRef.current = onLeaderboardUpdated;

  const connect = useCallback(() => {
    if (!enabled || wsRef.current?.readyState === WebSocket.OPEN) return;

    setStatus("connecting");

    const wsBase = buildWebSocketBase();

    const ws = new WebSocket(
      `${wsBase}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`,
    );

    // A new connection attempt is intentional: clear any leftover intentional
    // close flag so genuine disconnects on this socket still reconnect.
    intentionalCloseRef.current = false;

    wsRef.current = ws;

    ws.onopen = () => {
      setStatus("connected");
      reconnectAttemptsRef.current = 0;
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as { type: string };
        if (data.type === "ball") {
          const ball = data as BallEvent;
          if (ball.seq <= lastSeqRef.current) return; // dedupe
          lastSeqRef.current = ball.seq;
          setLastSeq(ball.seq);
          onBallRef.current(ball);
        } else if (data.type === "chat" && onChatRef.current) {
          onChatRef.current(data as ChatEvent);
        } else if (data.type === "leaderboard.updated" && onLeaderboardUpdatedRef.current) {
          if (isLeaderboardUpdatedEvent(data)) {
            onLeaderboardUpdatedRef.current(data);
          }
        }
      } catch {
        // ignore malformed messages
      }
    };

    ws.onclose = () => {
      // Ignore close events from superseded/stale socket instances (a previous
      // connection that was replaced before its close event fired).
      if (ws !== wsRef.current) return;

      // Ignore closes triggered by intentional cleanup (unmount / disable /
      // effect re-run) so teardown never schedules a reconnect.
      if (intentionalCloseRef.current) {
        intentionalCloseRef.current = false;
        return;
      }
      if (!enabled) {
        setStatus("closed");
        return;
      }
      setStatus("reconnecting");
      reconnectAttemptsRef.current += 1;
      if (reconnectAttemptsRef.current <= maxReconnectAttempts) {
        const delay = Math.min(1000 * reconnectAttemptsRef.current, 10000);
        reconnectTimeoutRef.current = setTimeout(connect, delay);
      } else {
        setStatus("offline");
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [enabled, matchId, since, onChat, onLeaderboardUpdated]);

  useEffect(() => {
    if (!enabled) {
      intentionalCloseRef.current = true;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      setStatus("closed");
      return;
    }
    connect();
    return () => {
      intentionalCloseRef.current = true;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
    };
  }, [enabled, connect]);

  const send = useCallback((data: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  return {
    status,
    lastSeq,
    connected: status === "connected",
    connecting: status === "connecting",
    reconnecting: status === "reconnecting",
    offline: status === "offline",
    send,
  };
}
