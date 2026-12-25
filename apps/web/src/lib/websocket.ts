import { useEffect, useRef, useState, useCallback } from "react";
import type { BallEvent } from "../types";

export interface WebSocketState {
  status: "connecting" | "connected" | "reconnecting" | "offline" | "closed";
  lastSeq: number;
}

interface UseWebSocketOptions {
  matchId: string;
  since: number;
  onBall: (ball: BallEvent) => void;
  enabled: boolean;
}

export function useWebSocket({ matchId, since, onBall, enabled }: UseWebSocketOptions) {
  const [status, setStatus] = useState<WebSocketState["status"]>("offline");
  const [lastSeq, setLastSeq] = useState(since);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const maxReconnectAttempts = 10;
  const lastSeqRef = useRef(since);

  const onBallRef = useRef(onBall);
  onBallRef.current = onBall;

  const connect = useCallback(() => {
    if (!enabled || wsRef.current?.readyState === WebSocket.OPEN) return;

    setStatus("connecting");

    const ws = new WebSocket(
      `${import.meta.env.VITE_WS_BASE ?? "ws://localhost:3000"}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`,
    );

    wsRef.current = ws;

    ws.onopen = () => {
      setStatus("connected");
      reconnectAttemptsRef.current = 0;
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as {
          type: string;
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
        };
        if (data.type !== "ball") return;
        if (data.seq <= lastSeqRef.current) return; // dedupe
        lastSeqRef.current = data.seq;
        setLastSeq(data.seq);
        onBallRef.current(data as BallEvent);
      } catch {
        // ignore malformed messages
      }
    };

    ws.onclose = () => {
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
  }, [enabled, matchId, since]);

  useEffect(() => {
    if (!enabled) {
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
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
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
